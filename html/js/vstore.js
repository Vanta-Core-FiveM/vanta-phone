/**
 * Per-character storage for the devices.
 *
 * The apps keep their data with localStorage. In game, localStorage is swapped for a copy of this
 * character's saved data from the server (phone_kv): reads come from memory, and changes are sent back
 * in batches. So notes, contacts, settings and the rest follow the character, not the player's PC, and a
 * new character starts with a fresh phone. In the browser preview the real localStorage is used.
 *
 * Also keeps the in-game clock and weather (sent by the client every second while a device is open).
 */
(function () {
  const inGame = Boolean(window.invokeNative);

  // ── in-game clock ──
  const world = { hour: null, minute: null, gameTime: false, weather: null, zone: null, street: null };
  window.VantaWorld = {
    get: () => world,
    now() {
      if (!world.gameTime || world.hour == null) return null;
      const d = new Date();
      d.setHours(world.hour, world.minute, 0, 0);
      return d;
    },
  };

  window.addEventListener('message', (event) => {
    const { action, data } = event.data || {};
    if (action === 'world' && data) Object.assign(world, data);
  });

  if (!inGame) {
    window.VStore = { ready: Promise.resolve(), inGame: false };
    return;
  }

  const resource = window.GetParentResourceName();
  const post = (event, data) =>
    fetch(`https://${resource}/${event}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=UTF-8' },
      body: JSON.stringify(data || {}),
    })
      .then((r) => r.text())
      .then((t) => (t ? JSON.parse(t) : null))
      .catch(() => null);
  const rpc = (name, args) => post('rpc', { name, args });

  const mem = new Map();
  const pendingSet = new Map();
  const pendingRemove = new Set();
  let timer = null;

  function flush() {
    timer = null;
    if (!pendingSet.size && !pendingRemove.size) return Promise.resolve();
    const set = Object.fromEntries(pendingSet);
    const remove = [...pendingRemove];
    pendingSet.clear();
    pendingRemove.clear();
    return rpc('kvSave', { set, remove });
  }
  const schedule = () => {
    if (!timer) timer = setTimeout(flush, 800);
  };

  const store = {
    getItem: (k) => (mem.has(String(k)) ? mem.get(String(k)) : null),
    setItem(k, v) {
      k = String(k);
      v = String(v);
      if (mem.get(k) === v) return;
      mem.set(k, v);
      pendingSet.set(k, v);
      pendingRemove.delete(k);
      schedule();
    },
    removeItem(k) {
      k = String(k);
      if (!mem.has(k)) return;
      mem.delete(k);
      pendingSet.delete(k);
      pendingRemove.add(k);
      schedule();
    },
    clear() {
      [...mem.keys()].forEach((k) => store.removeItem(k));
    },
    key: (i) => [...mem.keys()][i] ?? null,
    get length() {
      return mem.size;
    },
  };
  Object.defineProperty(window, 'localStorage', { value: store, configurable: true });

  window.addEventListener('message', (event) => {
    if ((event.data || {}).action === 'reload') flush().then(() => location.reload());
  });

  // Boot: once a character is loaded, fetch their data, then the shells start (app.js waits on `ready`).
  // Before that the page waits; the client reloads it when a character loads.
  const ready = post('uiReady').then(async (res) => {
    if (!res || !res.loggedIn) return new Promise(() => {});
    const data = await rpc('kvLoad');
    Object.entries(data || {}).forEach(([k, v]) => mem.set(k, v));
  });

  window.VStore = { ready, inGame: true, rpc, flush };
})();
