/**
 * Browser preview only: a stand-in for the server, so every app can be tried without the game.
 * In game this file does nothing (the real server answers through the client).
 */
(function () {
  if (window.invokeNative) return;

  const MY_NUMBER = '5551234567';
  const now = Date.now();
  let nextId = 100;
  const db = {
    texts: [
      { id: 1, from: '5559876543', to: MY_NUMBER, text: 'You coming to the meet tonight?', read: false, at: now - 3600000 },
      { id: 2, from: MY_NUMBER, to: '5559876543', text: 'Yeah, 9 at the pier', read: true, at: now - 3500000 },
    ],
    calls: [{ number: '5559876543', direction: 'in', status: 'missed', duration: 0, at: now - 7200000 }],
    bank: { name: 'Jordan Vale', bank: 24850, cash: 420, account: 'US01VANTA4821', history: [
      { label: 'Paycheck', amount: 450, balance: 24850, at: now - 86400000 },
      { label: 'Carwash', amount: -20, balance: 24400, at: now - 3600000 * 5 },
    ] },
    job: { name: 'taxi', label: 'Taxi', grade: 'Driver', payment: 50, onduty: true },
    open: [{ name: 'tow', label: 'Towing', pay: 50 }, { name: 'trucker', label: 'Trucker', pay: 50 }],
    posts: {
      bleeter: [{ id: 11, author: '@SamCruz', body: 'Traffic on the Del Perro is a nightmare again.', likes: 3, liked: false, at: now - 720000, comments: [] }],
      lifeinvader: [{ id: 12, author: 'Alex Rivera', body: 'Selling a clean Sultan RS. Text 555-987-6543.', likes: 0, at: now - 3600000, comments: [] }],
      weazel: [{ id: 13, author: 'Weazel News', body: 'High-speed chase ends near the pier.', likes: 0, at: now - 1800000, comments: [] }],
      instapic: [{
        id: 14, author: 'sam.cruz', avatar: null, verified: true, likes: 12, liked: false, at: now - 7200000,
        image: 'https://images.unsplash.com/photo-1492144534655-ae79c964c9d7?q=80&w=1200&auto=format&fit=crop',
        body: 'New whip 🔥', comments: [{ user: 'alex.rivera', text: 'Clean' }],
      }],
    },
    profile: { username: 'jordan.vale', avatar: null, verified: false, canVerify: true },
  };

  window.VantaPreviewRpc = function (name, args, apps) {
    const later = (ms, fn) => setTimeout(fn, ms);
    switch (name) {
      case 'me': return { number: MY_NUMBER, name: 'Jordan Vale', hasPhone: true, hasTablet: true };
      case 'messagesLoad': return { number: MY_NUMBER, texts: db.texts.slice() };
      case 'messagesRead': return true;
      case 'messagesSend': {
        const m = { id: nextId++, from: MY_NUMBER, to: args.number, text: args.text, read: false, at: Date.now() };
        db.texts.push(m);
        later(1200, () => apps?.onEvent('text', {
          message: { id: nextId++, from: args.number, to: MY_NUMBER, text: `Got it: "${args.text}"`, read: false, at: Date.now() },
          name: 'Preview contact',
        }));
        return m;
      }
      case 'contactShare':
        // pretend someone next to us shares theirs back
        later(800, () => apps?.onEvent('contactOffer', { name: 'Riley Stone', number: '5554443322' }));
        return { count: 1 };
      case 'callsLoad': return db.calls.slice();
      case 'callStart': {
        const id = nextId++;
        later(1500, () => apps?.onEvent('callStarted', { id }));
        return { id, number: args.number };
      }
      case 'callAnswer': later(200, () => apps?.onEvent('callStarted', { id: args.id })); return true;
      case 'callHangup':
        db.calls.unshift({ number: '5559876543', direction: 'out', status: 'answered', duration: 12, at: Date.now() });
        later(100, () => apps?.onEvent('callEnded', { id: args.id, status: 'answered' }));
        return true;
      // as vanta-banking would answer (add ?simplebank to the address to see the phone's own bank instead)
      case 'bankFull': {
        if (location.search.includes('simplebank')) return { full: false };
        return { full: true, accent: '#8b5cf6', name: db.bank.name, cash: db.bank.cash, score: 640, scoreMin: 300, scoreMax: 850, unpaid: db.billPaid ? 0 : 1,
          loan: { owed: 6120, installment: 1530, missed: 0, status: 'active' },
          accounts: [
            { ref: 'checking', number: db.bank.account, type: 'checking', label: 'Checking', balance: db.bank.bank, role: 'manage' },
            { ref: 4, number: 'VB204118', type: 'savings', label: 'Rainy day', balance: 12000, role: 'manage' },
            { ref: 7, number: 'VB771203', type: 'job', label: 'Downtown Cab Co', balance: 84210, role: 'withdraw' },
          ] };
      }
      case 'bankAction': {
        const a = args.args || {};
        if (args.action === 'Statements') return { statements: db.bank.history.map((t) => ({ reason: t.label, amount: t.amount, at: t.at })) };
        if (args.action === 'Invoices') return { invoices: [
          { id: 1, kind: 'invoice', sender_name: 'Pillbox Medical', amount: 750, reason: 'Treatment', status: db.billPaid ? 'paid' : 'unpaid', late: false },
          { id: 2, kind: 'fine', sender_name: 'Police', amount: 300, reason: 'Speeding', status: 'paid', late: true },
        ] };
        if (args.action === 'Cards') return { cards: [{ id: 1, last4: '4821', account: 'Checking', frozen: !!db.cardFrozen }] };
        if (args.action === 'Loans') return { score: 642, min: 300, max: 850, offer: { max: 25000, rate: 18, installments: 10, every: 60 },
          loan: { principal: 5000, rate: 18, owed: 3540, installment: 590, missed: 1, status: 'active', due: Date.now() + 2400000 } };
        if (args.action === 'PayInvoice') { db.billPaid = true; return { ok: true }; }
        if (args.action === 'FreezeCard') { db.cardFrozen = a.frozen; return { ok: true }; }
        if (args.action === 'Transfer') {
          if (a.amount > db.bank.bank) return { error: 'funds' };
          db.bank.bank -= a.amount;
          db.bank.history.unshift({ label: a.reason || 'Transfer', amount: -a.amount, balance: db.bank.bank, at: Date.now() });
          return { ok: true };
        }
        return { ok: true };
      }
      case 'bankLoad': return JSON.parse(JSON.stringify(db.bank));
      case 'bankTransfer': {
        if (args.amount > db.bank.bank) return { error: 'funds' };
        db.bank.bank -= args.amount;
        db.bank.history.unshift({ label: `Transfer to ${args.number}`, amount: -args.amount, balance: db.bank.bank, at: Date.now() });
        return { ok: true, bank: db.bank.bank };
      }
      case 'garageLoad': return { available: true, vehicles: [
        { model: 'sultan', name: 'Sultan RS', brand: 'Karin', plate: 'GROVE1', state: 'out', fuel: 64, engine: 98, body: 91, spawned: true },
        { model: 'zentorno', name: 'Zentorno', brand: 'Pegassi', plate: 'FASTLS', state: 'garage', garage: 'Legion Square', fuel: 100, engine: 100, body: 100 },
        { model: 'bati', name: 'Bati 801', brand: 'Pegassi', plate: 'ZOOM', state: 'impound', fuel: 12, engine: 40, body: 55 },
      ] };
      case 'garageLocate': return { x: 215.1, y: -810.2 };
      case 'garageCallMechanic': return { ok: true };
      case 'jobsLoad': return { current: { ...db.job }, open: db.open.slice() };
      case 'jobsDuty': db.job.onduty = !db.job.onduty; return { ...db.job };
      case 'jobsTake': {
        const j = db.open.find((x) => x.name === args.name);
        if (!j) return null;
        db.job = { name: j.name, label: j.label, grade: 'Driver', payment: j.pay, onduty: true };
        return { current: { ...db.job }, open: db.open.filter((x) => x.name !== j.name) };
      }
      case 'socialFeed': return (db.posts[args.app] || []).map((p) => ({ ...p, comments: p.comments.slice() }));
      case 'socialPost': {
        if (args.app === 'weazel') return { error: 'reporters' };
        const author = args.app === 'bleeter' ? '@JordanVale' : args.app === 'instapic' ? db.profile.username : 'Jordan Vale';
        const post = { id: nextId++, author, body: args.text || '', image: args.image || null, likes: 0, at: Date.now(), avatar: db.profile.avatar, comments: [], mine: true, canDelete: true };
        db.posts[args.app].unshift(post);
        return { ok: true, post };
      }
      case 'socialLike': {
        const p = Object.values(db.posts).flat().find((x) => x.id === args.id);
        if (!p) return null;
        p.liked = !p.liked;
        p.likes += p.liked ? 1 : -1;
        return { liked: p.liked, likes: p.likes };
      }
      case 'socialComment': return { ok: true, comment: { user: db.profile.username, text: args.text } };
      case 'socialDelete':
        Object.keys(db.posts).forEach((k) => { db.posts[k] = db.posts[k].filter((p) => p.id !== args.id); });
        return true;
      case 'instapicProfile': return { ...db.profile };
      case 'instapicAvatar': db.profile.avatar = args.url || null; return { avatar: db.profile.avatar };
      case 'cameraStatus': return { ready: true };
      case 'cameraShoot': return { url: `https://images.unsplash.com/photo-1506905925346-21bda4d32df4?q=80&w=1200&auto=format&fit=crop&sig=${nextId++}` };
      default: return null;
    }
  };
})();
