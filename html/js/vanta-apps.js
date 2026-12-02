/**
 * The apps backed by the server: Phone, Messages, Contacts, Camera, Gallery, Bank, Garage, Jobs, Weather,
 * LifeInvader, Bleeter, Weazel News and InstaPic.
 *
 * common-apps.js calls window.VantaApps(api, renderers) once per device. `api` has the same helpers the
 * built-in apps use (paint, bind, escaping, the per-character store) plus `rpc(name, args)`, which asks
 * the server (each call is checked there), and `on(event, fn)` for live events (texts, calls, posts).
 */
/**
 * Call tones, made with Web Audio (no sound files): the ringtone when someone calls you, and the
 * ring-back tone you hear while calling someone. One player for the whole page, so the phone and the
 * tablet never ring twice; start() of the tone that's already playing does nothing.
 */
window.VantaTones = window.VantaTones || (() => {
  let ctx = null;
  let timer = null;
  let current = null;
  let master = null;

  function audio() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.6;
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  // a short struck note (marimba-like): fast attack, quick fade
  function pluck(c, freq, at, vol) {
    [[1, 'sine', vol, 0.45], [4, 'sine', vol * 0.18, 0.12]].forEach(([mult, type, v, len]) => {
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = type;
      o.frequency.value = freq * mult;
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(v, at + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, at + len);
      o.connect(g).connect(master);
      o.start(at);
      o.stop(at + len + 0.05);
    });
  }

  // a held tone (the line ringing): steady, with soft edges
  function hold(c, freqs, at, dur, vol) {
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(vol, at + 0.03);
    g.gain.setValueAtTime(vol, at + dur - 0.05);
    g.gain.linearRampToValueAtTime(0.0001, at + dur);
    g.connect(master);
    freqs.forEach((f) => {
      const o = c.createOscillator();
      o.frequency.value = f;
      o.connect(g);
      o.start(at);
      o.stop(at + dur + 0.05);
    });
  }

  const TONES = {
    // incoming: a bright two-bar marimba phrase, repeating
    ring: {
      every: 2400,
      play(c, t) {
        const E6 = 1318.5, C6 = 1046.5, G5 = 784, G6 = 1568;
        [[E6, 0], [C6, 0.15], [G5, 0.3], [C6, 0.45], [E6, 0.6], [G6, 0.75], [E6, 0.9]].forEach(([f, d]) => pluck(c, f, t + d, 0.35));
      },
    },
    // outgoing: the standard ring-back (440 + 480 Hz, 2 s on, 4 s off)
    ringback: {
      every: 6000,
      play(c, t) { hold(c, [440, 480], t, 2, 0.12); },
    },
  };

  function stop() {
    clearInterval(timer);
    timer = null;
    current = null;
    if (master && ctx) {
      // cut whatever is still sounding
      master.gain.cancelScheduledValues(ctx.currentTime);
      master.gain.setValueAtTime(0, ctx.currentTime);
      master.disconnect();
      master = ctx.createGain();
      master.gain.value = 0.6;
      master.connect(ctx.destination);
    }
  }

  function start(kind) {
    if (current === kind) return;
    stop();
    const c = audio();
    const tone = TONES[kind];
    if (!c || !tone) return;
    current = kind;
    const run = () => tone.play(c, c.currentTime + 0.05);
    run();
    timer = setInterval(run, tone.every);
  }

  return { start, stop, playing: () => current };
})();

window.VantaApps = function VantaApps(api, R) {
  const { paint, bind, loadJson, saveJson, notify, uid, formatTime, formatMoney, rpc } = api;
  const h = api.escapeHtml;
  const a = api.escapeAttr;
  const $ = (sel) => api.root?.querySelector(sel);
  const $$ = (sel) => (api.root ? [...api.root.querySelectorAll(sel)] : []);
  const click = (el, fn, signal) => el?.addEventListener('click', fn, { signal });
  const rerenderIf = (id) => api.isActive(id) && api.rerender();

  function avatarColor(name) {
    const colors = ['#5ddea5', '#6ec1ff', '#ff8fab', '#f0c75e', '#9b8cff', '#ffb347'];
    let n = 0;
    for (let i = 0; i < String(name).length; i++) n = (n + String(name).charCodeAt(i) * 17) % colors.length;
    return colors[n];
  }

  function avatar(name, src, size) {
    const cls = ['capp-avatar', size].filter(Boolean).join(' ');
    if (src && /^https:\/\//.test(src)) return `<div class="${cls}" style="background:center/cover url('${a(src)}')"></div>`;
    return `<div class="${cls}" style="--tint:${a(avatarColor(name || '?'))}">${h(String(name || '?').charAt(0).toUpperCase())}</div>`;
  }

  // Phone numbers: stored as digits, shown as (555) 123-4567
  const digits = (n) => String(n || '').replace(/\D/g, '');
  function formatNumber(n) {
    const d = digits(n);
    if (d.length === 10) return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
    return d || String(n || '');
  }

  const ERRORS = {
    funds: 'Not enough money in your account',
    unavailable: 'No one with that number is reachable',
    busy: "You're already on a call",
    busy_other: 'That line is busy',
    amount: 'Enter a valid amount',
    self: "That's your own number",
    slow: 'Slow down a little',
    invalid: 'Check what you entered',
    image: "That image link isn't allowed. Use the Camera or an image host (i.imgur.com, fivemanage)",
    empty: 'Write something first',
    reporters: 'Only Weazel News reporters can publish stories',
    setup: "The camera isn't set up on this server",
    upload: "The photo couldn't be uploaded",
  };
  const errorText = (res) => ERRORS[res?.error] || 'Something went wrong';

  // ── Me ──
  // asked for when an app needs it (the device shell isn't ready yet when this file first runs)
  let me = null;
  let loadingMe = false;
  function loadMe() {
    if (me || loadingMe) return;
    loadingMe = true;
    rpc('me').then((res) => {
      loadingMe = false;
      if (!res) return;
      me = res;
      rerenderIf('contacts');
      rerenderIf('phone');
    });
  }

  // ── Contacts (saved per character) ──
  const contacts = () => loadJson('contacts', []).filter((c) => c && c.id);
  function nameFor(number) {
    const d = digits(number);
    const c = contacts().find((x) => digits(x.phone) === d && d);
    return c ? c.name : formatNumber(number);
  }

  const contactsState = { view: 'list', editId: null };
  const offers = []; // numbers people nearby shared with us, waiting to be saved or ignored

  api.on('contactOffer', (offer) => {
    if (!offer || !offer.number) return;
    const number = digits(offer.number);
    if (contacts().some((c) => digits(c.phone) === number) || offers.some((o) => o.number === number)) return;
    const name = String(offer.name || 'Unknown').slice(0, 40);
    offers.push({ name, number });
    notify('Contacts', `${name} shared their number`);
    api.openApp('contacts');
    rerenderIf('contacts');
  });

  function saveContact(name, phone) {
    const all = contacts().filter((c) => digits(c.phone) !== digits(phone));
    all.push({ id: uid('c'), name: name || 'Unknown', phone: digits(phone), note: '' });
    saveJson('contacts', all);
  }

  R.contacts = function renderContacts() {
    loadMe();
    const list = contacts().sort((x, y) => x.name.localeCompare(y.name));
    if (contactsState.view === 'edit') {
      const c = list.find((x) => x.id === contactsState.editId) || { id: contactsState.editId, name: '', phone: '', note: '' };
      const isNew = !list.some((x) => x.id === c.id);
      paint(`
        <div class="capp contacts-app">
          <header class="capp-top">
            <button type="button" data-con="back">‹ Contacts</button>
            <button type="button" class="capp-primary" data-con="save">Save</button>
          </header>
          <label class="capp-field"><span>Name</span><input data-con="name" value="${a(c.name)}" maxlength="40" /></label>
          <label class="capp-field"><span>Phone</span><input data-con="phone" value="${a(c.phone)}" inputmode="tel" maxlength="15" /></label>
          <label class="capp-field"><span>Note</span><input data-con="note" value="${a(c.note || '')}" maxlength="80" /></label>
          ${
            isNew
              ? ''
              : `<div class="bank-actions">
                  <button type="button" data-con="call">Call</button>
                  <button type="button" data-con="text">Message</button>
                </div>
                <button type="button" class="capp-danger" data-con="delete">Delete contact</button>`
          }
        </div>`);
      bind((signal) => {
        click($('[data-con="back"]'), () => { contactsState.view = 'list'; R.contacts(); }, signal);
        click($('[data-con="save"]'), () => {
          const item = {
            id: c.id,
            name: $('[data-con="name"]').value.trim().slice(0, 40) || 'Unknown',
            phone: digits($('[data-con="phone"]').value).slice(0, 15),
            note: $('[data-con="note"]').value.trim().slice(0, 80),
          };
          const all = contacts().filter((x) => x.id !== item.id);
          all.push(item);
          saveJson('contacts', all);
          contactsState.view = 'list';
          R.contacts();
        }, signal);
        click($('[data-con="delete"]'), () => {
          saveJson('contacts', contacts().filter((x) => x.id !== c.id));
          contactsState.view = 'list';
          R.contacts();
        }, signal);
        click($('[data-con="call"]'), () => startCall(c.phone), signal);
        click($('[data-con="text"]'), () => openThread(c.phone), signal);
      });
      return;
    }
    paint(`
      <div class="capp contacts-app">
        <header class="capp-top">
          <div><p class="capp-kicker">Social</p><h1>Contacts</h1></div>
          <button type="button" class="capp-fab" data-con="new">＋</button>
        </header>
        <section class="bank-card my-number-card">
          <small>My number</small>
          <strong>${me?.number ? h(formatNumber(me.number)) : '…'}</strong>
          <span>${h(me?.name || '')}</span>
          <button type="button" class="capp-primary" data-con="share">Share with people nearby</button>
        </section>
        ${offers.map((o, i) => `
          <div class="capp-row capp-row--avatar contact-offer">
            ${avatar(o.name)}
            <div><strong>${h(o.name)}</strong><span>Shared ${h(formatNumber(o.number))} with you</span></div>
            <button type="button" class="capp-primary" data-offer-save="${i}">Save</button>
            <button type="button" class="contact-offer-ignore" data-offer-ignore="${i}">Ignore</button>
          </div>`).join('')}
        <div class="capp-list">
          ${
            list.length
              ? list.map((c) => `
            <button type="button" class="capp-row capp-row--avatar" data-con-open="${a(c.id)}">
              ${avatar(c.name)}
              <div><strong>${h(c.name)}</strong><span>${h(formatNumber(c.phone))}</span></div>
            </button>`).join('')
              : `<div class="capp-empty">No contacts yet.<br/>Tap ＋ to add someone's number.</div>`
          }
        </div>
      </div>`);
    bind((signal) => {
      click($('[data-con="new"]'), () => { contactsState.view = 'edit'; contactsState.editId = uid('c'); R.contacts(); }, signal);
      click($('[data-con="share"]'), async () => {
        const res = await rpc('contactShare');
        if (!res || res.error) return notify('Contacts', errorText(res));
        notify('Contacts', res.count
          ? `Shared your number with ${res.count} ${res.count === 1 ? 'person' : 'people'}`
          : 'Nobody is close enough. Stand right next to them');
      }, signal);
      $$('[data-offer-save]').forEach((btn) => click(btn, () => {
        const [o] = offers.splice(Number(btn.dataset.offerSave), 1);
        if (o) {
          saveContact(o.name, o.number);
          notify('Contacts', `Saved ${o.name}`);
        }
        R.contacts();
      }, signal));
      $$('[data-offer-ignore]').forEach((btn) => click(btn, () => {
        offers.splice(Number(btn.dataset.offerIgnore), 1);
        R.contacts();
      }, signal));
      $$('[data-con-open]').forEach((btn) => click(btn, () => {
        contactsState.view = 'edit';
        contactsState.editId = btn.dataset.conOpen;
        R.contacts();
      }, signal));
    });
  };

  // ── Messages ──
  const msg = { texts: [], number: '', loaded: false, view: 'list', with: null };

  function loadTexts() {
    return rpc('messagesLoad').then((res) => {
      if (!res) return;
      msg.texts = res.texts || [];
      msg.number = res.number || '';
      msg.loaded = true;
      rerenderIf('messages');
    });
  }

  function threads() {
    const map = new Map();
    msg.texts.forEach((t) => {
      const other = t.from === msg.number ? t.to : t.from;
      const entry = map.get(other) || { number: other, last: null, unread: 0 };
      entry.last = t;
      if (t.to === msg.number && !t.read) entry.unread++;
      map.set(other, entry);
    });
    return [...map.values()].sort((x, y) => (y.last?.id || 0) - (x.last?.id || 0));
  }

  function openThread(number) {
    msg.view = 'thread';
    msg.with = digits(number) || String(number);
    api.openApp('messages');
    rerenderIf('messages');
  }

  api.on('text', ({ message, name }) => {
    if (!message) return;
    if (msg.loaded && !msg.texts.some((t) => t.id === message.id)) msg.texts.push(message);
    const reading = api.isActive('messages') && msg.view === 'thread' && msg.with === message.from;
    if (reading) rpc('messagesRead', { number: message.from });
    else notify(contacts().some((c) => digits(c.phone) === digits(message.from)) ? nameFor(message.from) : name || nameFor(message.from), message.text);
    rerenderIf('messages');
  });

  R.messages = function renderMessages() {
    if (!msg.loaded) {
      paint(`<div class="capp messages-app"><header class="capp-top"><div><p class="capp-kicker">Social</p><h1>Messages</h1></div></header><div class="capp-empty">Loading…</div></div>`);
      loadTexts();
      return;
    }

    if (msg.view === 'compose') {
      const list = contacts().sort((x, y) => x.name.localeCompare(y.name));
      paint(`
        <div class="capp messages-app">
          <header class="capp-top"><button type="button" data-msg="back">‹</button><h1>New Message</h1><span></span></header>
          <form class="msg-compose" data-msg="to-form">
            <input data-msg="to" placeholder="Phone number" inputmode="tel" maxlength="15" autocomplete="off" />
            <button type="submit" class="capp-primary">Next</button>
          </form>
          <p class="msg-section-label">Contacts</p>
          <div class="capp-list">
            ${list.map((c) => `
              <button type="button" class="capp-row capp-row--avatar" data-msg-to="${a(c.phone)}">
                ${avatar(c.name)}<div><strong>${h(c.name)}</strong><span>${h(formatNumber(c.phone))}</span></div>
              </button>`).join('') || `<div class="capp-empty">No contacts yet</div>`}
          </div>
        </div>`);
      bind((signal) => {
        click($('[data-msg="back"]'), () => { msg.view = 'list'; R.messages(); }, signal);
        $('[data-msg="to-form"]')?.addEventListener('submit', (e) => {
          e.preventDefault();
          const n = digits($('[data-msg="to"]').value);
          if (n) openThread(n);
        }, { signal });
        $$('[data-msg-to]').forEach((btn) => click(btn, () => openThread(btn.dataset.msgTo), signal));
      });
      return;
    }

    if (msg.view === 'thread' && msg.with) {
      const other = msg.with;
      const list = msg.texts.filter((t) => t.from === other || t.to === other);
      if (list.some((t) => t.to === msg.number && !t.read)) {
        list.forEach((t) => { if (t.to === msg.number) t.read = true; });
        rpc('messagesRead', { number: other });
      }
      paint(`
        <div class="capp messages-app">
          <header class="capp-top">
            <button type="button" data-msg="back">‹</button>
            <div class="msg-thread-title"><h1>${h(nameFor(other))}</h1><p>${h(formatNumber(other))}</p></div>
            <button type="button" class="capp-fab capp-fab--sm" data-msg="call" title="Call">📞</button>
          </header>
          <div class="msg-thread" data-msg="scroll">
            ${list.map((t) => `
              <div class="msg-bubble ${t.from === msg.number ? 'me' : 'them'}">
                <p>${h(t.text)}</p><small>${h(formatTime(t.at))}</small>
              </div>`).join('') || `<div class="capp-empty">Say hello</div>`}
          </div>
          <form class="msg-compose" data-msg="form">
            <input data-msg="input" placeholder="Text message" maxlength="500" autocomplete="off" />
            <button type="submit" class="capp-primary">Send</button>
          </form>
        </div>`);
      const scroller = $('[data-msg="scroll"]');
      if (scroller) scroller.scrollTop = scroller.scrollHeight;
      bind((signal) => {
        click($('[data-msg="back"]'), () => { msg.view = 'list'; R.messages(); }, signal);
        click($('[data-msg="call"]'), () => startCall(other), signal);
        $('[data-msg="form"]')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          const input = $('[data-msg="input"]');
          const text = input.value.trim();
          if (!text) return;
          input.value = '';
          const res = await rpc('messagesSend', { number: other, text });
          if (!res || res.error) return notify('Messages', errorText(res));
          msg.texts.push(res);
          R.messages();
          $('[data-msg="input"]')?.focus();
        }, { signal });
      });
      return;
    }

    const list = threads();
    paint(`
      <div class="capp messages-app">
        <header class="capp-top">
          <div><p class="capp-kicker">Social</p><h1>Messages</h1></div>
          <button type="button" class="capp-fab" data-msg="new" title="New message">＋</button>
        </header>
        <div class="capp-list">
          ${list.map((t) => `
            <button type="button" class="capp-row" data-msg-open="${a(t.number)}">
              <strong>${h(nameFor(t.number))} ${t.unread ? `<span class="msg-pill">${t.unread}</span>` : ''}</strong>
              <span>${h(t.last?.text || '')}</span>
              <small>${h(t.last ? formatTime(t.last.at) : '')}</small>
            </button>`).join('') || `<div class="capp-empty">No conversations yet.<br/>Tap ＋ to text someone.</div>`}
        </div>
      </div>`);
    bind((signal) => {
      click($('[data-msg="new"]'), () => { msg.view = 'compose'; R.messages(); }, signal);
      $$('[data-msg-open]').forEach((btn) => click(btn, () => { msg.view = 'thread'; msg.with = btn.dataset.msgOpen; R.messages(); }, signal));
    });
  };

  // ── Phone & calls ──
  const phone = { digits: '', tab: 'keypad', recents: null, call: null, timer: null };
  const CALL_STATUS = {
    answered: 'Call ended', missed: 'No answer', declined: 'Call declined', busy: 'Line busy', unavailable: 'Unavailable',
  };

  function startCallTimer() {
    clearInterval(phone.timer);
    phone.timer = setInterval(() => {
      const el = $('[data-call-timer]');
      if (!phone.call) return clearInterval(phone.timer);
      if (el && phone.call.since) {
        const s = Math.floor((Date.now() - phone.call.since) / 1000);
        el.textContent = `${Math.floor(s / 60)}:${api.pad(s % 60)}`;
      }
    }, 1000);
  }

  async function startCall(number) {
    const n = digits(number);
    if (!n) return;
    if (phone.call) return notify('Phone', ERRORS.busy);
    phone.call = { number: n, state: 'outgoing' };
    api.openApp('phone');
    rerenderIf('phone');
    const res = await rpc('callStart', { number: n });
    if (!res || res.error) {
      phone.call = null;
      notify('Phone', errorText(res));
    } else if (phone.call) {
      phone.call.id = res.id;
      if (phone.call.state === 'outgoing') window.VantaTones.start('ringback');
    }
    phone.recents = null;
    rerenderIf('phone');
  }

  api.on('incomingCall', (call) => {
    phone.call = { id: call.id, number: call.number, state: 'incoming' };
    window.VantaTones.start('ring');
    notify('Incoming call', nameFor(call.number));
    rerenderIf('phone');
  });
  api.on('callStarted', ({ id }) => {
    window.VantaTones.stop();
    if (!phone.call) return;
    phone.call.id = id;
    phone.call.state = 'active';
    phone.call.since = Date.now();
    startCallTimer();
    rerenderIf('phone');
  });
  api.on('callEnded', ({ status }) => {
    window.VantaTones.stop();
    if (phone.call) notify('Phone', CALL_STATUS[status] || 'Call ended');
    phone.call = null;
    phone.recents = null;
    rerenderIf('phone');
  });

  function renderCallScreen() {
    const c = phone.call;
    const label = c.state === 'incoming' ? 'Incoming call' : c.state === 'outgoing' ? 'Calling…' : '0:00';
    paint(`
      <div class="capp phone-app">
        <div class="capp-empty" style="padding-top:48px">
          ${avatar(nameFor(c.number), null, 'xl')}
          <h1 style="margin:16px 0 4px">${h(nameFor(c.number))}</h1>
          <p>${h(formatNumber(c.number))}</p>
          <p ${c.state === 'active' ? 'data-call-timer' : ''}>${h(label)}</p>
        </div>
        <div class="phone-actions">
          ${c.state === 'incoming' ? `<button type="button" class="phone-call" data-call="answer" title="Answer">📞</button>` : ''}
          <button type="button" class="phone-call phone-hangup" data-call="hangup" title="${c.state === 'incoming' ? 'Decline' : 'Hang up'}" style="background:#e5484d">✕</button>
        </div>
      </div>`);
    bind((signal) => {
      click($('[data-call="answer"]'), () => {
        window.VantaTones.stop(); // stop ringing straight away, before the server confirms
        rpc('callAnswer', { id: c.id });
      }, signal);
      click($('[data-call="hangup"]'), () => {
        window.VantaTones.stop();
        if (c.id) rpc('callHangup', { id: c.id });
        else phone.call = null;
        rerenderIf('phone');
      }, signal);
    });
    if (c.state === 'active') startCallTimer();
  }

  R.phone = function renderPhone() {
    loadMe();
    if (phone.call) return renderCallScreen();
    if (phone.tab === 'recents' && !phone.recents) {
      rpc('callsLoad').then((list) => {
        phone.recents = Array.isArray(list) ? list : [];
        rerenderIf('phone');
      });
    }
    let body = '';
    if (phone.tab === 'keypad') {
      body = `
        <div class="phone-digits">${h(formatNumber(phone.digits)) || 'Enter number'}</div>
        <div class="phone-pad">${['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'].map((d) => `<button type="button" data-dial="${d}">${d}</button>`).join('')}</div>
        <div class="phone-actions">
          <button type="button" data-phone="del">⌫</button>
          <button type="button" class="phone-call" data-phone="call">📞</button>
          <button type="button" data-phone="text" title="Message">💬</button>
        </div>`;
    } else if (phone.tab === 'recents') {
      const list = phone.recents || [];
      body = `<div class="capp-list">${
        phone.recents === null
          ? `<div class="capp-empty">Loading…</div>`
          : list.map((c) => `
            <button type="button" class="capp-row" data-phone-number="${a(c.number)}">
              <strong style="${c.status === 'missed' && c.direction === 'in' ? 'color:#ff6b6b' : ''}">${h(nameFor(c.number))}</strong>
              <span>${c.direction === 'in' ? 'Incoming' : 'Outgoing'} · ${h(c.status === 'answered' ? `${Math.floor(c.duration / 60)}:${api.pad(c.duration % 60)}` : CALL_STATUS[c.status] || c.status)}</span>
              <small>${h(formatTime(c.at))}</small>
            </button>`).join('') || `<div class="capp-empty">No recent calls</div>`
      }</div>`;
    } else {
      body = `<div class="capp-list">${contacts().sort((x, y) => x.name.localeCompare(y.name)).map((c) => `
          <button type="button" class="capp-row" data-phone-number="${a(c.phone)}">
            <strong>${h(c.name)}</strong><span>${h(formatNumber(c.phone))}</span>
          </button>`).join('') || `<div class="capp-empty">No contacts yet</div>`}</div>`;
    }
    paint(`
      <div class="capp phone-app">
        <header class="capp-top"><div><p class="capp-kicker">${me?.number ? h(formatNumber(me.number)) : 'Phone'}</p><h1>Phone</h1></div></header>
        <div class="capp-tabs">
          ${['keypad', 'recents', 'contacts'].map((t) => `<button type="button" class="${phone.tab === t ? 'active' : ''}" data-phone-tab="${t}">${t[0].toUpperCase() + t.slice(1)}</button>`).join('')}
        </div>
        ${body}
      </div>`);
    bind((signal) => {
      $$('[data-phone-tab]').forEach((btn) => click(btn, () => {
        phone.tab = btn.dataset.phoneTab;
        if (phone.tab === 'recents') phone.recents = null;
        R.phone();
      }, signal));
      $$('[data-dial]').forEach((btn) => click(btn, () => {
        if (phone.digits.length < 15 && /\d/.test(btn.dataset.dial)) phone.digits += btn.dataset.dial;
        R.phone();
      }, signal));
      click($('[data-phone="del"]'), () => { phone.digits = phone.digits.slice(0, -1); R.phone(); }, signal);
      click($('[data-phone="call"]'), () => { const n = phone.digits; phone.digits = ''; startCall(n); }, signal);
      click($('[data-phone="text"]'), () => { if (phone.digits) openThread(phone.digits); }, signal);
      $$('[data-phone-number]').forEach((btn) => click(btn, () => startCall(btn.dataset.phoneNumber), signal));
    });
  };

  // ── Camera & Gallery ──
  const gallery = () => loadJson('gallery', []).filter((p) => p && /^https:\/\//.test(p.src || ''));
  let cameraReady = null;
  let shooting = false;

  R.camera = function renderCamera() {
    if (cameraReady === null) {
      rpc('cameraStatus').then((res) => {
        cameraReady = Boolean(res?.ready);
        rerenderIf('camera');
      });
    }
    const photos = gallery();
    const last = photos[0];
    paint(`
      <div class="capp camera-app">
        <div class="camera-viewfinder">
          <div class="camera-overlay"><span>CAMERA</span><small>${h(new Date().toLocaleTimeString())}</small></div>
          ${
            cameraReady === false
              ? `<div class="camera-placeholder">${h(ERRORS.setup)}</div>`
              : last
                ? `<img class="camera-last" src="${a(last.src)}" alt="" />`
                : `<div class="camera-placeholder">${shooting ? 'Taking photo…' : 'Ready to shoot'}</div>`
          }
        </div>
        <div class="camera-shutter-row">
          <button type="button" class="camera-thumb" data-cam="gallery" ${last ? `style="background-image:url('${a(last.src)}')"` : ''}></button>
          <button type="button" class="camera-shutter" data-cam="snap" aria-label="Shutter" ${cameraReady === false || shooting ? 'disabled' : ''}></button>
          <span class="camera-count">${photos.length}</span>
        </div>
      </div>`);
    bind((signal) => {
      click($('[data-cam="snap"]'), async () => {
        if (shooting) return;
        shooting = true;
        R.camera();
        const res = await rpc('cameraShoot');
        shooting = false;
        if (!res || res.error) {
          notify('Camera', errorText(res));
        } else {
          const all = loadJson('gallery', []);
          all.unshift({ id: uid('p'), src: res.url, at: Date.now(), title: 'Photo' });
          saveJson('gallery', all.slice(0, 100));
          notify('Camera', 'Photo saved to Gallery');
        }
        rerenderIf('camera');
      }, signal);
      click($('[data-cam="gallery"]'), () => api.openApp('gallery'), signal);
    });
  };

  const galleryState = { viewId: null };

  R.gallery = function renderGallery() {
    const photos = gallery();
    const photo = galleryState.viewId && photos.find((p) => p.id === galleryState.viewId);
    if (photo) {
      paint(`
        <div class="capp gallery-app">
          <header class="capp-top">
            <button type="button" data-gal="back">‹ Gallery</button>
            <button type="button" class="capp-danger" data-gal="del">Delete</button>
          </header>
          <img class="gallery-full" src="${a(photo.src)}" alt="Photo" />
          <p class="capp-meta">${h(photo.title || 'Photo')} · ${h(formatTime(photo.at))}</p>
          <p class="capp-meta gallery-url-meta">${h(photo.src)}</p>
        </div>`);
      bind((signal) => {
        click($('[data-gal="back"]'), () => { galleryState.viewId = null; R.gallery(); }, signal);
        click($('[data-gal="del"]'), () => {
          saveJson('gallery', loadJson('gallery', []).filter((p) => p.id !== photo.id));
          galleryState.viewId = null;
          R.gallery();
        }, signal);
      });
      return;
    }
    galleryState.viewId = null;
    paint(`
      <div class="capp gallery-app">
        <header class="capp-top"><div><p class="capp-kicker">Photo</p><h1>Gallery</h1></div></header>
        <form class="gallery-url-form" data-gal="url-form">
          <input type="url" data-gal="url" placeholder="Paste an image link (https://…)" autocomplete="off" />
          <button type="submit" class="capp-primary">Add</button>
        </form>
        <p class="gallery-url-hint">Take photos with the Camera, or add a link to an image.</p>
        <div class="gallery-grid">
          ${photos.map((p) => `<button type="button" class="gallery-tile" data-gal-open="${a(p.id)}" style="background-image:url('${a(p.src)}')"></button>`).join('')
            || `<div class="capp-empty">No photos yet.</div>`}
        </div>
      </div>`);
    bind((signal) => {
      $$('[data-gal-open]').forEach((btn) => click(btn, () => { galleryState.viewId = btn.dataset.galOpen; R.gallery(); }, signal));
      $('[data-gal="url-form"]')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const url = $('[data-gal="url"]').value.trim();
        if (!/^https:\/\/\S+$/.test(url) || url.length > 512) return notify('Gallery', 'Paste a link that starts with https://');
        const all = loadJson('gallery', []);
        all.unshift({ id: uid('p'), src: url, at: Date.now(), title: 'Linked photo' });
        saveJson('gallery', all.slice(0, 100));
        R.gallery();
      }, { signal });
    });
  };

  // ── Bank, with vanta-banking: the same screens as a bank branch ──
  // Phone: tabs along the bottom. Tablet: a side menu like the branch.
  const BANK_ERRORS = {
    access: "You can't use that account", no_account: 'No account or phone number found', same_account: "That's the same account",
    member_limit: "That's over your daily limit for this account", funds: 'Not enough money in that account',
    branch_only: 'Do that at a bank branch', no_invoice: 'That bill is already paid or gone', has_loan: 'You already have a loan',
    not_ready: 'The bank is starting up, try again', amount: 'Enter a valid amount', slow: 'Slow down a little',
  };
  const bankError = (res) => BANK_ERRORS[res?.error] || ERRORS[res?.error] || 'Something went wrong';
  const BANK_ICONS = {
    bank: '<path d="M3 21h18"/><path d="M4 10h16"/><path d="m12 3 9 7H3Z"/><path d="M6 10v8M10 10v8M14 10v8M18 10v8"/>',
    swap: '<path d="M7 4 3 8l4 4"/><path d="M3 8h14"/><path d="m17 20 4-4-4-4"/><path d="M21 16H7"/>',
    card: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/><path d="M6 15h4"/>',
    receipt: '<path d="M5 3v18l2-1.5L9 21l2-1.5L13 21l2-1.5L17 21l2-1.5V3l-2 1.5L15 3l-2 1.5L11 3 9 4.5 7 3Z"/><path d="M9 9h6M9 13h6"/>',
    trend: '<path d="M3 17 9 11l4 4 8-8"/><path d="M15 7h6v6"/>',
    snow: '<path d="M12 2v20M4.9 7l14.2 10M4.9 17 19.1 7"/><path d="m9 4 3 3 3-3M9 20l3-3 3 3"/>',
    in: '<path d="M12 5v14"/><path d="m19 12-7 7-7-7"/>',
    out: '<path d="M12 19V5"/><path d="m5 12 7-7 7 7"/>',
    back: '<path d="m15 18-6-6 6-6"/>',
    refresh: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
  };
  const bicon = (name) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${BANK_ICONS[name]}</svg>`;
  const BANK_VIEWS = [['accounts', 'Accounts', 'bank'], ['transfer', 'Transfer', 'swap'], ['cards', 'Cards', 'card'], ['bills', 'Bills', 'receipt'], ['loans', 'Loans', 'trend']];
  const TYPE_LABEL = { checking: 'Checking', savings: 'Savings', shared: 'Shared', job: 'Business', gang: 'Gang' };
  const ROLE_LABEL = { view: 'View only', deposit: 'Can deposit', withdraw: 'Can withdraw' };
  const bankState = { view: 'accounts', account: null, from: null, toMode: 'other', statements: null, invoices: null, cards: null, loans: null };
  const bankCall = (action, args) => rpc('bankAction', { action, args: args || {} });

  function renderFullBank() {
    const b = bank;
    const s = bankState;
    const accounts = b.accounts || [];
    // asks for a list the first time a view needs it
    const need = (key, action, args) => {
      if (s[key]) return;
      s[key] = { loading: true };
      bankCall(action, args).then((res) => { s[key] = res || {}; rerenderIf('bank'); });
    };
    const ready = (key) => s[key] && !s[key].loading;
    const loadingBox = '<div class="vb-empty">Loading…</div>';
    const head = (title, sub) => `<h2 class="vb-h">${h(title)}</h2>${sub ? `<p class="vb-sub">${h(sub)}</p>` : ''}`;

    const acctCard = (acc) => `
      <button type="button" class="vb-acct${acc.type === 'checking' ? ' is-checking' : ''}" data-bacct="${a(acc.ref)}">
        <small>${h(TYPE_LABEL[acc.type] || acc.type)}</small>
        <span class="vb-acct__name">${h(acc.label)}</span>
        <strong>${h(formatMoney(acc.balance))}</strong>
        <span class="vb-acct__num">${h(acc.number || '')}</span>
        ${acc.frozen || ROLE_LABEL[acc.role] ? `<span class="vb-tags">${acc.frozen ? '<span class="vb-pill red">Frozen</span>' : ''}${ROLE_LABEL[acc.role] ? `<span class="vb-pill">${h(ROLE_LABEL[acc.role])}</span>` : ''}</span>` : ''}
      </button>`;

    const views = {
      accounts() {
        if (s.account != null) return views.statement();
        const total = accounts.filter((x) => x.role === 'manage' && (x.type === 'checking' || x.type === 'savings')).reduce((n, x) => n + (x.balance || 0), 0);
        return `${head('Accounts', 'Your accounts and the business accounts you can use')}
          <div class="vb-total"><small>Your money</small><strong>${h(formatMoney(total))}</strong><span>${h(formatMoney(b.cash || 0))} cash on hand</span></div>
          <div class="vb-accts">${accounts.map(acctCard).join('')}</div>
          <p class="vb-note">Open new accounts, deposit and withdraw at a bank branch.</p>`;
      },
      statement() {
        const acc = accounts.find((x) => String(x.ref) === String(s.account)) || {};
        need('statements', 'Statements', { account: s.account });
        const rows = ready('statements') ? (s.statements.statements || []).map((t) => `
          <div class="vb-item">
            <span class="vb-dot ${t.amount < 0 ? 'out' : 'in'}">${bicon(t.amount < 0 ? 'out' : 'in')}</span>
            <div><strong>${h(t.reason || t.kind || 'Transaction')}</strong><small>${h(formatTime(t.at))}${t.actor_name ? ` · ${h(t.actor_name)}` : ''}</small></div>
            <span class="vb-amount ${t.amount < 0 ? 'neg' : 'pos'}">${t.amount > 0 ? '+' : ''}${h(formatMoney(t.amount))}</span>
          </div>`).join('') || '<div class="vb-empty">No activity yet</div>' : loadingBox;
        const canSend = acc.role === 'manage' || acc.role === 'withdraw';
        return `<button type="button" class="vb-back" data-bback>${bicon('back')} Accounts</button>
          <div class="vb-hero${acc.type === 'checking' ? ' is-checking' : ''}">
            <small>${h(TYPE_LABEL[acc.type] || '')} · ${h(acc.number || '')}</small>
            <span>${h(acc.label || '')}</span>
            <strong>${h(formatMoney(acc.balance || 0))}</strong>
            ${canSend ? `<button type="button" class="vb-btn primary" data-bsendfrom="${a(acc.ref)}">${bicon('swap')} Send money</button>` : ''}
          </div>
          <h3 class="vb-h3">Statement</h3>
          <div class="vb-list">${rows}</div>`;
      },
      transfer() {
        const from = accounts.filter((x) => x.role === 'manage' || x.role === 'withdraw');
        const own = accounts.filter((x) => x.role !== 'view');
        const pick = s.from != null ? String(s.from) : String(from[0]?.ref ?? '');
        const options = (list, selected) => list.map((x) => `<option value="${a(x.ref)}"${String(x.ref) === selected ? ' selected' : ''}>${h(x.label)} · ${h(formatMoney(x.balance))}</option>`).join('');
        return `${head('Transfer', 'Send money to anyone by account or phone number, or between your accounts')}
          <div class="vb-seg">
            <button type="button" data-bmode="other" class="${s.toMode === 'other' ? 'is-active' : ''}">Someone else</button>
            <button type="button" data-bmode="own" class="${s.toMode === 'own' ? 'is-active' : ''}">My accounts</button>
          </div>
          <form class="vb-form" data-bank="send">
            <label class="vb-field"><span>From</span><select data-f="from">${options(from, pick)}</select></label>
            ${s.toMode === 'own'
              ? `<label class="vb-field"><span>To</span><select data-f="toOwn">${options(own.filter((x) => String(x.ref) !== pick), '')}</select></label>`
              : '<label class="vb-field"><span>To</span><input data-f="to" placeholder="VB12345678 or 5551234567" maxlength="20" autocomplete="off" /></label>'}
            <label class="vb-field"><span>Amount</span><input data-f="amount" inputmode="numeric" maxlength="9" placeholder="$0" autocomplete="off" /></label>
            <label class="vb-field"><span>Reference</span><input data-f="reason" maxlength="80" placeholder="Optional" autocomplete="off" /></label>
            <button type="submit" class="vb-btn primary wide">Send money</button>
          </form>`;
      },
      cards() {
        need('cards', 'Cards');
        const list = ready('cards') ? (s.cards.cards || []).map((c) => `
          <div class="vb-cardrow">
            <div class="vb-plastic${c.frozen ? ' is-frozen' : ''}">
              <span class="vb-plastic__brand">${bicon('bank')} Vanta Bank</span>
              <span class="vb-plastic__chip"></span>
              <span class="vb-plastic__num">•••• •••• •••• ${h(c.last4)}</span>
              <span class="vb-plastic__acct">${h(c.account)}</span>
              ${c.frozen ? `<span class="vb-plastic__frozen">${bicon('snow')} Frozen</span>` : ''}
            </div>
            <div class="vb-cardrow__side">
              <span class="vb-pill ${c.frozen ? 'red' : 'green'}">${c.frozen ? 'Frozen' : 'Active'}</span>
              <button type="button" class="vb-btn" data-bfreeze="${a(c.id)}" data-frozen="${c.frozen ? 1 : 0}">${bicon('snow')} ${c.frozen ? 'Unfreeze' : 'Freeze'}</button>
            </div>
          </div>`).join('') || '<div class="vb-empty">No cards yet</div>' : loadingBox;
        return `${head('Cards', 'Cards work at ATMs with your PIN. Freeze one straight away if it’s lost or stolen.')}
          <div class="vb-list">${list}</div>
          <p class="vb-note">Order new cards and change your PIN at a bank branch.</p>`;
      },
      bills() {
        need('invoices', 'Invoices');
        const list = ready('invoices') ? (s.invoices.invoices || []).map((inv) => {
          const unpaid = inv.status === 'unpaid';
          return `
          <div class="vb-item${unpaid ? '' : ' is-done'}">
            <span class="vb-dot ${inv.kind === 'fine' ? 'out' : 'bill'}">${bicon('receipt')}</span>
            <div><strong>${h(inv.sender_name)}</strong>
              <small>${h(inv.reason || '')}</small>
              <span class="vb-tags"><span class="vb-pill${inv.kind === 'fine' ? ' red' : ' blue'}">${inv.kind === 'fine' ? 'Fine' : 'Invoice'}</span>${inv.late ? '<span class="vb-pill red">Late fee added</span>' : ''}${unpaid ? '' : `<span class="vb-pill${inv.status === 'paid' ? ' green' : ''}">${inv.status === 'paid' ? 'Paid' : 'Cancelled'}</span>`}</span>
            </div>
            <div class="vb-item__end">
              <span class="vb-amount">${h(formatMoney(inv.amount))}</span>
              ${unpaid ? `<button type="button" class="vb-btn primary small" data-bpay="${a(inv.id)}">Pay</button>` : ''}
            </div>
          </div>`;
        }).join('') || '<div class="vb-empty">No bills. Nice.</div>' : loadingBox;
        return `${head('Bills', 'Bills and fines are paid from checking. Unpaid ones get a late fee.')}<div class="vb-list">${list}</div>`;
      },
      loans() {
        need('loans', 'Loans');
        if (!ready('loans')) return head('Loans & credit') + loadingBox;
        const l = s.loans;
        const score = l.score ?? b.score;
        const min = l.min ?? b.scoreMin;
        const max = l.max ?? b.scoreMax;
        const pct = Math.max(0, Math.min(100, Math.round(((score - min) / ((max - min) || 1)) * 100)));
        const tone = score >= 700 ? '#4ade80' : score >= 580 ? '#facc15' : '#f87171';
        const loan = l.loan;
        let loanHtml = '<p class="vb-note">You have no loan. Loans are taken out at a bank branch.</p>';
        if (loan) {
          const total = loan.principal ? loan.principal + Math.floor(loan.principal * (loan.rate || 0) / 100) : loan.owed;
          const paid = Math.max(0, Math.min(100, Math.round((1 - loan.owed / (total || 1)) * 100)));
          loanHtml = `
            <h3 class="vb-h3">Your loan</h3>
            <div class="vb-loan">
              <div class="vb-loan__row"><small>Still owed</small><strong>${h(formatMoney(loan.owed))}</strong></div>
              <div class="vb-bar"><i style="width:${paid}%"></i></div>
              <div class="vb-loan__meta">
                <span>${h(formatMoney(loan.installment))} per payment</span>
                ${loan.due ? `<span>Next payment ${h(formatTime(loan.due))}</span>` : ''}
                ${loan.missed ? `<span class="vb-pill red">${h(loan.missed)} missed</span>` : ''}
                ${loan.status === 'defaulted' ? '<span class="vb-pill red">Defaulted</span>' : ''}
              </div>
              <form class="vb-form inline" data-bank="repay">
                <label class="vb-field"><span>Repay</span><input data-f="amount" inputmode="numeric" maxlength="9" value="${a(loan.owed)}" /></label>
                <button type="submit" class="vb-btn primary">Repay</button>
              </form>
            </div>`;
        }
        return `${head('Loans & credit', 'Your score goes up when you pay on time and down when you don’t')}
          <div class="vb-score">
            <div class="vb-ring" style="--p:${pct};--tone:${tone}"><div>${h(score)}</div></div>
            <div><strong>Credit score</strong><small>${h(min)}–${h(max)}</small>
              ${l.offer ? `<p>You can borrow up to <b>${h(formatMoney(l.offer.max))}</b> at ${h(l.offer.rate)}% interest, at a branch.</p>` : '<p>Your score is too low for a loan right now.</p>'}</div>
          </div>
          ${loanHtml}`;
      },
    };

    const nav = BANK_VIEWS.map(([id, label, icon]) => `
      <button type="button" data-bview="${id}" class="${s.view === id ? 'is-active' : ''}">
        ${bicon(icon)}<span>${h(label)}</span>${id === 'bills' && b.unpaid ? `<em>${h(b.unpaid)}</em>` : ''}
      </button>`).join('');
    const accent = /^#[0-9a-f]{6}$/i.test(b.accent || '') ? b.accent : '#8b5cf6';
    paint(`
      <div class="capp vb" style="--vb:${accent};--tint:${accent}">
        <aside class="vb-side">
          <div class="vb-brand"><span>${bicon('bank')}</span><div><strong>Vanta Bank</strong><small>${h(b.name || '')}</small></div></div>
          <div class="vb-cash"><small>Cash on hand</small><strong>${h(formatMoney(b.cash || 0))}</strong></div>
          <nav class="vb-nav">${nav}</nav>
        </aside>
        <main class="vb-main">
          <header class="vb-top">
            <div class="vb-brand"><span>${bicon('bank')}</span><div><strong>Vanta Bank</strong><small>${h(b.name || '')}</small></div></div>
            <button type="button" class="vb-icon" data-bank="refresh" title="Refresh">${bicon('refresh')}</button>
          </header>
          ${(views[s.view] || views.accounts)()}
        </main>
      </div>`);

    const reload = () => { bank = null; Object.assign(bankState, { statements: null, invoices: null, cards: null, loans: null }); R.bank(); };
    bind((signal) => {
      click($('[data-bank="refresh"]'), reload, signal);
      $$('[data-bview]').forEach((btn) => click(btn, () => {
        s.view = btn.dataset.bview; s.account = null; s.statements = null;
        if (s.view !== 'transfer') s.from = null;
        R.bank();
      }, signal));
      $$('[data-bacct]').forEach((btn) => click(btn, () => { s.account = btn.dataset.bacct; s.statements = null; R.bank(); }, signal));
      click($('[data-bback]'), () => { s.account = null; R.bank(); }, signal);
      click($('[data-bsendfrom]'), () => { s.from = $('[data-bsendfrom]').dataset.bsendfrom; s.view = 'transfer'; s.account = null; R.bank(); }, signal);
      $$('[data-bmode]').forEach((btn) => click(btn, () => { s.toMode = btn.dataset.bmode; R.bank(); }, signal));
      $('[data-bank="send"] [data-f="from"]')?.addEventListener('change', (e) => { s.from = e.target.value; if (s.toMode === 'own') R.bank(); }, { signal });
      $$('[data-bpay]').forEach((btn) => click(btn, async () => {
        btn.disabled = true;
        const res = await bankCall('PayInvoice', { invoice: Number(btn.dataset.bpay) });
        if (!res || res.error) { btn.disabled = false; return notify('Bank', bankError(res)); }
        notify('Bank', 'Bill paid');
        reload();
      }, signal));
      $$('[data-bfreeze]').forEach((btn) => click(btn, async () => {
        const freeze = btn.dataset.frozen !== '1';
        const res = await bankCall('FreezeCard', { card: Number(btn.dataset.bfreeze), frozen: freeze });
        if (!res || res.error) return notify('Bank', bankError(res));
        notify('Bank', freeze ? 'Card frozen' : 'Card unfrozen');
        s.cards = null;
        R.bank();
      }, signal));
      $('[data-bank="send"]')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const field = (k) => $(`[data-bank="send"] [data-f="${k}"]`);
        const amount = Math.floor(Number(field('amount').value.replace(/[^0-9]/g, '')));
        const args = { from: field('from').value, amount, reason: field('reason').value };
        if (s.toMode === 'own') args.toOwn = field('toOwn')?.value;
        else args.to = field('to').value.replace(/\s/g, '');
        if (!(args.to || args.toOwn) || !amount) return notify('Bank', !amount ? BANK_ERRORS.amount : 'Who should get it?');
        const res = await bankCall('Transfer', args);
        if (!res || res.error) return notify('Bank', bankError(res));
        notify('Bank', `Sent ${formatMoney(amount)}`);
        s.from = null;
        reload();
      }, { signal });
      $('[data-bank="repay"]')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const amount = Math.floor(Number($('[data-bank="repay"] [data-f="amount"]').value.replace(/[^0-9]/g, '')));
        if (!amount) return notify('Bank', BANK_ERRORS.amount);
        const res = await bankCall('RepayLoan', { amount });
        if (!res || res.error) return notify('Bank', bankError(res));
        notify('Bank', `Repaid ${formatMoney(amount)}`);
        reload();
      }, { signal });
    });
  }

  // ── Bank ──
  let bank = null;

  R.bank = function renderBank() {
    if (!bank) {
      paint(`<div class="capp bank-app"><header class="capp-top"><div><p class="capp-kicker">Finance</p><h1>Bank</h1></div></header><div class="capp-empty">Loading…</div></div>`);
      rpc('bankFull').then((full) => {
        if (full && full.full) { bank = full; return rerenderIf('bank'); }
        return rpc('bankLoad').then((res) => {
          bank = res || { bank: 0, cash: 0, history: [] };
          rerenderIf('bank');
        });
      });
      return;
    }
    if (bank.full) return renderFullBank();
    paint(`
      <div class="capp bank-app">
        <header class="capp-top"><div><p class="capp-kicker">Finance</p><h1>Bank</h1></div>
          <button type="button" class="capp-fab capp-fab--sm" data-bank="refresh" title="Refresh">↻</button></header>
        <section class="bank-card">
          <small>${h(bank.name || 'Checking')}${bank.account ? ` · ${h(bank.account)}` : ''}</small>
          <strong>${h(formatMoney(bank.bank))}</strong>
          <span>Available balance · ${h(formatMoney(bank.cash))} cash on hand</span>
        </section>
        <section class="capp-section">
          <h3>Send money</h3>
          <form class="msg-compose" data-bank="form" style="flex-wrap:wrap;gap:8px">
            <input data-bank="number" placeholder="Phone number" inputmode="tel" maxlength="15" autocomplete="off" />
            <input data-bank="amount" placeholder="Amount" inputmode="numeric" maxlength="9" autocomplete="off" />
            <button type="submit" class="capp-primary">Send</button>
          </form>
        </section>
        <section class="capp-section">
          <h3>Recent activity</h3>
          ${(bank.history || []).map((t) => `
            <div class="capp-row static">
              <strong>${h(t.label)}</strong>
              <span class="${t.amount < 0 ? 'neg' : 'pos'}">${h(formatMoney(t.amount))}</span>
              <small>${h(formatTime(t.at))}</small>
            </div>`).join('') || `<div class="capp-empty">No activity yet</div>`}
        </section>
      </div>`);
    bind((signal) => {
      click($('[data-bank="refresh"]'), () => { bank = null; R.bank(); }, signal);
      $('[data-bank="form"]')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const number = digits($('[data-bank="number"]').value);
        const amount = Math.floor(Number($('[data-bank="amount"]').value.replace(/[^0-9]/g, '')));
        if (!number || !amount) return notify('Bank', ERRORS.amount);
        const res = await rpc('bankTransfer', { number, amount });
        if (!res || res.error) return notify('Bank', errorText(res));
        notify('Bank', `Sent ${formatMoney(amount)} to ${nameFor(number)}`);
        bank = null;
        rerenderIf('bank');
      }, { signal });
    });
  };

  // ── Garage ──
  let garage = null;
  const STATE_LABEL = { out: 'Out', garage: 'In garage', impound: 'Impounded' };

  R.garage = function renderGarage() {
    if (!garage) {
      paint(`<div class="capp garage-app"><header class="capp-top"><div><p class="capp-kicker">Vehicles</p><h1>Garage</h1></div></header><div class="capp-empty">Loading…</div></div>`);
      rpc('garageLoad').then((res) => {
        garage = res || { available: false, vehicles: [] };
        rerenderIf('garage');
      });
      return;
    }
    const tint = { out: '#4caf50', garage: '#2196f3', impound: '#ff9800' };
    paint(`
      <div class="capp garage-app">
        <header class="capp-top"><div><p class="capp-kicker">Vehicles</p><h1>Garage</h1></div>
          <button type="button" class="capp-fab capp-fab--sm" data-garage="refresh" title="Refresh">↻</button></header>
        <button type="button" class="capp-primary garage-callmech" data-garage="mechanic">Call a mechanic to me</button>
        <div class="capp-list">
          ${
            !garage.available
              ? `<div class="capp-empty">Vehicle records aren't set up on this server yet.</div>`
              : garage.vehicles.map((v) => `
            <div class="capp-row garage-row" style="--tint:${tint[v.state] || '#888'}">
              <div>
                <strong>${h(v.brand ? `${v.brand} ${v.name}` : v.name)}</strong>
                <span>${h(v.plate)} · ${h(STATE_LABEL[v.state] || v.state)}${v.garage && v.state === 'garage' ? ` · ${h(v.garage)}` : ''}</span>
                <span>Fuel ${v.fuel}% · Engine ${v.engine}% · Body ${v.body}%</span>
              </div>
              ${v.spawned ? `<button type="button" class="capp-primary" data-garage-locate="${a(v.plate)}">Locate</button>` : ''}
            </div>`).join('') || `<div class="capp-empty">You don't own any vehicles yet.</div>`
          }
        </div>
      </div>`);
    bind((signal) => {
      click($('[data-garage="refresh"]'), () => { garage = null; R.garage(); }, signal);
      // the mechanic job tells the caller how it went (sent, wait, nobody on duty); only "not running" is shown here
      click($('[data-garage="mechanic"]'), async () => {
        const res = await rpc('garageCallMechanic', {});
        if (!res || res.error === 'unavailable') notify('Garage', 'No mechanic service on this server');
      }, signal);
      $$('[data-garage-locate]').forEach((btn) => click(btn, async () => {
        const pos = await rpc('garageLocate', { plate: btn.dataset.garageLocate });
        if (!pos) return notify('Garage', "Couldn't find that vehicle");
        api.nui('setWaypoint', pos);
        notify('Garage', 'GPS set to your vehicle');
      }, signal));
    });
  };

  // ── Jobs ──
  let jobs = null;

  R.jobs = function renderJobs() {
    if (!jobs) {
      paint(`<div class="capp jobs-app"><header class="capp-top"><div><p class="capp-kicker">Work</p><h1>Jobs</h1></div></header><div class="capp-empty">Loading…</div></div>`);
      rpc('jobsLoad').then((res) => {
        jobs = res || { current: {}, open: [] };
        rerenderIf('jobs');
      });
      return;
    }
    const c = jobs.current || {};
    paint(`
      <div class="capp jobs-app">
        <header class="capp-top"><div><p class="capp-kicker">Work</p><h1>Jobs</h1></div></header>
        <section class="bank-card" style="background:linear-gradient(135deg,#667eea,#764ba2)">
          <small>Current job</small>
          <strong>${h(c.label || 'Unemployed')}</strong>
          <span>${h(c.grade || '')}${c.payment ? ` · ${h(formatMoney(c.payment))} per paycheck` : ''}</span>
        </section>
        <div class="bank-actions">
          <button type="button" data-job="duty">${c.onduty ? 'Go off duty' : 'Go on duty'}</button>
        </div>
        <section class="capp-section">
          <h3>Open jobs</h3>
          ${(jobs.open || []).map((j) => `
            <article class="job-card">
              <div><strong>${h(j.label)}</strong><span>${h(formatMoney(j.pay))} per paycheck</span></div>
              <button type="button" class="capp-primary" data-job-take="${a(j.name)}">Take job</button>
            </article>`).join('') || `<div class="capp-empty">No open jobs right now</div>`}
        </section>
      </div>`);
    bind((signal) => {
      click($('[data-job="duty"]'), async () => {
        const res = await rpc('jobsDuty');
        if (!res) return notify('Jobs', ERRORS.slow);
        jobs.current = res;
        notify('Jobs', res.onduty ? 'You are on duty' : 'You are off duty');
        R.jobs();
      }, signal);
      $$('[data-job-take]').forEach((btn) => click(btn, async () => {
        const res = await rpc('jobsTake', { name: btn.dataset.jobTake });
        if (!res) return notify('Jobs', ERRORS.slow);
        jobs = res;
        notify('Jobs', `You now work as ${res.current.label}`);
        R.jobs();
      }, signal));
    });
  };

  // ── Weather (the game's) ──
  const WEATHER_TEMP = {
    Sunny: [84, 92], Clear: [72, 80], Cloudy: [66, 72], Overcast: [60, 66], Rain: [55, 62], Clearing: [62, 68],
    Thunderstorm: [52, 58], Smog: [74, 82], Foggy: [56, 62], Snow: [24, 32], 'Light snow': [28, 34], Blizzard: [14, 22],
    Spooky: [50, 56], Mild: [68, 74],
  };
  let lastWeather = '';
  api.on('world', (w) => {
    const key = `${w.weather}|${w.zone}|${w.temperature?.now ?? ''}`;
    if (key !== lastWeather) {
      lastWeather = key;
      rerenderIf('weather');
    }
  });

  R.weather = function renderWeather() {
    const w = window.VantaWorld?.get?.() || {};
    const cond = w.weather || 'Clear';
    const hour = w.hour ?? new Date().getHours();
    // vanta-weathersync's synced temperature when it's running; otherwise a made-up one for the weather
    const synced = w.temperature && typeof w.temperature.now === 'number' ? w.temperature : null;
    let lo, hi, now, hourly;
    if (synced) {
      [lo, hi, now] = [synced.low, synced.high, synced.now];
      hourly = (synced.hourly || []).map((t, i) => ({ h: `${(hour + i) % 24}:00`, t }));
    } else {
      [lo, hi] = WEATHER_TEMP[cond] || [68, 76];
      now = Math.round(lo + (hi - lo) * Math.max(0, Math.sin(((hour - 6) / 24) * Math.PI * 2)));
      hourly = Array.from({ length: 8 }, (_, i) => {
        const hr = (hour + i) % 24;
        return { h: `${hr}:00`, t: Math.round(lo + (hi - lo) * Math.max(0, Math.sin(((hr - 6) / 24) * Math.PI * 2))) };
      });
    }
    const unit = synced && synced.unit === 'C' ? 'C' : 'F';
    paint(`
      <div class="capp weather-app" data-cond="${a(cond)}">
        <header class="capp-top"><div><p class="capp-kicker">Lifestyle</p><h1>Weather</h1></div></header>
        <section class="weather-hero">
          <h2>${h(w.zone || 'Los Santos')}</h2>
          <div class="weather-temp">${now}°</div>
          <p>${h(cond)}</p>
          <small>H:${hi}° · L:${lo}°</small>
        </section>
        <section class="weather-hourly">${hourly.map((x) => `<div><span>${h(x.h)}</span><strong>${x.t}°</strong></div>`).join('')}</section>
        <section class="weather-stats">
          <div><span>Street</span><strong>${h(w.street || '—')}</strong></div>
          <div><span>Conditions</span><strong>${h(cond)}</strong></div>
          <div><span>UV Index</span><strong>${hi > (unit === 'C' ? 29 : 85) ? 'High' : 'Moderate'}</strong></div>
        </section>
      </div>`);
  };

  // ── Feeds: LifeInvader, Bleeter, Weazel News ──
  const feeds = {}; // [app] = posts

  function loadFeed(app) {
    return rpc('socialFeed', { app }).then((list) => {
      feeds[app] = Array.isArray(list) ? list : [];
      rerenderIf(app);
    });
  }

  const FEED_TITLES = { lifeinvader: 'LifeInvader', bleeter: 'Bleeter', weazel: 'Weazel News', instapic: 'InstaPic' };

  api.on('newPost', ({ app, post, announce }) => {
    if (!app || !post) return;
    if (feeds[app] && !feeds[app].some((p) => p.id === post.id)) feeds[app].unshift(post);
    if (announce && !api.isActive(app)) notify(FEED_TITLES[app], post.body || 'New post');
    rerenderIf(app);
  });

  function deletePost(app, id) {
    return rpc('socialDelete', { id }).then((ok) => {
      if (!ok) return notify(FEED_TITLES[app], "Couldn't delete that post");
      feeds[app] = (feeds[app] || []).filter((p) => p.id !== id);
      rerenderIf(app);
    });
  }

  function renderFeed(app, opts) {
    if (!feeds[app]) {
      paint(`<div class="capp feed-app" style="--feed-tint:${a(opts.tint)}"><header class="capp-top"><div><p class="capp-kicker">${h(opts.kicker)}</p><h1>${h(FEED_TITLES[app])}</h1></div></header><div class="capp-empty">Loading…</div></div>`);
      loadFeed(app);
      return;
    }
    const posts = feeds[app];
    paint(`
      <div class="capp feed-app" style="--feed-tint:${a(opts.tint)}">
        <header class="capp-top">
          <div><p class="capp-kicker">${h(opts.kicker)}</p><h1>${h(FEED_TITLES[app])}</h1></div>
          <button type="button" class="capp-fab capp-fab--sm" data-feed="refresh" title="Refresh">↻</button>
        </header>
        ${opts.note ? `<p class="gallery-url-hint">${h(opts.note)}</p>` : ''}
        <form class="feed-compose" data-feed="form">
          <input data-feed="input" placeholder="${a(opts.placeholder)}" maxlength="500" autocomplete="off" />
          <button type="submit" class="capp-primary">${h(opts.button || 'Post')}</button>
        </form>
        <div class="capp-list">
          ${posts.map((p) => `
            <article class="feed-card">
              <strong>${h(p.author)}</strong>
              <p>${h(p.body)}</p>
              ${p.image ? `<img src="${a(p.image)}" alt="" style="width:100%;border-radius:12px;margin-top:6px" />` : ''}
              <small>
                ${h(formatTime(p.at))}
                ${opts.likes ? ` · <button type="button" class="feed-like" data-feed-like="${p.id}" style="background:none;border:0;color:inherit;cursor:pointer">${p.liked ? '♥' : '♡'} ${p.likes || 0}</button>` : ''}
                ${p.canDelete ? ` · <button type="button" data-feed-del="${p.id}" style="background:none;border:0;color:#ff6b6b;cursor:pointer">Delete</button>` : ''}
              </small>
            </article>`).join('') || `<div class="capp-empty">Nothing here yet. Be the first.</div>`}
        </div>
      </div>`);
    bind((signal) => {
      click($('[data-feed="refresh"]'), () => { feeds[app] = null; renderFeed(app, opts); }, signal);
      $('[data-feed="form"]')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const input = $('[data-feed="input"]');
        const text = input.value.trim();
        if (!text) return;
        const res = await rpc('socialPost', { app, text });
        if (!res || res.error) return notify(FEED_TITLES[app], errorText(res));
        input.value = '';
        if (!feeds[app].some((p) => p.id === res.post.id)) feeds[app].unshift({ ...res.post, mine: true, canDelete: true });
        notify(FEED_TITLES[app], 'Posted');
        rerenderIf(app);
      }, { signal });
      $$('[data-feed-like]').forEach((btn) => click(btn, async () => {
        const res = await rpc('socialLike', { id: Number(btn.dataset.feedLike) });
        const post = feeds[app].find((p) => p.id === Number(btn.dataset.feedLike));
        if (res && post) { post.liked = res.liked; post.likes = res.likes; rerenderIf(app); }
      }, signal));
      $$('[data-feed-del]').forEach((btn) => click(btn, () => deletePost(app, Number(btn.dataset.feedDel)), signal));
    });
  }

  R.lifeinvader = () => renderFeed('lifeinvader', { kicker: 'Ads', tint: '#3b82f6', placeholder: 'Write an ad…', button: 'Post ad', note: 'Ads are paid from your bank account.' });
  R.bleeter = () => renderFeed('bleeter', { kicker: 'Social', tint: '#38bdf8', placeholder: 'What’s happening?', likes: true });
  R.weazel = () => renderFeed('weazel', { kicker: 'News', tint: '#f87171', placeholder: 'Publish a story (reporters only)…', button: 'Publish' });

  // ── InstaPic ──
  const insta = { tab: 'home', compose: false, draftUrl: '', draftCaption: '', commentsFor: null, editAvatar: false, profile: null };

  function instaAvatar(name, src, size) {
    const cls = ['insta-avatar', size].filter(Boolean).join(' ');
    if (src && /^https:\/\//.test(src)) {
      return `<span class="${cls} has-photo" style="background-image:url('${a(src)}')" role="img" aria-label="${a(name || 'avatar')}"></span>`;
    }
    return `<span class="${cls}" style="background:${a(avatarColor(name || '?'))}">${h(String(name || '?').charAt(0).toUpperCase())}</span>`;
  }

  function timeAgo(ts) {
    const mins = Math.max(1, Math.round((Date.now() - ts) / 60000));
    if (mins < 60) return `${mins}m`;
    const hrs = Math.round(mins / 60);
    return hrs < 24 ? `${hrs}h` : `${Math.round(hrs / 24)}d`;
  }

  function loadInsta() {
    if (!insta.profile) {
      rpc('instapicProfile').then((p) => {
        insta.profile = p || { username: 'you' };
        rerenderIf('instapic');
      });
    }
    if (!feeds.instapic) loadFeed('instapic');
  }

  function galleryPicker(attr) {
    const photos = gallery();
    if (!photos.length) return '';
    return `<div class="insta-gallery-pick"><p>From Gallery</p><div class="insta-gallery-row">
      ${photos.slice(0, 16).map((p) => `<button type="button" class="insta-gal-thumb" ${attr}="${a(p.src)}" style="background-image:url('${a(p.src)}')"></button>`).join('')}
    </div></div>`;
  }

  R.instapic = function renderInstapic() {
    loadInsta();
    const profile = insta.profile || { username: '…' };
    const posts = feeds.instapic || [];
    const myName = profile.username;

    if (insta.commentsFor) {
      const post = posts.find((p) => p.id === insta.commentsFor);
      if (!post) { insta.commentsFor = null; return R.instapic(); }
      paint(`
        <div class="insta-app">
          <header class="insta-top"><button type="button" data-insta="comments-back">‹</button><strong>Comments</strong><span></span></header>
          <div class="insta-comments-caption">${instaAvatar(post.author, post.avatar)}<p><strong>${h(post.author)}</strong> ${h(post.body)}</p></div>
          <div class="insta-comments-list" data-insta="comments-scroll">
            ${(post.comments || []).map((c) => `
              <div class="insta-comment">${instaAvatar(c.user, null, 'sm')}<div><p><strong>${h(c.user)}</strong> ${h(c.text)}</p></div></div>`).join('')
              || `<div class="capp-empty">No comments yet. Be the first.</div>`}
          </div>
          <form class="insta-comment-compose" data-insta="comment-form">
            ${instaAvatar(myName, profile.avatar, 'sm')}
            <input data-insta="comment-input" placeholder="Add a comment…" maxlength="300" autocomplete="off" />
            <button type="submit" class="insta-share">Post</button>
          </form>
        </div>`);
      const scroller = $('[data-insta="comments-scroll"]');
      if (scroller) scroller.scrollTop = scroller.scrollHeight;
      bind((signal) => {
        click($('[data-insta="comments-back"]'), () => { insta.commentsFor = null; R.instapic(); }, signal);
        $('[data-insta="comment-form"]')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          const text = $('[data-insta="comment-input"]').value.trim();
          if (!text) return;
          const res = await rpc('socialComment', { id: post.id, text });
          if (!res || res.error) return notify('InstaPic', errorText(res));
          post.comments = post.comments || [];
          post.comments.push(res.comment);
          R.instapic();
        }, { signal });
      });
      return;
    }

    if (insta.editAvatar) {
      paint(`
        <div class="insta-app">
          <header class="insta-top"><button type="button" data-insta="avatar-back">‹</button><strong>Profile photo</strong><span></span></header>
          <div class="insta-compose">
            <div class="insta-avatar-preview-wrap">${instaAvatar(myName, profile.avatar, 'xl')}</div>
            ${profile.avatar ? `<div class="insta-compose-actions"><button type="button" class="insta-remove-avatar" data-insta="avatar-remove">Remove</button></div>` : ''}
            <label class="capp-field"><span>Image link</span><input data-insta="avatar-url" placeholder="https://…" /></label>
            <button type="button" class="capp-primary" data-insta="avatar-url-save">Use link</button>
            ${galleryPicker('data-insta-avatar-gal')}
          </div>
        </div>`);
      const setAvatar = async (url) => {
        const res = await rpc('instapicAvatar', { url });
        if (!res || res.error) return notify('InstaPic', errorText(res));
        profile.avatar = res.avatar;
        insta.editAvatar = false;
        insta.tab = 'profile';
        notify('InstaPic', url ? 'Profile photo updated' : 'Profile photo removed');
        R.instapic();
      };
      bind((signal) => {
        click($('[data-insta="avatar-back"]'), () => { insta.editAvatar = false; R.instapic(); }, signal);
        click($('[data-insta="avatar-remove"]'), () => setAvatar(null), signal);
        click($('[data-insta="avatar-url-save"]'), () => setAvatar($('[data-insta="avatar-url"]').value.trim()), signal);
        $$('[data-insta-avatar-gal]').forEach((btn) => click(btn, () => setAvatar(btn.dataset.instaAvatarGal), signal));
      });
      return;
    }

    if (insta.compose) {
      paint(`
        <div class="insta-app">
          <header class="insta-top">
            <button type="button" data-insta="cancel">✕</button><strong>New post</strong>
            <button type="button" class="insta-share" data-insta="share">Share</button>
          </header>
          <div class="insta-compose">
            <div class="insta-compose-preview" style="background-image:url('${a(insta.draftUrl)}')">
              ${insta.draftUrl ? '' : '<span>Pick a photo from your Gallery, or paste a link</span>'}
            </div>
            <label class="capp-field"><span>Image link</span><input data-insta="url" value="${a(insta.draftUrl)}" placeholder="https://…" /></label>
            <label class="capp-field"><span>Caption</span><textarea data-insta="caption" rows="3" maxlength="500" placeholder="Write a caption…">${h(insta.draftCaption)}</textarea></label>
            ${galleryPicker('data-insta-gal')}
          </div>
        </div>`);
      bind((signal) => {
        click($('[data-insta="cancel"]'), () => { insta.compose = false; R.instapic(); }, signal);
        $('[data-insta="url"]')?.addEventListener('input', (e) => {
          insta.draftUrl = e.target.value.trim();
          const preview = $('.insta-compose-preview');
          if (preview) preview.style.backgroundImage = insta.draftUrl ? `url('${insta.draftUrl.replace(/'/g, '%27')}')` : '';
        }, { signal });
        $('[data-insta="caption"]')?.addEventListener('input', (e) => { insta.draftCaption = e.target.value; }, { signal });
        $$('[data-insta-gal]').forEach((btn) => click(btn, () => { insta.draftUrl = btn.dataset.instaGal; R.instapic(); }, signal));
        click($('[data-insta="share"]'), async () => {
          if (!/^https:\/\//.test(insta.draftUrl)) return notify('InstaPic', 'Pick a photo or paste an image link first');
          const res = await rpc('socialPost', { app: 'instapic', text: insta.draftCaption.trim(), image: insta.draftUrl });
          if (!res || res.error) return notify('InstaPic', errorText(res));
          if (feeds.instapic && !feeds.instapic.some((p) => p.id === res.post.id)) feeds.instapic.unshift({ ...res.post, mine: true, canDelete: true, comments: [] });
          insta.compose = false;
          insta.draftUrl = '';
          insta.draftCaption = '';
          insta.tab = 'home';
          notify('InstaPic', 'Post shared');
          R.instapic();
        }, signal);
      });
      return;
    }

    // stories: people who posted in the last day
    const dayAgo = Date.now() - 86400000;
    const storyUsers = [];
    posts.forEach((p) => {
      if (p.at > dayAgo && !storyUsers.some((s) => s.name === p.author)) storyUsers.push({ name: p.author, avatar: p.avatar });
    });
    const mine = posts.filter((p) => p.mine);
    const tab = insta.tab;

    const postHtml = (p) => `
      <article class="insta-post" data-post="${p.id}">
        <header class="insta-post-head">
          ${instaAvatar(p.author, p.avatar)}
          <div><strong>${h(p.author)}${p.verified ? api.verifiedBadge('sm') : ''}</strong><small>${h(timeAgo(p.at))}</small></div>
          ${p.canDelete ? `<button type="button" data-insta-del="${p.id}" title="Delete" style="margin-left:auto;background:none;border:0;color:#ff6b6b;cursor:pointer">Delete</button>` : ''}
        </header>
        <div class="insta-media" style="background-image:url('${a(p.image)}')"></div>
        <div class="insta-actions">
          <button type="button" class="${p.liked ? 'liked' : ''}" data-insta-like="${p.id}">${p.liked ? '♥' : '♡'}</button>
          <button type="button" data-insta-comments="${p.id}">💬</button>
        </div>
        <div class="insta-meta">
          <strong>${Number(p.likes || 0).toLocaleString()} likes</strong>
          ${p.body ? `<p><strong>${h(p.author)}</strong> ${h(p.body)}</p>` : ''}
          ${(p.comments || []).slice(-2).map((c) => `<p class="insta-comment-preview"><strong>${h(c.user)}</strong> ${h(c.text)}</p>`).join('')}
          <button type="button" class="insta-view-comments" data-insta-comments="${p.id}">${(p.comments || []).length > 2 ? `View all ${p.comments.length} comments` : (p.comments || []).length ? 'View comments' : 'Add a comment…'}</button>
        </div>
      </article>`;

    paint(`
      <div class="insta-app">
        <header class="insta-top">
          <strong class="insta-logo">InstaPic</strong>
          <button type="button" class="insta-add" data-insta="compose" title="New post">＋</button>
        </header>
        ${
          tab === 'home'
            ? `<div class="insta-stories">
                ${storyUsers.slice(0, 10).map((s) => `
                  <button type="button" class="insta-story" data-insta-story="${a(s.name)}">
                    <span class="insta-story-ring" style="--tint:${a(avatarColor(s.name))}">
                      ${s.avatar ? `<span class="has-photo" style="background-image:url('${a(s.avatar)}')"></span>` : `<span style="background:${a(avatarColor(s.name))}">${h(s.name.charAt(0).toUpperCase())}</span>`}
                    </span>
                    <small>${h(s.name)}</small>
                  </button>`).join('')}
              </div>
              <div class="insta-feed">${posts.map(postHtml).join('') || `<div class="capp-empty">${feeds.instapic ? 'No posts yet. Tap ＋ to share the first.' : 'Loading…'}</div>`}</div>`
            : tab === 'search'
              ? `<div class="insta-explore">
                  <input type="search" data-insta="search" placeholder="Search people" />
                  <div class="insta-grid">${posts.map((p) => `<button type="button" class="insta-grid-tile" data-insta-user="${a(p.author)}" data-insta-focus="${p.id}" style="background-image:url('${a(p.image)}')"></button>`).join('')}</div>
                </div>`
              : `<div class="insta-profile">
                  <div class="insta-profile-head">
                    <button type="button" class="insta-avatar-btn" data-insta="edit-avatar" title="Change profile photo">
                      ${instaAvatar(myName, profile.avatar, 'xl')}<span class="insta-avatar-cam">✎</span>
                    </button>
                    <div class="insta-profile-stats">
                      <div><strong>${mine.length}</strong><span>Posts</span></div>
                      <div><strong>${mine.reduce((n, p) => n + Number(p.likes || 0), 0)}</strong><span>Likes</span></div>
                    </div>
                  </div>
                  <div class="insta-profile-bio">
                    <strong>${h(myName)}${profile.verified ? api.verifiedBadge() : ''}</strong>
                    <p class="insta-verify-status">${profile.verified ? 'Verified account' : 'Not verified'}</p>
                    <button type="button" class="insta-edit-pfp-btn" data-insta="edit-avatar">Edit profile photo</button>
                    ${profile.canVerify ? `<p class="insta-verify-hint">Staff: /instaverify [id] gives someone the verified badge</p>` : ''}
                  </div>
                  <div class="insta-grid">${mine.map((p) => `<button type="button" class="insta-grid-tile" data-insta-focus="${p.id}" style="background-image:url('${a(p.image)}')"></button>`).join('') || `<div class="capp-empty">No posts yet. Tap ＋ to share.</div>`}</div>
                </div>`
        }
        <nav class="insta-tabbar">
          <button type="button" class="${tab === 'home' ? 'active' : ''}" data-insta-tab="home">⌂</button>
          <button type="button" class="${tab === 'search' ? 'active' : ''}" data-insta-tab="search">⌕</button>
          <button type="button" data-insta="compose">＋</button>
          <button type="button" class="${tab === 'profile' ? 'active' : ''}" data-insta-tab="profile">☺</button>
        </nav>
      </div>`);

    bind((signal) => {
      $$('[data-insta-tab]').forEach((btn) => click(btn, () => { insta.tab = btn.dataset.instaTab; R.instapic(); }, signal));
      $$('[data-insta="compose"]').forEach((btn) => click(btn, () => { insta.compose = true; R.instapic(); }, signal));
      $$('[data-insta="edit-avatar"]').forEach((btn) => click(btn, () => { insta.editAvatar = true; R.instapic(); }, signal));
      $$('[data-insta-like]').forEach((btn) => click(btn, async () => {
        const id = Number(btn.dataset.instaLike);
        const res = await rpc('socialLike', { id });
        const post = posts.find((p) => p.id === id);
        if (res && post) { post.liked = res.liked; post.likes = res.likes; R.instapic(); }
      }, signal));
      $$('[data-insta-comments]').forEach((btn) => click(btn, () => { insta.commentsFor = Number(btn.dataset.instaComments); R.instapic(); }, signal));
      $$('[data-insta-del]').forEach((btn) => click(btn, () => deletePost('instapic', Number(btn.dataset.instaDel)), signal));
      $$('[data-insta-focus]').forEach((btn) => click(btn, () => {
        insta.tab = 'home';
        R.instapic();
        $(`[data-post="${btn.dataset.instaFocus}"]`)?.scrollIntoView({ block: 'start' });
      }, signal));
      $('[data-insta="search"]')?.addEventListener('input', (e) => {
        const q = e.target.value.trim().toLowerCase();
        $$('[data-insta-user]').forEach((tile) => { tile.style.display = !q || tile.dataset.instaUser.toLowerCase().includes(q) ? '' : 'none'; });
      }, { signal });
    });
  };

  // When the app is opened again, reload data that may have changed elsewhere
  const FRESH = { bank: () => { bank = null; }, garage: () => { garage = null; }, jobs: () => { jobs = null; } };
  Object.entries(FRESH).forEach(([id, reset]) => {
    const render = R[id];
    let lastRoot = null;
    R[id] = () => {
      // opening an app makes a new root element; re-renders reuse it
      if (api.root !== lastRoot) {
        lastRoot = api.root;
        reset();
      }
      render();
    };
  });
};
