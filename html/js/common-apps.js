/**
 * Built-in common phone/tablet apps (Notes, Calculator, Weather, Clock, etc.).
 * Each app persists to localStorage under the device storage prefix.
 */
window.createCommonApps = function createCommonApps(options = {}) {
  const prefix = options.storagePrefix || 'tablet_';
  const onNotify = typeof options.onNotify === 'function' ? options.onNotify : null;
  const onOpenApp = typeof options.onOpenApp === 'function' ? options.onOpenApp : null;
  const nuiFetch = typeof options.nuiFetch === 'function' ? options.nuiFetch : null;

  const META = [
    {
      id: 'phone',
      label: 'Phone',
      tint: '#5ddea5',
      color: 'linear-gradient(135deg, #11998e 0%, #38ef7d 100%)',
      edge: true,
      phoneOnly: true,
    },
    {
      id: 'messages',
      label: 'Messages',
      tint: '#5ddea5',
      color: 'linear-gradient(135deg, #11998e 0%, #38ef7d 100%)',
      edge: true,
    },
    {
      id: 'contacts',
      label: 'Contacts',
      tint: '#6ec1ff',
      color: 'linear-gradient(135deg, #4facfe 0%, #00f2fe 100%)',
      edge: true,
    },
    {
      id: 'notes',
      label: 'Notes',
      tint: '#f0c75e',
      color: 'linear-gradient(135deg, #f6d365 0%, #fda085 100%)',
      edge: true,
    },
    {
      id: 'calculator',
      label: 'Calculator',
      tint: '#8b93a7',
      color: 'linear-gradient(135deg, #bdc3c7 0%, #2c3e50 100%)',
      edge: true,
    },
    {
      id: 'weather',
      label: 'Weather',
      tint: '#6ec1ff',
      color: 'linear-gradient(135deg, #89f7fe 0%, #66a6ff 100%)',
      edge: true,
    },
    {
      id: 'clock',
      label: 'Clock',
      tint: '#9b8cff',
      color: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
      edge: true,
    },
    {
      id: 'calendar',
      label: 'Calendar',
      tint: '#ff6b6b',
      color: 'linear-gradient(135deg, #ff6b6b 0%, #ee5a24 100%)',
      edge: true,
    },
    {
      id: 'camera',
      label: 'Camera',
      tint: '#c4c4c4',
      color: 'linear-gradient(135deg, #e0e0e0 0%, #5a5a5a 100%)',
      edge: true,
    },
    {
      id: 'gallery',
      label: 'Gallery',
      tint: '#ff8fab',
      color: 'linear-gradient(135deg, #ff9a9e 0%, #fecfef 100%)',
      edge: true,
    },
    {
      id: 'browser',
      label: 'Chrome',
      tint: '#4285f4',
      color: 'linear-gradient(135deg, #4285f4 0%, #34a853 50%, #fbbc05 75%, #ea4335 100%)',
      edge: true,
    },
    {
      id: 'bank',
      label: 'Bank',
      tint: '#7ddea8',
      color: 'linear-gradient(135deg, #0ba360 0%, #3cba92 100%)',
      edge: true,
    },
    {
      id: 'garage',
      label: 'Garage',
      tint: '#ffb347',
      color: 'linear-gradient(135deg, #f7971e 0%, #ffd200 100%)',
      edge: true,
    },
    {
      id: 'jobs',
      label: 'Jobs',
      tint: '#9b8cff',
      color: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
      edge: true,
    },
    {
      id: 'flashlight',
      label: 'Flashlight',
      tint: '#ffe66d',
      color: 'linear-gradient(135deg, #f9d423 0%, #ff4e50 100%)',
      edge: true,
    },
    {
      id: 'lifeinvader',
      label: 'LifeInvader',
      tint: '#3b82f6',
      color: 'linear-gradient(135deg, #3b82f6 0%, #1d4ed8 100%)',
      edge: true,
    },
    {
      id: 'bleeter',
      label: 'Bleeter',
      tint: '#38bdf8',
      color: 'linear-gradient(135deg, #38bdf8 0%, #0284c7 100%)',
      edge: true,
    },
    {
      id: 'weazel',
      label: 'Weazel News',
      tint: '#f87171',
      color: 'linear-gradient(135deg, #f87171 0%, #b91c1c 100%)',
      edge: true,
    },
    {
      id: 'instapic',
      label: 'InstaPic',
      tint: '#e1306c',
      color: 'linear-gradient(45deg, #f09433 0%, #e6683c 25%, #dc2743 50%, #cc2366 75%, #bc1888 100%)',
      edge: true,
    },
  ];

  const KEYS = {
    notes: `${prefix}notes_v1`,
    contacts: `${prefix}contacts_v1`,
    messages: `${prefix}messages_v1`,
    calls: `${prefix}calls_v1`,
    gallery: `${prefix}gallery_v1`,
    calendar: `${prefix}calendar_v1`,
    bank: `${prefix}bank_v1`,
    garage: `${prefix}garage_v1`,
    jobs: `${prefix}jobs_v1`,
    alarms: `${prefix}alarms_v1`,
    instapic: `${prefix}instapic_v1`,
  };

  let root = null;
  let activeId = null;
  let abort = null;
  let tickTimer = null;

  function sk(key) {
    return KEYS[key] || `${prefix}${key}`;
  }

  function uid(tag) {
    return `${tag}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function escapeAttr(str) {
    return escapeHtml(str).replace(/'/g, '&#39;');
  }

  function loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(sk(key));
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return parsed == null ? fallback : parsed;
    } catch {
      return fallback;
    }
  }

  function saveJson(key, value) {
    localStorage.setItem(sk(key), JSON.stringify(value));
  }

  function notify(title, message) {
    if (onNotify) onNotify({ title, message });
  }

  function readImageFile(file, maxSize = 1280, quality = 0.82) {
    return new Promise((resolve, reject) => {
      if (!file || !String(file.type || '').startsWith('image/')) {
        reject(new Error('Not an image'));
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/jpeg', quality));
        };
        img.onerror = () => reject(new Error('Bad image'));
        img.src = reader.result;
      };
      reader.onerror = () => reject(new Error('Read failed'));
      reader.readAsDataURL(file);
    });
  }

  function verifiedBadge(size) {
    const cls = size === 'sm' ? 'insta-verified sm' : 'insta-verified';
    return `<span class="${cls}" title="Verified" aria-label="Verified">✓</span>`;
  }

  function clearTick() {
    if (tickTimer) {
      clearInterval(tickTimer);
      tickTimer = null;
    }
  }

  function unmount() {
    clearTick();
    if (abort) {
      abort.abort();
      abort = null;
    }
    if (root?.parentNode) root.remove();
    root = null;
    activeId = null;
  }

  function paint(html) {
    if (!root) return;
    root.innerHTML = html;
    const meta = META.find((a) => a.id === activeId);
    if (meta?.tint) {
      root.style.setProperty('--tint', meta.tint);
      const capp = root.querySelector('.capp');
      if (capp) capp.style.setProperty('--tint', meta.tint);
    }
  }

  function bind(fn) {
    if (abort) abort.abort();
    abort = new AbortController();
    fn(abort.signal);
  }

  // A new character starts with empty apps (the old sample notes and events are gone)
  function seedNotes() {
    const list = loadJson('notes', null);
    return Array.isArray(list) ? list : [];
  }

  function seedCalendar() {
    const list = loadJson('calendar', null);
    return Array.isArray(list) ? list : [];
  }

  function pad(n) {
    return String(n).padStart(2, '0');
  }

  function formatTime(ts) {
    try {
      return new Date(ts).toLocaleString([], {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      });
    } catch {
      return '';
    }
  }

  function formatMoney(n) {
    const sign = n < 0 ? '-' : '';
    return `${sign}$${Math.abs(Math.round(n)).toLocaleString()}`;
  }

  /* ───────────── Notes ───────────── */
  const notesState = { view: 'list', editId: null };

  function renderNotes() {
    const notes = seedNotes().sort((a, b) => (b.updated || 0) - (a.updated || 0));
    if (notesState.view === 'edit') {
      const note = notes.find((n) => n.id === notesState.editId) || {
        id: notesState.editId,
        title: '',
        body: '',
      };
      paint(`
        <div class="capp notes-app">
          <header class="capp-top">
            <button type="button" data-notes="back">‹ Notes</button>
            <button type="button" class="capp-primary" data-notes="save">Save</button>
          </header>
          <input class="notes-title" data-notes="title" placeholder="Title" value="${escapeAttr(note.title)}" />
          <textarea class="notes-body" data-notes="body" placeholder="Start writing…">${escapeHtml(note.body)}</textarea>
          <button type="button" class="capp-danger" data-notes="delete">Delete note</button>
        </div>
      `);
      bind((signal) => {
        root.querySelector('[data-notes="back"]')?.addEventListener('click', () => {
          notesState.view = 'list';
          notesState.editId = null;
          renderNotes();
        }, { signal });
        root.querySelector('[data-notes="save"]')?.addEventListener('click', () => {
          const title = root.querySelector('[data-notes="title"]')?.value?.trim() || 'Untitled';
          const body = root.querySelector('[data-notes="body"]')?.value || '';
          const list = seedNotes();
          const idx = list.findIndex((n) => n.id === notesState.editId);
          const item = { id: notesState.editId, title, body, updated: Date.now() };
          if (idx >= 0) list[idx] = item;
          else list.unshift(item);
          saveJson('notes', list);
          notesState.view = 'list';
          notesState.editId = null;
          renderNotes();
          notify('Notes', 'Note saved');
        }, { signal });
        root.querySelector('[data-notes="delete"]')?.addEventListener('click', () => {
          saveJson(
            'notes',
            seedNotes().filter((n) => n.id !== notesState.editId)
          );
          notesState.view = 'list';
          notesState.editId = null;
          renderNotes();
        }, { signal });
      });
      return;
    }

    paint(`
      <div class="capp notes-app">
        <header class="capp-top">
          <div>
            <p class="capp-kicker">Productivity</p>
            <h1>Notes</h1>
          </div>
          <button type="button" class="capp-fab" data-notes="new" aria-label="New note">＋</button>
        </header>
        <div class="capp-list">
          ${
            notes.length
              ? notes
                  .map(
                    (n) => `
              <button type="button" class="capp-row" data-notes-open="${escapeAttr(n.id)}">
                <strong>${escapeHtml(n.title || 'Untitled')}</strong>
                <span>${escapeHtml((n.body || '').split('\n')[0].slice(0, 80) || 'No additional text')}</span>
                <small>${escapeHtml(formatTime(n.updated))}</small>
              </button>`
                  )
                  .join('')
              : `<div class="capp-empty">No notes yet. Tap + to create one.</div>`
          }
        </div>
      </div>
    `);
    bind((signal) => {
      root.querySelector('[data-notes="new"]')?.addEventListener(
        'click',
        () => {
          notesState.view = 'edit';
          notesState.editId = uid('n');
          renderNotes();
        },
        { signal }
      );
      root.querySelectorAll('[data-notes-open]').forEach((btn) => {
        btn.addEventListener(
          'click',
          () => {
            notesState.view = 'edit';
            notesState.editId = btn.dataset.notesOpen;
            renderNotes();
          },
          { signal }
        );
      });
    });
  }

  /* ───────────── Calculator ───────────── */
  const calc = { display: '0', expr: '', justEval: false };

  function renderCalculator() {
    const keys = [
      ['C', '±', '%', '÷'],
      ['7', '8', '9', '×'],
      ['4', '5', '6', '−'],
      ['1', '2', '3', '+'],
      ['0', '.', '='],
    ];
    paint(`
      <div class="capp calc-app">
        <div class="calc-display">
          <small>${escapeHtml(calc.expr)}</small>
          <strong>${escapeHtml(calc.display)}</strong>
        </div>
        <div class="calc-pad">
          ${keys
            .map(
              (row) =>
                `<div class="calc-row ${row.includes('0') ? 'calc-row--wide' : ''}">${row
                  .map((k) => {
                    const op = '÷×−+=C±%'.includes(k);
                    return `<button type="button" class="calc-key ${op ? 'calc-key--op' : ''} ${k === '0' ? 'calc-key--zero' : ''}" data-calc="${escapeAttr(k)}">${escapeHtml(k)}</button>`;
                  })
                  .join('')}</div>`
            )
            .join('')}
        </div>
      </div>
    `);
    bind((signal) => {
      root.querySelectorAll('[data-calc]').forEach((btn) => {
        btn.addEventListener('click', () => calcPress(btn.dataset.calc), { signal });
      });
    });
  }

  function calcPress(key) {
    const ops = { '÷': '/', '×': '*', '−': '-', '+': '+' };
    if (key === 'C') {
      calc.display = '0';
      calc.expr = '';
      calc.justEval = false;
    } else if (key === '±') {
      if (calc.display !== '0') calc.display = String(-Number(calc.display));
    } else if (key === '%') {
      calc.display = String(Number(calc.display) / 100);
    } else if (key === '=') {
      try {
        const raw = (calc.expr + calc.display).replace(/[^0-9+\-*/().]/g, '');
        // eslint-disable-next-line no-new-func
        const result = Function(`"use strict"; return (${raw})`)();
        calc.expr = `${calc.expr}${calc.display} =`;
        calc.display = String(Number.isFinite(result) ? +Number(result).toPrecision(12) : 'Error');
        calc.justEval = true;
      } catch {
        calc.display = 'Error';
        calc.justEval = true;
      }
    } else if (ops[key]) {
      if (calc.justEval) {
        calc.expr = calc.display + ops[key];
        calc.justEval = false;
      } else {
        calc.expr += calc.display + ops[key];
      }
      calc.display = '0';
    } else if (key === '.') {
      if (calc.justEval) {
        calc.display = '0.';
        calc.expr = '';
        calc.justEval = false;
      } else if (!calc.display.includes('.')) calc.display += '.';
    } else {
      if (calc.justEval) {
        calc.display = key;
        calc.expr = '';
        calc.justEval = false;
      } else if (calc.display === '0') calc.display = key;
      else if (calc.display.length < 14) calc.display += key;
    }
    renderCalculator();
  }

  /* ───────────── Clock ───────────── */
  const clockState = { tab: 'clock', stopMs: 0, stopRunning: false, stopStarted: 0, timerLeft: 0, timerRunning: false, timerEnd: 0 };

  function renderClock() {
    const now = new Date();
    const tabs = ['clock', 'stopwatch', 'timer'];
    let body = '';
    if (clockState.tab === 'clock') {
      body = `
        <div class="clock-face">
          <div class="clock-time" data-clock="now">${escapeHtml(
            now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' })
          )}</div>
          <div class="clock-date">${escapeHtml(
            now.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })
          )}</div>
        </div>
        <div class="clock-world">
          <div><span>London</span><strong>${escapeHtml(worldTime('Europe/London'))}</strong></div>
          <div><span>New York</span><strong>${escapeHtml(worldTime('America/New_York'))}</strong></div>
          <div><span>Tokyo</span><strong>${escapeHtml(worldTime('Asia/Tokyo'))}</strong></div>
        </div>`;
    } else if (clockState.tab === 'stopwatch') {
      const ms = clockState.stopRunning ? Date.now() - clockState.stopStarted + clockState.stopMs : clockState.stopMs;
      body = `
        <div class="clock-face">
          <div class="clock-time" data-clock="sw">${formatStop(ms)}</div>
        </div>
        <div class="clock-actions">
          <button type="button" data-clock="sw-reset">Reset</button>
          <button type="button" class="capp-primary" data-clock="sw-toggle">${clockState.stopRunning ? 'Stop' : 'Start'}</button>
        </div>`;
    } else {
      const left = clockState.timerRunning ? Math.max(0, clockState.timerEnd - Date.now()) : clockState.timerLeft;
      body = `
        <div class="clock-face">
          <div class="clock-time" data-clock="tm">${formatStop(left, true)}</div>
        </div>
        <div class="clock-presets">
          ${[60, 180, 300, 600]
            .map((s) => `<button type="button" data-clock-set="${s}">${s / 60}m</button>`)
            .join('')}
        </div>
        <div class="clock-actions">
          <button type="button" data-clock="tm-reset">Reset</button>
          <button type="button" class="capp-primary" data-clock="tm-toggle">${clockState.timerRunning ? 'Pause' : 'Start'}</button>
        </div>`;
    }

    paint(`
      <div class="capp clock-app">
        <header class="capp-top"><div><p class="capp-kicker">Utilities</p><h1>Clock</h1></div></header>
        <div class="capp-tabs">
          ${tabs
            .map(
              (t) =>
                `<button type="button" class="${clockState.tab === t ? 'active' : ''}" data-clock-tab="${t}">${t[0].toUpperCase() + t.slice(1)}</button>`
            )
            .join('')}
        </div>
        ${body}
      </div>
    `);

    clearTick();
    tickTimer = setInterval(() => {
      if (!root || activeId !== 'clock') return;
      if (clockState.tab === 'clock') {
        const el = root.querySelector('[data-clock="now"]');
        if (el) el.textContent = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' });
      } else if (clockState.tab === 'stopwatch' && clockState.stopRunning) {
        const el = root.querySelector('[data-clock="sw"]');
        const ms = Date.now() - clockState.stopStarted + clockState.stopMs;
        if (el) el.textContent = formatStop(ms);
      } else if (clockState.tab === 'timer' && clockState.timerRunning) {
        const left = Math.max(0, clockState.timerEnd - Date.now());
        const el = root.querySelector('[data-clock="tm"]');
        if (el) el.textContent = formatStop(left, true);
        if (left <= 0) {
          clockState.timerRunning = false;
          clockState.timerLeft = 0;
          notify('Timer', 'Time’s up!');
          renderClock();
        }
      }
    }, 200);

    bind((signal) => {
      root.querySelectorAll('[data-clock-tab]').forEach((btn) => {
        btn.addEventListener(
          'click',
          () => {
            clockState.tab = btn.dataset.clockTab;
            renderClock();
          },
          { signal }
        );
      });
      root.querySelector('[data-clock="sw-toggle"]')?.addEventListener(
        'click',
        () => {
          if (clockState.stopRunning) {
            clockState.stopMs += Date.now() - clockState.stopStarted;
            clockState.stopRunning = false;
          } else {
            clockState.stopStarted = Date.now();
            clockState.stopRunning = true;
          }
          renderClock();
        },
        { signal }
      );
      root.querySelector('[data-clock="sw-reset"]')?.addEventListener(
        'click',
        () => {
          clockState.stopMs = 0;
          clockState.stopRunning = false;
          renderClock();
        },
        { signal }
      );
      root.querySelectorAll('[data-clock-set]').forEach((btn) => {
        btn.addEventListener(
          'click',
          () => {
            clockState.timerLeft = Number(btn.dataset.clockSet) * 1000;
            clockState.timerRunning = false;
            renderClock();
          },
          { signal }
        );
      });
      root.querySelector('[data-clock="tm-toggle"]')?.addEventListener(
        'click',
        () => {
          if (clockState.timerRunning) {
            clockState.timerLeft = Math.max(0, clockState.timerEnd - Date.now());
            clockState.timerRunning = false;
          } else if (clockState.timerLeft > 0) {
            clockState.timerEnd = Date.now() + clockState.timerLeft;
            clockState.timerRunning = true;
          }
          renderClock();
        },
        { signal }
      );
      root.querySelector('[data-clock="tm-reset"]')?.addEventListener(
        'click',
        () => {
          clockState.timerLeft = 0;
          clockState.timerRunning = false;
          renderClock();
        },
        { signal }
      );
    });
  }

  function worldTime(tz) {
    try {
      return new Date().toLocaleTimeString([], { timeZone: tz, hour: 'numeric', minute: '2-digit' });
    } catch {
      return '—';
    }
  }

  function formatStop(ms, hideMs) {
    const total = Math.max(0, Math.floor(ms));
    const m = Math.floor(total / 60000);
    const s = Math.floor((total % 60000) / 1000);
    const cs = Math.floor((total % 1000) / 10);
    if (hideMs) return `${pad(m)}:${pad(s)}`;
    return `${pad(m)}:${pad(s)}.${pad(cs)}`;
  }

  /* ───────────── Chrome Browser ───────────── */
  const BROWSER_HOME = 'chrome://newtab';
  const BROWSER_BOOKMARKS_DEFAULT = [
    { title: 'Wikipedia', url: 'https://en.wikipedia.org/wiki/Main_Page' },
    { title: 'DuckDuckGo', url: 'https://lite.duckduckgo.com/lite/' },
    { title: 'Example', url: 'https://example.com' },
    { title: 'Archive', url: 'https://archive.org' },
    { title: 'MDN', url: 'https://developer.mozilla.org/en-US/' },
  ];

  let chromeFetchAbort = null;

  function loadBrowserBookmarks() {
    const list = loadJson('browser_bookmarks', null);
    if (Array.isArray(list) && list.length) return list;
    saveJson('browser_bookmarks', BROWSER_BOOKMARKS_DEFAULT);
    return BROWSER_BOOKMARKS_DEFAULT.slice();
  }

  function newBrowserTab(url = BROWSER_HOME) {
    return {
      id: uid('tab'),
      title: url === BROWSER_HOME ? 'New Tab' : 'Loading…',
      url,
      input: url === BROWSER_HOME ? '' : url,
      history: url === BROWSER_HOME ? [] : [url],
      histIndex: url === BROWSER_HOME ? -1 : 0,
      loading: url !== BROWSER_HOME,
      error: '',
    };
  }

  const chromeState = {
    tabs: [newBrowserTab()],
    active: 0,
    showBookmarks: true,
  };

  function activeChromeTab() {
    return chromeState.tabs[chromeState.active] || chromeState.tabs[0];
  }

  function normalizeBrowseUrl(raw) {
    const value = String(raw || '').trim();
    if (!value) return BROWSER_HOME;
    if (value === BROWSER_HOME || value === 'chrome://newtab') return BROWSER_HOME;
    if (/^https?:\/\//i.test(value)) return value;
    if (/^[\w.-]+\.[a-z]{2,}([/:?#].*)?$/i.test(value)) return `https://${value}`;
    return `https://lite.duckduckgo.com/lite/?q=${encodeURIComponent(value)}`;
  }

  function hostnameOf(url) {
    if (!url || url === BROWSER_HOME) return 'New Tab';
    try {
      return new URL(url).hostname.replace(/^www\./, '');
    } catch {
      return url;
    }
  }

  function faviconFor(url) {
    if (!url || url === BROWSER_HOME) return '';
    try {
      const host = new URL(url).hostname;
      return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=32`;
    } catch {
      return '';
    }
  }

  function navigateTab(tab, raw, { push = true } = {}) {
    const url = normalizeBrowseUrl(raw);
    tab.url = url;
    tab.input = url === BROWSER_HOME ? '' : url;
    tab.error = '';
    tab.loading = url !== BROWSER_HOME;
    tab.title = url === BROWSER_HOME ? 'New Tab' : hostnameOf(url);
    if (push) {
      if (tab.histIndex < tab.history.length - 1) {
        tab.history = tab.history.slice(0, tab.histIndex + 1);
      }
      if (tab.history[tab.history.length - 1] !== url) {
        tab.history.push(url);
      }
      tab.histIndex = tab.history.length - 1;
    }
  }

  function goBack(tab) {
    if (tab.histIndex <= 0) return;
    tab.histIndex -= 1;
    navigateTab(tab, tab.history[tab.histIndex], { push: false });
  }

  function goForward(tab) {
    if (tab.histIndex >= tab.history.length - 1) return;
    tab.histIndex += 1;
    navigateTab(tab, tab.history[tab.histIndex], { push: false });
  }

  function injectBaseHref(html, url) {
    const safe = String(url).replace(/"/g, '&quot;');
    const base = `<base href="${safe}"><meta charset="utf-8">`;
    if (/<head[^>]*>/i.test(html)) return html.replace(/<head[^>]*>/i, (m) => `${m}${base}`);
    if (/<html[^>]*>/i.test(html)) return html.replace(/<html[^>]*>/i, (m) => `${m}<head>${base}</head>`);
    return `<!DOCTYPE html><html><head>${base}</head><body>${html}</body></html>`;
  }

  function proxyCandidates(url) {
    return [
      `https://corsproxy.io/?${encodeURIComponent(url)}`,
      `https://api.allorigins.win/raw?url=${encodeURIComponent(url)}`,
      `https://corsproxy.org/?${encodeURIComponent(url)}`,
    ];
  }

  async function fetchPageHtml(url, signal) {
    let lastErr = null;
    for (const proxy of proxyCandidates(url)) {
      try {
        const res = await fetch(proxy, { signal, credentials: 'omit' });
        if (!res.ok) {
          lastErr = new Error(`HTTP ${res.status}`);
          continue;
        }
        const html = await res.text();
        if (html && html.length > 40) return html;
        lastErr = new Error('Empty response');
      } catch (err) {
        if (err?.name === 'AbortError') throw err;
        lastErr = err;
      }
    }
    throw lastErr || new Error('Fetch failed');
  }

  function wireFrameLinks(frame) {
    try {
      const doc = frame.contentDocument;
      if (!doc) return;
      doc.addEventListener(
        'click',
        (e) => {
          const a = e.target?.closest?.('a[href]');
          if (!a) return;
          const href = a.href || a.getAttribute('href') || '';
          if (!href || href.startsWith('#') || href.startsWith('javascript:')) return;
          if (/^https?:/i.test(href)) {
            e.preventDefault();
            e.stopPropagation();
            navigateTab(activeChromeTab(), href);
            renderBrowser();
          }
        },
        true
      );
    } catch {
      /* ignore */
    }
  }

  async function fillChromeFrame(tab) {
    if (!root || activeId !== 'browser' || !tab || tab.url === BROWSER_HOME) return;
    const frame = root.querySelector('[data-chrome="frame"]');
    if (!frame) return;

    if (chromeFetchAbort) chromeFetchAbort.abort();
    chromeFetchAbort = new AbortController();
    const { signal } = chromeFetchAbort;
    const url = tab.url;

    const setLoadingUi = (on) => {
      const el = root.querySelector('[data-chrome="loading"]');
      if (!on && el) el.remove();
      else if (on && !el) {
        const bar = document.createElement('div');
        bar.className = 'chrome-loading';
        bar.setAttribute('data-chrome', 'loading');
        bar.innerHTML = '<span></span>';
        root.querySelector('.chrome-content')?.appendChild(bar);
      }
    };

    setLoadingUi(true);
    tab.loading = true;
    tab.error = '';

    try {
      const html = await fetchPageHtml(url, signal);
      if (signal.aborted || activeChromeTab().url !== url) return;
      frame.removeAttribute('src');
      frame.srcdoc = injectBaseHref(html, url);
      const onLoad = () => {
        frame.removeEventListener('load', onLoad);
        if (activeChromeTab().url !== url) return;
        tab.loading = false;
        setLoadingUi(false);
        try {
          const title = frame.contentDocument?.title;
          if (title) tab.title = title.slice(0, 48);
          else tab.title = hostnameOf(url);
        } catch {
          tab.title = hostnameOf(url);
        }
        const titleEl = root.querySelector('.chrome-tab.active .chrome-tab-title');
        if (titleEl) titleEl.textContent = tab.title;
        wireFrameLinks(frame);
      };
      frame.addEventListener('load', onLoad);
    } catch (err) {
      if (signal.aborted) return;
      // Last resort: direct iframe (works for some sites in browser preview).
      try {
        frame.removeAttribute('srcdoc');
        frame.src = url;
        const timer = setTimeout(() => {
          if (activeChromeTab().url !== url) return;
          tab.loading = false;
          setLoadingUi(false);
          // If still blank after direct load, show error.
          try {
            const doc = frame.contentDocument;
            const blank = !doc || !doc.body || doc.body.innerHTML.trim().length < 2;
            if (blank) {
              tab.error = 'blocked';
              renderBrowser();
            }
          } catch {
            // Cross-origin usually means it loaded something.
            tab.title = hostnameOf(url);
          }
        }, 3500);
        frame.addEventListener(
          'load',
          () => {
            clearTimeout(timer);
            if (activeChromeTab().url !== url) return;
            tab.loading = false;
            setLoadingUi(false);
            tab.title = hostnameOf(url);
            const titleEl = root.querySelector('.chrome-tab.active .chrome-tab-title');
            if (titleEl) titleEl.textContent = tab.title;
          },
          { once: true }
        );
      } catch {
        tab.loading = false;
        tab.error = 'blocked';
        renderBrowser();
      }
    }
  }

  function renderBrowser() {
    if (!chromeState.tabs.length) {
      chromeState.tabs = [newBrowserTab()];
      chromeState.active = 0;
    }
    if (chromeState.active >= chromeState.tabs.length) chromeState.active = chromeState.tabs.length - 1;

    const tab = activeChromeTab();
    const bookmarks = loadBrowserBookmarks();
    const canBack = tab.histIndex > 0;
    const canForward = tab.histIndex < tab.history.length - 1 && tab.histIndex >= 0;
    const isNewTab = tab.url === BROWSER_HOME;

    paint(`
      <div class="chrome-app">
        <div class="chrome-tabs" role="tablist">
          ${chromeState.tabs
            .map((t, i) => {
              const fav = faviconFor(t.url);
              return `
              <button type="button" class="chrome-tab ${i === chromeState.active ? 'active' : ''}" data-chrome-tab="${i}" role="tab">
                ${fav ? `<img class="chrome-fav" src="${escapeAttr(fav)}" alt="" />` : `<span class="chrome-fav-fallback">◎</span>`}
                <span class="chrome-tab-title">${escapeHtml(t.title || hostnameOf(t.url))}</span>
                <span class="chrome-tab-close" data-chrome-close="${i}" title="Close">✕</span>
              </button>`;
            })
            .join('')}
          <button type="button" class="chrome-tab-new" data-chrome="new-tab" title="New tab">＋</button>
        </div>

        <div class="chrome-toolbar">
          <div class="chrome-nav">
            <button type="button" data-chrome="back" ${canBack ? '' : 'disabled'} title="Back">←</button>
            <button type="button" data-chrome="forward" ${canForward ? '' : 'disabled'} title="Forward">→</button>
            <button type="button" data-chrome="reload" title="Reload">↻</button>
            <button type="button" data-chrome="home" title="Home">⌂</button>
          </div>
          <form class="chrome-omnibox" data-chrome="omni-form">
            <span class="chrome-lock">${isNewTab ? '☆' : '🔒'}</span>
            <input
              type="text"
              data-chrome="omni"
              spellcheck="false"
              autocomplete="off"
              placeholder="Search or type a URL"
              value="${escapeAttr(tab.input)}"
            />
          </form>
          <button type="button" class="chrome-menu-btn" data-chrome="star" title="Bookmark">☆</button>
        </div>

        <div class="chrome-bookmarks">
          ${bookmarks
            .map(
              (b, i) => `
            <button type="button" class="chrome-bookmark" data-chrome-bookmark="${i}" title="${escapeAttr(b.url)}">
              <img src="${escapeAttr(faviconFor(b.url))}" alt="" />
              <span>${escapeHtml(b.title)}</span>
            </button>`
            )
            .join('')}
        </div>

        <div class="chrome-content">
          ${
            isNewTab
              ? `<div class="chrome-ntp">
                  <div class="chrome-logo" aria-hidden="true">
                    <span class="c1">G</span><span class="c2">o</span><span class="c3">o</span><span class="c4">g</span><span class="c5">l</span><span class="c6">e</span>
                  </div>
                  <form class="chrome-ntp-search" data-chrome="ntp-form">
                    <input type="search" data-chrome="ntp-q" placeholder="Search or type a URL" autocomplete="off" />
                  </form>
                  <div class="chrome-shortcuts">
                    ${bookmarks
                      .slice(0, 8)
                      .map(
                        (b, i) => `
                      <button type="button" class="chrome-shortcut" data-chrome-bookmark="${i}">
                        <span class="chrome-shortcut-icon"><img src="${escapeAttr(faviconFor(b.url))}" alt="" /></span>
                        <span>${escapeHtml(b.title)}</span>
                      </button>`
                      )
                      .join('')}
                  </div>
                  <p class="chrome-ntp-hint">Try Wikipedia, DuckDuckGo, or example.com — pages load through a web proxy so they work inside the tablet.</p>
                </div>`
              : tab.error
                ? `<div class="chrome-error">
                    <h2>Couldn’t load this page</h2>
                    <p>The site blocked embedding or the proxy couldn’t reach it.</p>
                    <p class="chrome-error-url">${escapeHtml(tab.url)}</p>
                    <div class="chrome-error-actions">
                      <button type="button" class="capp-primary" data-chrome="retry">Try again</button>
                      <button type="button" data-chrome="duck">Search DuckDuckGo</button>
                      <button type="button" data-chrome="home">New tab</button>
                    </div>
                  </div>`
                : `<iframe
                    class="chrome-frame"
                    data-chrome="frame"
                    title="Chrome"
                    referrerpolicy="no-referrer"
                  ></iframe>
                  <div class="chrome-loading" data-chrome="loading"><span></span></div>`
          }
        </div>
      </div>
    `);

    bind((signal) => {
      const omni = root.querySelector('[data-chrome="omni"]');

      root.querySelectorAll('[data-chrome-tab]').forEach((btn) => {
        btn.addEventListener(
          'click',
          (e) => {
            if (e.target.closest('[data-chrome-close]')) return;
            chromeState.active = Number(btn.dataset.chromeTab);
            renderBrowser();
          },
          { signal }
        );
      });

      root.querySelectorAll('[data-chrome-close]').forEach((btn) => {
        btn.addEventListener(
          'click',
          (e) => {
            e.stopPropagation();
            const idx = Number(btn.dataset.chromeClose);
            chromeState.tabs.splice(idx, 1);
            if (!chromeState.tabs.length) chromeState.tabs.push(newBrowserTab());
            if (chromeState.active >= chromeState.tabs.length) chromeState.active = chromeState.tabs.length - 1;
            else if (chromeState.active > idx) chromeState.active -= 1;
            renderBrowser();
          },
          { signal }
        );
      });

      root.querySelector('[data-chrome="new-tab"]')?.addEventListener(
        'click',
        () => {
          chromeState.tabs.push(newBrowserTab());
          chromeState.active = chromeState.tabs.length - 1;
          renderBrowser();
        },
        { signal }
      );

      root.querySelector('[data-chrome="back"]')?.addEventListener(
        'click',
        () => {
          goBack(activeChromeTab());
          renderBrowser();
        },
        { signal }
      );
      root.querySelector('[data-chrome="forward"]')?.addEventListener(
        'click',
        () => {
          goForward(activeChromeTab());
          renderBrowser();
        },
        { signal }
      );
      root.querySelector('[data-chrome="reload"]')?.addEventListener(
        'click',
        () => {
          const t = activeChromeTab();
          if (t.url === BROWSER_HOME) return;
          t.error = '';
          t.loading = true;
          renderBrowser();
        },
        { signal }
      );
      root.querySelectorAll('[data-chrome="home"]').forEach((btn) => {
        btn.addEventListener(
          'click',
          () => {
            navigateTab(activeChromeTab(), BROWSER_HOME);
            renderBrowser();
          },
          { signal }
        );
      });

      const submitOmni = (value) => {
        navigateTab(activeChromeTab(), value);
        renderBrowser();
      };

      root.querySelector('[data-chrome="omni-form"]')?.addEventListener(
        'submit',
        (e) => {
          e.preventDefault();
          submitOmni(omni?.value || '');
        },
        { signal }
      );

      root.querySelector('[data-chrome="ntp-form"]')?.addEventListener(
        'submit',
        (e) => {
          e.preventDefault();
          submitOmni(root.querySelector('[data-chrome="ntp-q"]')?.value || '');
        },
        { signal }
      );

      root.querySelectorAll('[data-chrome-bookmark]').forEach((btn) => {
        btn.addEventListener(
          'click',
          () => {
            const b = loadBrowserBookmarks()[Number(btn.dataset.chromeBookmark)];
            if (b) {
              navigateTab(activeChromeTab(), b.url);
              renderBrowser();
            }
          },
          { signal }
        );
      });

      root.querySelector('[data-chrome="star"]')?.addEventListener(
        'click',
        () => {
          const t = activeChromeTab();
          if (t.url === BROWSER_HOME) {
            notify('Chrome', 'Open a page before bookmarking.');
            return;
          }
          const list = loadBrowserBookmarks();
          if (list.some((b) => b.url === t.url)) {
            notify('Chrome', 'Already bookmarked.');
            return;
          }
          list.push({ title: t.title || hostnameOf(t.url), url: t.url });
          saveJson('browser_bookmarks', list.slice(0, 30));
          notify('Chrome', 'Bookmark added');
          renderBrowser();
        },
        { signal }
      );

      root.querySelector('[data-chrome="retry"]')?.addEventListener(
        'click',
        () => {
          const t = activeChromeTab();
          t.error = '';
          t.loading = true;
          renderBrowser();
        },
        { signal }
      );

      root.querySelector('[data-chrome="duck"]')?.addEventListener(
        'click',
        () => {
          const t = activeChromeTab();
          navigateTab(t, `https://lite.duckduckgo.com/lite/?q=${encodeURIComponent(t.url)}`);
          renderBrowser();
        },
        { signal }
      );

      signal.addEventListener('abort', () => {
        if (chromeFetchAbort) chromeFetchAbort.abort();
      });

      if (!isNewTab && !tab.error) {
        fillChromeFrame(tab);
      }

      if (isNewTab) {
        root.querySelector('[data-chrome="ntp-q"]')?.focus();
      }
    });
  }

  /* ───────────── Calendar ───────────── */
  const calState = { cursor: new Date() };

  function renderCalendar() {
    const events = seedCalendar();
    const y = calState.cursor.getFullYear();
    const m = calState.cursor.getMonth();
    const first = new Date(y, m, 1);
    const startPad = first.getDay();
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    const today = new Date();
    const cells = [];
    for (let i = 0; i < startPad; i++) cells.push('<div class="cal-day empty"></div>');
    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${y}-${pad(m + 1)}-${pad(d)}`;
      const has = events.some((e) => e.date === dateStr);
      const isToday = today.getFullYear() === y && today.getMonth() === m && today.getDate() === d;
      cells.push(
        `<button type="button" class="cal-day ${isToday ? 'today' : ''} ${has ? 'has' : ''}" data-cal-day="${dateStr}">${d}</button>`
      );
    }
    const monthEvents = events.filter((e) => e.date.startsWith(`${y}-${pad(m + 1)}`));
    paint(`
      <div class="capp calendar-app">
        <header class="capp-top">
          <button type="button" data-cal="prev">‹</button>
          <h1>${escapeHtml(calState.cursor.toLocaleString([], { month: 'long', year: 'numeric' }))}</h1>
          <button type="button" data-cal="next">›</button>
        </header>
        <div class="cal-weekdays">${['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d) => `<span>${d}</span>`).join('')}</div>
        <div class="cal-grid">${cells.join('')}</div>
        <section class="capp-section">
          <div class="capp-section-head">
            <h3>Events</h3>
            <button type="button" class="capp-primary" data-cal="add">Add</button>
          </div>
          ${
            monthEvents.length
              ? monthEvents
                  .map(
                    (e) => `
              <div class="capp-row static">
                <strong>${escapeHtml(e.title)}</strong>
                <span>${escapeHtml(e.date)} · ${escapeHtml(e.time || '')}</span>
              </div>`
                  )
                  .join('')
              : `<div class="capp-empty">No events this month</div>`
          }
        </section>
      </div>
    `);
    bind((signal) => {
      root.querySelector('[data-cal="prev"]')?.addEventListener(
        'click',
        () => {
          calState.cursor = new Date(y, m - 1, 1);
          renderCalendar();
        },
        { signal }
      );
      root.querySelector('[data-cal="next"]')?.addEventListener(
        'click',
        () => {
          calState.cursor = new Date(y, m + 1, 1);
          renderCalendar();
        },
        { signal }
      );
      root.querySelector('[data-cal="add"]')?.addEventListener(
        'click',
        () => {
          const title = prompt('Event title');
          if (!title) return;
          const date = prompt('Date (YYYY-MM-DD)', `${y}-${pad(m + 1)}-${pad(today.getDate())}`);
          if (!date) return;
          const time = prompt('Time (HH:MM)', '12:00') || '';
          const all = seedCalendar();
          all.push({ id: uid('ev'), title, date, time });
          saveJson('calendar', all);
          renderCalendar();
        },
        { signal }
      );
    });
  }

  /* ───────────── Flashlight ───────────── */
  let torchOn = false;

  function renderFlashlight() {
    paint(`
      <div class="capp flashlight-app ${torchOn ? 'on' : ''}">
        <button type="button" class="torch-btn" data-torch="toggle" aria-label="Toggle flashlight">
          <span>${torchOn ? 'ON' : 'OFF'}</span>
        </button>
        <p>${torchOn ? 'Flashlight is on' : 'Tap to toggle flashlight'}</p>
      </div>
    `);
    bind((signal) => {
      root.querySelector('[data-torch="toggle"]')?.addEventListener(
        'click',
        () => {
          torchOn = !torchOn;
          renderFlashlight();
        },
        { signal }
      );
    });
  }

  /* ───────────── Suite API ───────────── */
  const RENDERERS = {
    notes: renderNotes,
    calculator: renderCalculator,
    clock: renderClock,
    browser: renderBrowser,
    calendar: renderCalendar,
    flashlight: renderFlashlight,
  };

  // The apps backed by the server (phone, messages, bank, social...) are in vanta-apps.js. They get the
  // same helpers the built-in apps use, and register their renderers and live-event handlers here.
  const eventHandlers = {};
  const api = {
    get root() { return root; },
    isActive: (id) => activeId === id,
    rerender: () => { if (activeId && RENDERERS[activeId]) RENDERERS[activeId](); },
    paint, bind, escapeHtml, escapeAttr, loadJson, saveJson, notify, uid, pad, formatTime, formatMoney, verifiedBadge,
    openApp: (id) => (onOpenApp ? onOpenApp(id) : null),
    rpc: (name, args) => (nuiFetch ? nuiFetch('rpc', { name, args: args || {} }) : Promise.resolve(null)),
    nui: (event, data) => (nuiFetch ? nuiFetch(event, data || {}) : Promise.resolve(null)),
    on: (action, fn) => { (eventHandlers[action] = eventHandlers[action] || []).push(fn); },
    prefix,
  };
  if (typeof window.VantaApps === 'function') window.VantaApps(api, RENDERERS);

  function onEvent(action, data) {
    (eventHandlers[action] || []).forEach((fn) => fn(data));
  }

  function has(id) {
    return Boolean(RENDERERS[id]);
  }

  function render(id, stage) {
    if (!RENDERERS[id] || !stage) return;
    unmount();
    activeId = id;
    root = document.createElement('div');
    root.className = 'common-apps-root';
    stage.innerHTML = '';
    stage.appendChild(root);
    RENDERERS[id]();
  }

  function listMeta(kind) {
    return META.filter((app) => !(app.phoneOnly && kind === 'tablet')).map((app) => ({
      id: app.id,
      label: app.label,
      tint: app.tint,
      color: app.color,
      glyph: app.id,
      edge: app.edge,
    }));
  }

  return {
    ids: Object.keys(RENDERERS),
    has,
    render,
    unmount,
    listMeta,
    META,
    onEvent,
  };
};
