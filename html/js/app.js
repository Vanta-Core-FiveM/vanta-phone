window.createDeviceShell = function createDeviceShell(options = {}) {
  const root = options.root;
  if (!root) throw new Error('createDeviceShell requires options.root');

  const kind = options.kind || 'tablet';
  const prefix = options.storagePrefix || (kind === 'phone' ? 'phone_' : 'tablet_');
  const deviceLabel = kind === 'phone' ? 'phone' : 'tablet';
  const DeviceLabel = kind === 'phone' ? 'Phone' : 'Tablet';
  const listenNui = options.listenNui === true;
  const nuiDevice = options.nuiDevice || kind; // 'tablet' | 'phone'
  const notifyReady = options.notifyReady === true;
  const isBrowserPreview = !window.invokeNative;
  const music = options.music || null;
  const maps = options.maps || null;
  const store = options.store || null;
  const commonApps = options.commonApps || null;
  // System apps plus the built-in apps (phone, messages, bank...) for this kind of device
  const commonMeta = commonApps?.listMeta ? commonApps.listMeta(kind) : [];
  const BUILTIN_IDS = new Set(['settings', 'store', 'maps', ...commonMeta.map((a) => a.id)]);
  const appCols = kind === 'phone' ? 4 : 9;
  const appRows = kind === 'phone' ? 6 : 4;
  const pageSize = appCols * appRows;

  const DEFAULT_WALLPAPER =
    'https://images.unsplash.com/photo-1519681393784-d120267933ba?q=80&w=2070&auto=format&fit=crop';

  const WALLPAPERS = [
    DEFAULT_WALLPAPER,
    'https://images.unsplash.com/photo-1462331940025-496dfbfc7564?q=80&w=2070&auto=format&fit=crop',
    'https://images.unsplash.com/photo-1514565131-fce0801e5785?q=80&w=2070&auto=format&fit=crop',
    'https://images.unsplash.com/photo-1550745165-9bc0b252726f?q=80&w=2070&auto=format&fit=crop',
    'https://images.unsplash.com/photo-1505142468610-359e7d316be0?q=80&w=2070&auto=format&fit=crop',
    'https://images.unsplash.com/photo-1470071459604-3b5ec3a7fe05?q=80&w=2070&auto=format&fit=crop',
    'https://images.unsplash.com/photo-1419242902214-272b3f66ee7a?q=80&w=2070&auto=format&fit=crop',
    'https://images.unsplash.com/photo-1506905925346-21bda4d32df4?q=80&w=2070&auto=format&fit=crop',
    'https://4kwallpapers.com/images/walls/thumbs_2t/25406.jpg',
    'https://4kwallpapers.com/images/walls/thumbs_2t/26233.jpg',
    'https://4kwallpapers.com/images/walls/thumbs_2t/24052.jpg',
  ];

  function sk(name) {
    return prefix + name;
  }

  function readFlag(name, defaultOn) {
    const raw = localStorage.getItem(sk(name));
    if (raw === null) return Boolean(defaultOn);
    return raw === 'true';
  }

  const state = {
    open: false,
    currentApp: null,
    history: [],
    wallpaper: localStorage.getItem(sk('wallpaper')) || DEFAULT_WALLPAPER,
    theme: localStorage.getItem(sk('theme')) || 'dark',
    tabletId: options.serial || (kind === 'phone' ? 'PH-0000-0000' : 'GT-0000-0000'),
    locked: false,
    setupRequired: false,
    homePage: 0,
    settingsCategory: kind === 'phone' ? null : 'display',
    securityStep: 'intro', // intro | setup | lock | enter
    pin: '',
    confirmPin: '',
    pinMode: 'enter',
    securityError: '',
    lockShake: false,
    navHidden: false,
    openTabs: [],
    notifications: [],
    homeEditing: false,
    clock12h: readFlag('clock12h', true),
    showBattery: readFlag('show_battery', false),
    clickSounds: readFlag('click_sounds', false),
    autoHideNav: localStorage.getItem(sk('auto_hide_nav')) !== 'false',
    notifyPreview: localStorage.getItem(sk('notify_preview')) !== 'false',
    reduceMotion: readFlag('reduce_motion', false),
  };

  const apps = new Map();
  const appPreviews = new Map();

  const els = {
    frame: root,
    screen: root.querySelector('[data-el="screen"]'),
    stage: root.querySelector('[data-el="stage"]'),
    statusBar: root.querySelector('[data-el="status-bar"]'),
    statusTime: root.querySelector('[data-el="status-time"]'),
    statusBattery: root.querySelector('[data-el="status-battery"]'),
    statusNotif: root.querySelector('[data-el="status-notif"]'),
    security: root.querySelector('[data-el="security"]'),
    edgeHandle: root.querySelector('[data-el="edge-handle"]'),
    edgePanel: root.querySelector('[data-el="edge-panel"]'),
    notifDrawer: root.querySelector('[data-el="notif-drawer"]'),
    notifList: root.querySelector('[data-el="notif-list"]'),
    notifClear: root.querySelector('[data-el="notif-clear"]'),
    notifClose: root.querySelector('[data-el="notif-close"]'),
    notifBackdrop: root.querySelector('[data-el="notif-backdrop"]'),
    notifGesture: root.querySelector('[data-el="notif-gesture"]'),
    notifToast: root.querySelector('[data-el="notif-toast"]'),
    navBar: root.querySelector('[data-el="nav-bar"]'),
    navGesture: root.querySelector('[data-el="nav-gesture"]'),
    navHome: root.querySelector('[data-el="nav-home"]'),
    navBack: root.querySelector('[data-el="nav-back"]'),
    navRecents: root.querySelector('[data-el="nav-recents"]'),
  };

  function clearAppPreview(id) {
    if (id) appPreviews.delete(id);
  }

  async function captureCurrentAppPreview() {
    const id = state.currentApp;
    if (!id || id === '__recents__' || !els.stage?.firstElementChild) return;

    const screenStyle = getComputedStyle(els.screen);
    const rect = els.stage.getBoundingClientRect();
    const fallback = {
      type: 'dom',
      html: els.stage.innerHTML,
      w: Math.max(1, Math.round(rect.width)),
      h: Math.max(1, Math.round(rect.height)),
      wallpaper: screenStyle.backgroundImage,
      wallpaperColor: screenStyle.backgroundColor || '#111',
    };

    const h2c = typeof window.html2canvas === 'function' ? window.html2canvas : null;
    if (!h2c) {
      appPreviews.set(id, fallback);
      return;
    }

    try {
      const canvas = await h2c(els.stage, {
        backgroundColor: null,
        scale: 0.45,
        logging: false,
        useCORS: true,
        allowTaint: true,
        imageTimeout: 1500,
      });
      appPreviews.set(id, {
        type: 'image',
        src: canvas.toDataURL('image/jpeg', 0.72),
      });
    } catch {
      appPreviews.set(id, fallback);
    }
  }

  let navHideTimer = null;

  function setNavHidden(hidden) {
    state.navHidden = Boolean(hidden);
    els.screen.classList.toggle('nav-hidden', state.navHidden);
    clearTimeout(navHideTimer);
    navHideTimer = null;
  }

  function showNavTemporarily(ms = 4000) {
    setNavHidden(false);
    if (!state.currentApp || state.currentApp === '__recents__' || !state.autoHideNav) return;
    clearTimeout(navHideTimer);
    navHideTimer = setTimeout(() => {
      if (state.currentApp && state.currentApp !== '__recents__' && state.autoHideNav) setNavHidden(true);
    }, ms);
  }

  function nuiFetch(event, data = {}) {
    if (isBrowserPreview || typeof window.GetParentResourceName !== 'function') {
      console.log('[browser preview] NUI:', event, data);
      if (event === 'rpc' && typeof window.VantaPreviewRpc === 'function') {
        return Promise.resolve(window.VantaPreviewRpc(data?.name, data?.args || {}, commonApps));
      }
      return Promise.resolve(null);
    }
    return fetch(`https://${window.GetParentResourceName()}/${event}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=UTF-8' },
      body: JSON.stringify(data),
    })
      .then(async (res) => {
        const raw = await res.text();
        if (!raw) return null;
        try {
          return JSON.parse(raw);
        } catch {
          return raw;
        }
      })
      .catch(() => null);
  }

  function registerApp(app) {
    if (!app || !app.id) return;
    const iconUrl = isIconUrl(app.image) ? app.image : isIconUrl(app.icon) ? app.icon : null;
    const glyph =
      app.glyph ||
      (typeof app.icon === 'string' && APP_GLYPHS[app.icon] ? app.icon : null) ||
      (APP_GLYPHS[app.id] ? app.id : null);

    apps.set(app.id, {
      id: app.id,
      label: app.label || app.id,
      color: app.color || 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
      tint: app.tint || null,
      icon: app.icon || null,
      image: iconUrl,
      glyph,
      ui: app.ui || null,
      edge: Boolean(app.edge),
    });
    if (state.open) {
      renderEdge();
      if (!state.currentApp) renderHome();
    }
  }

  function unregisterApp(id) {
    apps.delete(id);
    if (state.currentApp === id) goHome();
    else if (state.open && !state.currentApp) renderHome();
    renderEdge();
  }

  function getApps() {
    return Array.from(apps.values());
  }

  function loadAppOrder() {
    try {
      const raw = localStorage.getItem(sk('app_order'));
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((id) => typeof id === 'string') : [];
    } catch {
      return [];
    }
  }

  function loadHomeLayout() {
    try {
      const raw = localStorage.getItem(sk('app_layout'));
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed.map(normalizeSlot);
      }
    } catch {
      /* fall through */
    }
    return loadAppOrder().map((id) => id || null);
  }

  let homeLayout = loadHomeLayout();
  let homeHidden = loadHomeHidden();
  let openFolderId = null;

  function loadHomeHidden() {
    try {
      const raw = localStorage.getItem(sk('app_home_hidden'));
      const parsed = raw ? JSON.parse(raw) : [];
      return new Set(Array.isArray(parsed) ? parsed.filter((id) => typeof id === 'string') : []);
    } catch {
      return new Set();
    }
  }

  function saveHomeHidden() {
    localStorage.setItem(sk('app_home_hidden'), JSON.stringify([...homeHidden]));
  }

  function normalizeSlot(slot) {
    if (slot == null) return null;
    if (typeof slot === 'string') return slot;
    if (typeof slot === 'object' && slot.type === 'folder') {
      return {
        type: 'folder',
        id: typeof slot.id === 'string' ? slot.id : `folder_${Date.now()}`,
        label: typeof slot.label === 'string' && slot.label.trim() ? slot.label : 'Group',
        apps: Array.isArray(slot.apps) ? slot.apps.filter((id) => typeof id === 'string') : [],
      };
    }
    // Widgets removed — drop any legacy widget slots from saved layouts.
    return null;
  }

  function saveHomeLayout(layout) {
    homeLayout = layout.map(normalizeSlot);
    localStorage.setItem(sk('app_layout'), JSON.stringify(homeLayout));
    localStorage.setItem(
      sk('app_order'),
      JSON.stringify(
        homeLayout.flatMap((slot) => {
          if (!slot) return [];
          if (typeof slot === 'string') return [slot];
          if (slot.type === 'folder') return slot.apps;
          return [];
        })
      )
    );
  }

  function collectPlacedAppIds(layout) {
    const placed = new Set();
    layout.forEach((slot) => {
      if (!slot) return;
      if (typeof slot === 'string') placed.add(slot);
      else if (slot.type === 'folder') slot.apps.forEach((id) => placed.add(id));
    });
    return placed;
  }

  function getOrderedApps() {
    const byId = new Map(Array.from(apps.values()).map((app) => [app.id, app]));
    const ordered = [];
    const seen = new Set();
    for (const slot of homeLayout) {
      const ids =
        typeof slot === 'string' ? [slot] : slot && slot.type === 'folder' ? slot.apps : [];
      for (const id of ids) {
        if (!id || seen.has(id)) continue;
        const app = byId.get(id);
        if (app) {
          ordered.push(app);
          seen.add(id);
        }
      }
    }
    for (const app of byId.values()) {
      if (!seen.has(app.id)) ordered.push(app);
    }
    return ordered;
  }

  function getHomeLayout() {
    const known = new Set(apps.keys());
    let strippedWidgetApps = [];
    let layout = homeLayout.map((slot) => {
      if (slot && typeof slot === 'object' && slot.type === 'widget' && typeof slot.appId === 'string') {
        strippedWidgetApps.push(slot.appId);
        return null;
      }
      const normalized = normalizeSlot(slot);
      if (!normalized) return null;
      if (typeof normalized === 'string') {
        return known.has(normalized) ? normalized : null;
      }
      if (normalized.type === 'folder') {
        normalized.apps = normalized.apps.filter((id) => known.has(id));
        return normalized.apps.length ? normalized : null;
      }
      return null;
    });

    if (strippedWidgetApps.length) {
      let unhid = false;
      strippedWidgetApps.forEach((id) => {
        if (homeHidden.has(id)) {
          homeHidden.delete(id);
          unhid = true;
        }
      });
      if (unhid) saveHomeHidden();
      saveHomeLayout(layout);
    }

    const placed = collectPlacedAppIds(layout);
    for (const id of known) {
      if (placed.has(id) || homeHidden.has(id)) continue;
      const empty = layout.findIndex((slot) => slot == null);
      if (empty >= 0) layout[empty] = id;
      else layout.push(id);
      placed.add(id);
    }

    const occupied = layout.filter(Boolean).length;
    let lastUsed = -1;
    for (let i = 0; i < layout.length; i++) {
      if (layout[i]) lastUsed = i;
    }
    const pagesNeeded = Math.max(
      1,
      Math.ceil(occupied / pageSize) || 1,
      Math.ceil((lastUsed + 1) / pageSize) || 1
    );
    const total = pagesNeeded * pageSize;
    while (layout.length < total) layout.push(null);
    if (layout.length > total) layout = layout.slice(0, total);

    homeLayout = layout;
    return layout;
  }

  function findSlotIndex(layout, predicate) {
    return layout.findIndex(predicate);
  }

  function moveAppToSlot(appId, fromSlot, toSlot) {
    if (!appId || fromSlot === toSlot || toSlot < 0) return false;
    const layout = getHomeLayout().slice();
    while (layout.length <= Math.max(fromSlot, toSlot)) layout.push(null);

    if (layout[fromSlot] !== appId) {
      const found = findSlotIndex(layout, (slot) => slot === appId);
      if (found < 0) return false;
      fromSlot = found;
    }

    const target = layout[toSlot];
    if (target && typeof target === 'object' && target.type === 'folder') {
      if (!target.apps.includes(appId)) target.apps.push(appId);
      layout[fromSlot] = null;
      saveHomeLayout(layout);
      return true;
    }

    layout[toSlot] = appId;
    layout[fromSlot] = target || null;
    saveHomeLayout(layout);
    return true;
  }

  function closeAppContextMenu() {
    els.screen?.querySelectorAll('.app-context-menu').forEach((el) => el.remove());
  }

  function showAppContextMenu(app, anchorEl, clientX, clientY) {
    closeAppContextMenu();
    if (!app || !els.screen) return;

    const canUninstall = !BUILTIN_IDS.has(app.id);
    const menu = document.createElement('div');
    menu.className = 'app-context-menu';
    menu.innerHTML = `
      <div class="app-context-head">
        <strong>${escapeHtml(app.label)}</strong>
        <button type="button" class="app-context-info" data-ctx="info" title="App info" aria-label="App info">ℹ</button>
      </div>
      <button type="button" class="app-context-item" data-ctx="open">
        <span class="app-context-ic">▸</span>
        <span>Open</span>
      </button>
      <button type="button" class="app-context-item" data-ctx="group">
        <span class="app-context-ic">▣</span>
        <span>Create group</span>
      </button>
      <button type="button" class="app-context-item app-context-item--danger" data-ctx="remove">
        <span class="app-context-ic">⌫</span>
        <span>Remove from Home</span>
      </button>
      ${
        canUninstall
          ? `<button type="button" class="app-context-item app-context-item--danger" data-ctx="uninstall">
              <span class="app-context-ic">➖</span>
              <span>Uninstall</span>
            </button>`
          : ''
      }
      <div class="app-context-divider"></div>
      <div class="app-context-bar">
        <button type="button" class="app-context-bar-btn" data-ctx="remove">
          <span>🗑</span>
          <small>Remove</small>
        </button>
        <button type="button" class="app-context-bar-btn" data-ctx="uninstall" ${canUninstall ? '' : 'disabled'}>
          <span>➖</span>
          <small>Uninstall</small>
        </button>
        <button type="button" class="app-context-bar-btn" data-ctx="group">
          <span>📁</span>
          <small>Group</small>
        </button>
      </div>
    `;
    els.screen.appendChild(menu);

    const screenRect = els.screen.getBoundingClientRect();
    const menuRect = menu.getBoundingClientRect();
    let left = clientX - screenRect.left;
    let top = clientY - screenRect.top;
    left = Math.max(8, Math.min(left, screenRect.width - menuRect.width - 8));
    top = Math.max(8, Math.min(top, screenRect.height - menuRect.height - 8));
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;

    const slotEl = anchorEl?.closest?.('.app-slot');
    const localSlot = slotEl ? Number(slotEl.dataset.slot) : -1;
    const pageStart = state.homePage * pageSize;
    const globalSlot = localSlot >= 0 ? pageStart + localSlot : -1;

    const run = (action) => {
      closeAppContextMenu();
      if (action === 'open') {
        setHomeEditing(false);
        openApp(app.id);
      } else if (action === 'info') addNotification({ title: app.label, message: `App ID: ${app.id}` });
      else if (action === 'remove') removeAppFromHome(app.id, globalSlot);
      else if (action === 'uninstall') uninstallHomeApp(app.id);
      else if (action === 'group') createAppGroup(app.id, globalSlot);
    };

    menu.querySelectorAll('[data-ctx]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (btn.disabled) return;
        run(btn.dataset.ctx);
      });
    });

    const onDoc = (e) => {
      if (menu.contains(e.target)) return;
      closeAppContextMenu();
      window.removeEventListener('pointerdown', onDoc, true);
    };
    setTimeout(() => window.addEventListener('pointerdown', onDoc, true), 0);
  }

  function setHomeEditing(on) {
    state.homeEditing = Boolean(on);
    els.frame.classList.toggle('home-editing', state.homeEditing);
    if (!state.homeEditing) closeAppContextMenu();
  }

  function isAppOnHome(appId) {
    if (!appId || !apps.has(appId) || homeHidden.has(appId)) return false;
    return collectPlacedAppIds(getHomeLayout()).has(appId);
  }

  function removeAppFromHome(appId, preferredSlot = -1) {
    const layout = getHomeLayout().slice();
    let changed = false;

    if (preferredSlot >= 0 && layout[preferredSlot] === appId) {
      layout[preferredSlot] = null;
      changed = true;
    } else {
      const idx = layout.findIndex((slot) => slot === appId);
      if (idx >= 0) {
        layout[idx] = null;
        changed = true;
      }
    }

    if (!changed) {
      layout.forEach((slot, i) => {
        if (slot && typeof slot === 'object' && slot.type === 'folder') {
          const before = slot.apps.length;
          slot.apps = slot.apps.filter((id) => id !== appId);
          if (slot.apps.length !== before) changed = true;
          if (!slot.apps.length) layout[i] = null;
        }
      });
    }

    if (!changed) return;
    homeHidden.add(appId);
    saveHomeHidden();
    saveHomeLayout(layout);
    addNotification({
      title: 'Home',
      message: `${apps.get(appId)?.label || 'App'} removed from Home. Add it again from the App Store.`,
      color: '#ff9f0a',
    });
    if (state.currentApp === appId) goHome();
    else renderHome();
  }

  function uninstallHomeApp(appId) {
    if (BUILTIN_IDS.has(appId)) {
      addNotification({ title: 'App Store', message: 'Built-in apps can’t be uninstalled.' });
      return;
    }
    homeHidden.delete(appId);
    saveHomeHidden();
    const layout = getHomeLayout()
      .slice()
      .map((slot) => {
        if (slot === appId) return null;
        if (slot && typeof slot === 'object' && slot.type === 'folder') {
          slot.apps = slot.apps.filter((id) => id !== appId);
          return slot.apps.length ? slot : null;
        }
        return slot;
      });
    saveHomeLayout(layout);
    const storeKey = kind === 'phone' ? 'phone_store_installed_v1' : 'tablet_store_installed_v1';
    try {
      const raw = localStorage.getItem(storeKey);
      const parsed = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) {
        localStorage.setItem(storeKey, JSON.stringify(parsed.filter((id) => id !== appId)));
      }
    } catch {
      /* ignore */
    }
    unregisterApp(appId);
    renderHome();
  }

  function createAppGroup(appId, globalSlot) {
    const layout = getHomeLayout().slice();
    let from = globalSlot >= 0 && layout[globalSlot] === appId ? globalSlot : layout.findIndex((slot) => slot === appId);
    if (from < 0) return;
    layout[from] = {
      type: 'folder',
      id: `folder_${Date.now()}`,
      label: 'Group',
      apps: [appId],
    };
    homeHidden.delete(appId);
    saveHomeHidden();
    saveHomeLayout(layout);
    renderHome();
    addNotification({ title: 'Group created', message: 'Drag more apps onto the group to add them.' });
  }

  function openFolder(folder) {
    openFolderId = folder.id;
    const overlay = document.createElement('div');
    overlay.className = 'home-folder-overlay';
    overlay.innerHTML = `
      <button type="button" class="home-folder-backdrop" data-folder="close" aria-label="Close"></button>
      <div class="home-folder-sheet">
        <h2>${escapeHtml(folder.label)}</h2>
        <div class="home-folder-grid">
          ${folder.apps
            .map((id) => {
              const app = apps.get(id);
              return app ? renderAppIconButton(app) : '';
            })
            .join('')}
        </div>
      </div>
    `;
    els.screen.appendChild(overlay);
    overlay.querySelector('[data-folder="close"]')?.addEventListener('click', () => {
      overlay.remove();
      openFolderId = null;
    });
    overlay.querySelectorAll('[data-app]').forEach((btn) => {
      btn.addEventListener('click', () => {
        overlay.remove();
        openFolderId = null;
        openApp(btn.dataset.app);
      });
    });
  }

  function setTheme(theme) {
    state.theme = theme;
    localStorage.setItem(sk('theme'), theme);
    els.frame.dataset.theme = theme;
    els.frame.classList.toggle('dark-mode', theme === 'dark');
    els.frame.classList.toggle('reduce-motion', state.reduceMotion);
  }

  function setPref(key, value) {
    state[key] = value;
    const storageKey = {
      clock12h: sk('clock12h'),
      showBattery: sk('show_battery'),
      clickSounds: sk('click_sounds'),
      autoHideNav: sk('auto_hide_nav'),
      notifyPreview: sk('notify_preview'),
      reduceMotion: sk('reduce_motion'),
    }[key];
    if (storageKey) localStorage.setItem(storageKey, String(value));
    if (key === 'reduceMotion') els.frame.classList.toggle('reduce-motion', value);
    if (key === 'showBattery') updateStatusBar();
    if (key === 'clock12h') updateClock();
  }

  function playClick() {
    if (!state.clickSounds) return;
    try {
      const audio = new Audio('https://actions.google.com/sounds/v1/alarms/beep_short.ogg');
      audio.volume = 0.25;
      audio.play().catch(() => {});
    } catch (_) {
      /* ignore */
    }
  }

  function updateStatusBar() {
    if (els.statusBattery) els.statusBattery.hidden = !state.showBattery;
  }

  function formatClock(date = new Date()) {
    return date.toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      hour12: state.clock12h,
    });
  }

  // Big clocks render the AM/PM marker smaller than the digits.
  function clockMarkup(date = new Date()) {
    const text = formatClock(date);
    const match = text.match(/^(.*?)[\s\u202f]*([ap]\.?m\.?)$/i);
    if (!match) return escapeHtml(text);
    return `${escapeHtml(match[1])}<span class="clock-suffix">${escapeHtml(match[2])}</span>`;
  }

  function isImageUrl(value) {
    if (!value || typeof value !== 'string') return false;
    const url = value.trim();
    if (!url) return false;
    if (/^(https?:|nui:|data:image\/)/i.test(url)) return true;
    return /\.(png|jpe?g|gif|webp|svg|avif)(\?|#|$)/i.test(url);
  }

  function cssUrl(url) {
    return `url("${String(url).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}")`;
  }

  function loadCustomWallpapers() {
    try {
      const raw = localStorage.getItem(sk('custom_wallpapers'));
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((u) => typeof u === 'string' && isImageUrl(u)) : [];
    } catch {
      return [];
    }
  }

  function saveCustomWallpapers(list) {
    localStorage.setItem(sk('custom_wallpapers'), JSON.stringify(list.slice(0, 40)));
  }

  function setWallpaper(url) {
    if (!isImageUrl(url)) return false;
    const clean = url.trim();
    state.wallpaper = clean;
    localStorage.setItem(sk('wallpaper'), clean);
    els.screen.style.backgroundImage = cssUrl(clean);
    return true;
  }

  function applyLockState(id) {
    const setupDone = localStorage.getItem(sk(`setup_done_${id}`));
    const pin = localStorage.getItem(sk(`pin_${id}`));
    if (!setupDone) {
      state.setupRequired = true;
      state.locked = false;
      state.securityStep = 'intro';
    } else if (pin) {
      state.setupRequired = false;
      state.locked = true;
      state.securityStep = 'lock';
      state.pinMode = 'enter';
    } else {
      state.setupRequired = false;
      state.locked = false;
      state.securityStep = 'intro';
    }
    state.pin = '';
    state.confirmPin = '';
    state.securityError = '';
    state.lockShake = false;
    renderSecurity();
  }

  function lockDevice() {
    const pin = localStorage.getItem(sk(`pin_${state.tabletId}`));
    if (!pin) return false;
    state.locked = true;
    state.setupRequired = false;
    state.securityStep = 'lock';
    state.pinMode = 'enter';
    state.pin = '';
    state.confirmPin = '';
    state.securityError = '';
    state.lockShake = false;
    hideNotifToast();
    closeNotifications(true);
    renderSecurity();
    return true;
  }

  function unlockDevice() {
    state.locked = false;
    state.pin = '';
    state.confirmPin = '';
    state.securityError = '';
    state.lockShake = false;
    state.securityStep = 'lock';
    renderSecurity();
  }

  function openDevice(data) {
    state.open = true;
    els.frame.hidden = false;
    if (data && data.closeKey) closeKey = String(data.closeKey).toLowerCase();
    requestAnimationFrame(() => placeDevice());
    if (data && data.id) {
      state.tabletId = data.id;
    }
    applyLockState(state.tabletId);
    setTheme(state.theme);
    setWallpaper(state.wallpaper);
    updateStatusBar();
    updateNotifBadge();
    els.frame.classList.toggle('reduce-motion', state.reduceMotion);
    renderEdge();
    if (!state.currentApp) {
      els.frame.classList.remove('app-open');
      setNavHidden(false);
      renderHome();
    } else {
      openApp(state.currentApp, true);
    }
  }

  function closeDevice() {
    state.open = false;
    state.currentApp = null;
    state.history = [];
    state.openTabs = [];
    els.frame.classList.remove('app-open');
    els.frame.hidden = true;
    els.edgePanel.hidden = true;
    hideNotifToast();
    closeNotifications(true);
    // Re-arm lock for next open when a PIN is configured.
    if (localStorage.getItem(sk(`pin_${state.tabletId}`))) {
      state.locked = true;
      state.securityStep = 'lock';
      state.pin = '';
      state.confirmPin = '';
      state.securityError = '';
      state.lockShake = false;
    }
  }

  function updateClock() {
    // in game, the clock follows the in-game time (Config.UseGameTime); see vstore.js
    const now = window.VantaWorld?.now?.() || new Date();
    if (els.statusTime) els.statusTime.textContent = formatClock(now);
    const homeTime = els.stage?.querySelector('[data-el="home-time"]');
    if (homeTime) homeTime.innerHTML = clockMarkup(now);
    const homeDate = els.stage?.querySelector('[data-el="home-date"]');
    if (homeDate) {
      homeDate.textContent = now.toLocaleDateString([], {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
      });
    }
    const lockTime = els.security?.querySelector('[data-el="lock-time"]');
    if (lockTime) lockTime.innerHTML = clockMarkup(now);
    const lockDate = els.security?.querySelector('[data-el="lock-date"]');
    if (lockDate) {
      lockDate.textContent = now.toLocaleDateString([], {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
      });
    }
  }

  function touchTab(id) {
    if (!id || id === '__recents__') return;
    state.openTabs = state.openTabs.filter((tab) => tab !== id);
    state.openTabs.unshift(id);
  }

  function unmountStageApps() {
    if (music?.unmount) music.unmount();
    if (maps?.unmount) maps.unmount();
    if (store?.unmount) store.unmount();
    if (commonApps?.unmount) commonApps.unmount();
  }

  function closeTab(id) {
    state.openTabs = state.openTabs.filter((tab) => tab !== id);
    clearAppPreview(id);
    if (id === 'music' && music?.stop) {
      music.stop();
    }
    if (id === 'maps' && maps?.unmount) {
      maps.unmount();
    }
    if (id === 'store' && store?.unmount) {
      store.unmount();
    }
    if (commonApps?.has?.(id) && commonApps?.unmount) {
      commonApps.unmount();
    }
    if (state.currentApp === id) {
      if (state.openTabs.length) openApp(state.openTabs[0], true);
      else goHome();
    }
  }

  function clearAllTabs() {
    if (state.openTabs.includes('music') && music?.stop) {
      music.stop();
    }
    if (state.openTabs.includes('maps') && maps?.unmount) {
      maps.unmount();
    }
    if (state.openTabs.includes('store') && store?.unmount) {
      store.unmount();
    }
    state.openTabs = [];
    appPreviews.clear();
    goHome();
  }

  async function goHome() {
    if (state.homeEditing && !state.currentApp) {
      setHomeEditing(false);
      renderHome();
      return;
    }
    await captureCurrentAppPreview();
    state.currentApp = null;
    state.history = [];
    els.frame.classList.remove('app-open');
    els.edgePanel.hidden = true;
    setNavHidden(false);
    setHomeEditing(false);
    unmountStageApps();
    renderHome();
  }

  function goBack() {
    if (state.currentApp === 'settings' && (kind === 'phone') && state.settingsCategory) {
      state.settingsCategory = null;
      renderSettings();
      return;
    }
    if (state.currentApp === '__recents__') {
      if (state.openTabs[0]) openApp(state.openTabs[0], true);
      else goHome();
      return;
    }
    if (state.currentApp) {
      const prev = state.history.pop() || null;
      state.currentApp = prev;
      if (prev) openApp(prev, true);
      else goHome();
    } else {
      requestClose();
    }
  }

  function requestClose() {
    if (isBrowserPreview) {
      closeDevice();
      setTimeout(() => openDevice({ id: state.tabletId }), 300);
      return;
    }
    nuiFetch('close', { device: nuiDevice });
  }

  async function openRecents() {
    await captureCurrentAppPreview();
    state.currentApp = '__recents__';
    els.frame.classList.add('app-open');
    els.edgePanel.hidden = true;
    setNavHidden(false);
    unmountStageApps();
    renderRecents();
  }

  async function openApp(id, skipHistory) {
    playClick();
    setHomeEditing(false);
    if (id === '__recents__') {
      await openRecents();
      return;
    }
    if (state.currentApp && state.currentApp !== id && state.currentApp !== '__recents__') {
      await captureCurrentAppPreview();
    }
    if (!skipHistory && state.currentApp && state.currentApp !== id && state.currentApp !== '__recents__') {
      state.history.push(state.currentApp);
    }
    touchTab(id);
    state.currentApp = id;
    els.frame.classList.add('app-open');
    els.edgePanel.hidden = true;
    if (state.autoHideNav) setNavHidden(true);
    else setNavHidden(false);

    if (id === 'settings') {
      unmountStageApps();
      if ((kind === 'phone')) state.settingsCategory = null;
      renderSettings();
      return;
    }

    if (id === 'music') {
      if (maps) maps.unmount();
      if (store) store.unmount();
      if (commonApps) commonApps.unmount();
      if (music) music.render(els.stage);
      return;
    }

    if (id === 'maps') {
      if (music) music.unmount();
      if (store) store.unmount();
      if (commonApps) commonApps.unmount();
      if (maps) maps.render(els.stage);
      return;
    }

    if (id === 'store') {
      if (music) music.unmount();
      if (maps) maps.unmount();
      if (commonApps) commonApps.unmount();
      if (store) store.render(els.stage);
      return;
    }

    if (commonApps?.has?.(id)) {
      if (music) music.unmount();
      if (maps) maps.unmount();
      if (store) store.unmount();
      commonApps.render(id, els.stage);
      return;
    }

    unmountStageApps();

    const app = apps.get(id);
    if (app && app.ui) {
      els.stage.innerHTML = `<iframe class="app-iframe" title="${escapeHtml(app.label)}" src="${escapeAttr(app.ui)}"></iframe>`;
      return;
    }

    renderPlaceholder(app);
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function escapeAttr(str) {
    return escapeHtml(str).replace(/'/g, '&#39;');
  }

  const APP_GLYPHS = {
    settings: `<svg class="app-glyph" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M19.14 12.94c.04-.31.06-.63.06-.94s-.02-.63-.06-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.49.49 0 0 0-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.49.49 0 0 0-.48-.41h-3.84a.49.49 0 0 0-.48.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96a.49.49 0 0 0-.59.22L2.74 8.87a.49.49 0 0 0 .12.61l2.03 1.58c-.04.31-.06.63-.06.94s.02.63.06.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.48-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32a.49.49 0 0 0-.12-.61l-2.03-1.58zM12 15.6A3.6 3.6 0 1 1 12 8.4a3.6 3.6 0 0 1 0 7.2z"/></svg>`,
    music: `<svg class="app-glyph" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 3v10.55c-.59-.34-1.27-.55-2-.55-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4V7h4V3h-6z"/></svg>`,
    maps: `<svg class="app-glyph" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M20.5 3l-.16.03L15 5.1 9 3 3.36 4.9c-.21.07-.36.25-.36.48V20.5c0 .28.22.5.5.5l.16-.03L9 18.9l6 2.1 5.64-1.9c.21-.07.36-.25.36-.48V3.5c0-.28-.22-.5-.5-.5zM15 19l-6-2.11V5l6 2.11V19z"/></svg>`,
    store: `<svg class="app-glyph" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M19 6h-2c0-2.21-1.79-4-4-4S9 3.79 9 6H7c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2zm-6-2c1.1 0 2 .9 2 2h-4c0-1.1.9-2 2-2zm6 16H7V8h2v2c0 .55.45 1 1 1s1-.45 1-1V8h4v2c0 .55.45 1 1 1s1-.45 1-1V8h2v12z"/></svg>`,
    phone: `<svg class="app-glyph" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M6.6 10.8c1.4 2.8 3.8 5.1 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.5 0 1 .4 1 1V20c0 .6-.4 1-1 1C10.6 21 3 13.4 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.2.2 2.4.6 3.6.1.4 0 .7-.3 1l-2.2 2.2z"/></svg>`,
    messages: `<svg class="app-glyph" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm0 14H5.2L4 17.2V4h16v12z"/></svg>`,
    contacts: `<svg class="app-glyph" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 12c2.7 0 4.8-2.1 4.8-4.8S14.7 2.4 12 2.4 7.2 4.5 7.2 7.2 9.3 12 12 12zm0 2.4c-3.2 0-9.6 1.6-9.6 4.8V22h19.2v-2.8c0-3.2-6.4-4.8-9.6-4.8z"/></svg>`,
    notes: `<svg class="app-glyph" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M14 2H6c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V8l-6-6zm2 16H8v-2h8v2zm0-4H8v-2h8v2zm-3-5V3.5L18.5 9H13z"/></svg>`,
    calculator: `<svg class="app-glyph" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zm1 3v4h8V5H8zm0 6v2h2v-2H8zm4 0v2h2v-2h-2zm4 0v2h2v-2h-2zM8 15v2h2v-2H8zm4 0v2h2v-2h-2zm4 0v2h2v-2h-2z"/></svg>`,
    weather: `<svg class="app-glyph" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M6.76 4.84l-1.8-1.79-1.41 1.41 1.79 1.8 1.42-1.42zM1 13h3v-2H1v2zm10-9h2V1h-2v3zm8.04 1.46l1.41-1.41-1.79-1.8-1.42 1.42 1.8 1.79zM17.24 18.16l1.79 1.8 1.41-1.41-1.8-1.79-1.4 1.4zM20 11v2h3v-2h-3zM12 5a6 6 0 0 0 0 12c2.7 0 4.94-1.77 5.72-4.2A4.5 4.5 0 0 0 14 6.1 5.96 5.96 0 0 0 12 5zM11 23h2v-3h-2v3zM4.96 18.16l-1.8 1.79 1.41 1.41 1.8-1.79-1.41-1.41z"/></svg>`,
    clock: `<svg class="app-glyph" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 11h4v-2h-3V7h-2v6z"/></svg>`,
    calendar: `<svg class="app-glyph" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M19 4h-1V2h-2v2H8V2H6v2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 16H5V10h14v10zm0-12H5V6h14v2z"/></svg>`,
    camera: `<svg class="app-glyph" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 15.2A3.2 3.2 0 1 0 12 8.8a3.2 3.2 0 0 0 0 6.4zM9 2L7.2 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2h-3.2L15 2H9z"/></svg>`,
    gallery: `<svg class="app-glyph" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M21 19V5c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2zM8.5 13.5l2.5 3.01L14.5 12l4.5 6H5l3.5-4.5z"/></svg>`,
    browser: `<svg class="app-glyph" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="2"/><path fill="currentColor" d="M12 2a15 15 0 0 1 0 20 15 15 0 0 1 0-20zm-8.5 9h17a8.5 8.5 0 0 1 0 2h-17a8.5 8.5 0 0 1 0-2z"/></svg>`,
    bank: `<svg class="app-glyph" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 3L2 9v2h20V9L12 3zm-7 10v5H3v2h18v-2h-2v-5h-2v5h-2v-5h-2v5h-2v-5H7v5H5v-5H5z"/></svg>`,
    garage: `<svg class="app-glyph" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M18.92 6.01C18.72 5.42 18.16 5 17.5 5h-11c-.66 0-1.21.42-1.42 1.01L3 12v8c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-1h12v1c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-8l-2.08-5.99zM6.5 16c-.83 0-1.5-.67-1.5-1.5S5.67 13 6.5 13s1.5.67 1.5 1.5S7.33 16 6.5 16zm11 0c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zM5 11l1.5-4.5h11L19 11H5z"/></svg>`,
    jobs: `<svg class="app-glyph" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M20 6h-4V4c0-1.1-.9-2-2-2h-4c-1.1 0-2 .9-2 2v2H4c-1.1 0-2 .9-2 2v11c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2zm-6 0h-4V4h4v2z"/></svg>`,
    flashlight: `<svg class="app-glyph" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M9 2h6v4H9V2zm1 5h4l1 3v10a2 2 0 0 1-2 2h-2a2 2 0 0 1-2-2V10l1-3zm1 5h2v5h-2v-5z"/></svg>`,
    lifeinvader: `<svg class="app-glyph" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 12a4 4 0 1 0-4-4 4 4 0 0 0 4 4zm0 2c-4 0-8 2-8 4v2h16v-2c0-2-4-4-8-4z"/></svg>`,
    bleeter: `<svg class="app-glyph" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M22 5.8c-.7.3-1.5.5-2.3.6.8-.5 1.5-1.3 1.8-2.2-.8.5-1.7.8-2.6 1A3.7 3.7 0 0 0 12 8.7c0 .3 0 .6.1.8-3.1-.2-5.9-1.7-7.8-4-.3.6-.5 1.3-.5 2 0 1.3.7 2.5 1.7 3.2-.6 0-1.2-.2-1.7-.5v.1c0 1.8 1.3 3.3 3 3.7-.3.1-.7.1-1 .1-.2 0-.5 0-.7-.1.5 1.5 1.9 2.6 3.5 2.6A7.5 7.5 0 0 1 2 18.4 10.5 10.5 0 0 0 7.7 20c6.9 0 10.7-5.7 10.7-10.7v-.5c.7-.5 1.4-1.2 1.9-2z"/></svg>`,
    ifruit: `<svg class="app-glyph" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M16.5 3c-1.2.1-2.4.8-3.1 1.8-.7-.9-1.8-1.5-3-1.6-2 .1-3.6 1.8-3.6 4 0 3.2 2.8 6.1 4.6 8.1l1.1 1.2 1.1-1.2c1.8-2 4.6-4.9 4.6-8.1 0-2.1-1.5-3.9-3.7-4.2z"/></svg>`,
    weazel: `<svg class="app-glyph" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M4 4h16v2H4V4zm0 4h10v2H4V8zm0 4h16v2H4v-2zm0 4h10v2H4v-2zm0 4h16v2H4v-2z"/></svg>`,
    instapic: `<svg class="app-glyph" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M7 2h10a5 5 0 0 1 5 5v10a5 5 0 0 1-5 5H7a5 5 0 0 1-5-5V7a5 5 0 0 1 5-5zm5 5a5 5 0 1 0 5 5 5 5 0 0 0-5-5zm6.5-.9a1.2 1.2 0 1 0 1.2 1.2 1.2 1.2 0 0 0-1.2-1.2zM12 9a3 3 0 1 1-3 3 3 3 0 0 1 3-3z"/></svg>`,
  };

  function isIconUrl(value) {
    if (!value || typeof value !== 'string') return false;
    return /^(https?:|nui:|data:|blob:|\.\/|\/)/i.test(value) || /\.(png|jpe?g|gif|webp|svg)(\?|$)/i.test(value);
  }

  function appInitial(app) {
    return (app.label || app.id || '?').charAt(0).toUpperCase();
  }

  function appTint(app) {
    if (app.tint) return app.tint;
    const color = app.color || '';
    const match = color.match(/#[0-9a-fA-F]{3,8}/);
    return match ? match[0] : '#7a8699';
  }

  function renderAppGlyph(app) {
    if (app.image) {
      return `<img src="${escapeAttr(app.image)}" alt="${escapeHtml(app.label)}" />`;
    }
    if (app.glyph && APP_GLYPHS[app.glyph]) {
      return APP_GLYPHS[app.glyph];
    }
    return `<span class="app-initial">${escapeHtml(appInitial(app))}</span>`;
  }

  function renderAppIconButton(app, className) {
    const glyph = renderAppGlyph(app);
    const tint = escapeAttr(appTint(app));
    // `color` is the documented RegisterApp fill (solid or gradient); `tint` is the fallback.
    const fill = app.color ? `;--app-fill:${escapeAttr(app.color)}` : '';

    if (className === 'edge-app') {
      return `<button type="button" class="edge-app" data-app="${escapeAttr(app.id)}" style="--app-tint:${tint}${fill}">${glyph}</button>`;
    }

    return `
      <button type="button" class="app-icon" data-app="${escapeAttr(app.id)}">
        <span class="app-icon-delete" data-remove-app="${escapeAttr(app.id)}" title="Remove from Home" aria-label="Remove ${escapeHtml(app.label)} from Home">✕</span>
        <div class="app-icon-tile" style="--app-tint:${tint}${fill}">${glyph}</div>
        <span>${escapeHtml(app.label)}</span>
      </button>
    `;
  }

  function renderFolderButton(folder) {
    const previews = folder.apps
      .slice(0, 4)
      .map((id) => {
        const app = apps.get(id);
        if (!app) return '<div class="folder-mini"></div>';
        return `<div class="folder-mini" style="--app-tint:${escapeAttr(appTint(app))}">${renderAppGlyph(app)}</div>`;
      })
      .join('');
    return `
      <button type="button" class="app-icon app-folder" data-folder="${escapeAttr(folder.id)}">
        <div class="app-icon-tile app-folder-tile">${previews}</div>
        <span>${escapeHtml(folder.label)}</span>
      </button>
    `;
  }

  function renderHomeSlot(slot) {
    if (!slot) return `<div class="app-slot-empty" aria-hidden="true"></div>`;
    if (typeof slot === 'string') {
      const app = apps.get(slot);
      return app ? renderAppIconButton(app) : `<div class="app-slot-empty" aria-hidden="true"></div>`;
    }
    if (slot.type === 'folder') return renderFolderButton(slot);
    return `<div class="app-slot-empty" aria-hidden="true"></div>`;
  }

  function renderHome() {
    closeAppContextMenu();
    els.screen?.querySelectorAll('.home-folder-overlay').forEach((el) => el.remove());
    openFolderId = null;

    const layout = getHomeLayout();
    const pageCount = Math.max(1, Math.ceil(layout.length / pageSize));
    if (state.homePage >= pageCount) state.homePage = 0;

    const pageStart = state.homePage * pageSize;
    const pageSlots = Array.from({ length: pageSize }, (_, i) => layout[pageStart + i] || null);
    const now = new Date();
    const hasApps = apps.size > 0;

    let body = '';
    if (!hasApps) {
      body = `
        <div class="app-empty">
          <strong>No apps registered</strong>
          <p>Other resources can add apps with exports['tablet-framework']:RegisterApp(...)</p>
        </div>
      `;
    } else {
      body = `<div class="app-grid" style="--app-cols:${appCols};--app-rows:${appRows}">${pageSlots
        .map(
          (slot, i) =>
            `<div class="app-slot" data-slot="${i}">${renderHomeSlot(slot)}<div class="app-slot-drop" aria-hidden="true"></div></div>`
        )
        .join('')}</div>`;
      if (pageCount > 1) {
        body += `<div class="page-dots">${Array.from({ length: pageCount }, (_, i) =>
          `<button type="button" class="page-dot${i === state.homePage ? ' active' : ''}" data-page="${i}"></button>`
        ).join('')}</div>`;
      }
    }

    els.stage.innerHTML = `
      <div class="home">
        <div class="home-clock">
          <h1 data-el="home-time">${clockMarkup(now)}</h1>
          <p data-el="home-date">${now.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}</p>
        </div>
        ${body}
      </div>
    `;

    const grid = els.stage.querySelector('.app-grid');
    if (grid) bindHomeAppGrid(grid);

    els.stage.querySelector('.home')?.addEventListener('click', (e) => {
      if (!state.homeEditing) return;
      if (e.target.closest('.app-icon, .app-folder, .page-dot, [data-remove-app]')) return;
      setHomeEditing(false);
    });

    els.stage.querySelectorAll('[data-page]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.homePage = Number(btn.dataset.page);
        renderHome();
      });
    });
  }

  let homeDragAbort = null;

  function bindHomeAppGrid(grid) {
    if (homeDragAbort) homeDragAbort.abort();
    document.querySelectorAll('.app-icon--ghost').forEach((el) => el.remove());
    els.screen?.querySelectorAll('.app-icon--ghost').forEach((el) => el.remove());
    homeDragAbort = new AbortController();
    const { signal } = homeDragAbort;

    const LONG_PRESS_MS = 420;
    const CANCEL_MOVE_PX = 12;
    let press = null;
    let drag = null;
    let suppressClick = false;

    const clearPress = () => {
      if (!press) return;
      clearTimeout(press.timer);
      press.btn.classList.remove('app-icon--pressing');
      press = null;
    };

    const pointerPos = (e) => {
      if (e.touches && e.touches[0]) {
        return { x: e.touches[0].clientX, y: e.touches[0].clientY };
      }
      if (e.changedTouches && e.changedTouches[0]) {
        return { x: e.changedTouches[0].clientX, y: e.changedTouches[0].clientY };
      }
      return { x: e.clientX, y: e.clientY };
    };

    const slots = () => [...grid.querySelectorAll('.app-slot')];

    const clearDropPreview = () => {
      slots().forEach((slot) => {
        slot.classList.remove('app-slot--target');
        const drop = slot.querySelector('.app-slot-drop');
        if (drop) drop.innerHTML = '';
      });
    };

    const createGhost = (btn, x, y) => {
      // Ghost lives on document.body (outside CSS zoom) and is positioned in
      // pure viewport pixels so it tracks clientX/clientY 1:1.
      const rect = btn.getBoundingClientRect();
      const offsetX = x - rect.left;
      const offsetY = y - rect.top;

      const ghost = btn.cloneNode(true);
      ghost.classList.add('app-icon--ghost');
      ghost.removeAttribute('data-app');
      ghost.setAttribute('aria-hidden', 'true');
      ghost.tabIndex = -1;
      document.body.appendChild(ghost);

      ghost.style.left = `${rect.left}px`;
      ghost.style.top = `${rect.top}px`;
      ghost.style.width = `${rect.width}px`;
      ghost.style.height = `${rect.height}px`;
      ghost.style.transformOrigin = `${offsetX}px ${offsetY}px`;

      const tile = ghost.querySelector('.app-icon-tile');
      if (tile) {
        const size = Math.round(rect.width * (56 / 72));
        tile.style.width = `${size}px`;
        tile.style.height = `${size}px`;
        tile.style.transition = 'none';
      }
      const label = ghost.querySelector('span');
      if (label) {
        label.style.fontSize = `${Math.max(9, rect.width * (11 / 72))}px`;
        label.style.maxWidth = `${rect.width}px`;
      }

      const place = (cx, cy) => {
        ghost.style.left = `${cx - offsetX}px`;
        ghost.style.top = `${cy - offsetY}px`;
      };
      place(x, y);
      return { el: ghost, place };
    };

    const slotIndexAt = (clientX, clientY) => {
      const list = slots();
      let best = -1;
      let bestDist = Infinity;
      list.forEach((slot, i) => {
        const r = slot.getBoundingClientRect();
        const pad = 8;
        const inside =
          clientX >= r.left - pad &&
          clientX <= r.right + pad &&
          clientY >= r.top - pad &&
          clientY <= r.bottom + pad;
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        const dist = Math.hypot(clientX - cx, clientY - cy);
        if (inside && dist < bestDist) {
          bestDist = dist;
          best = i;
        }
      });
      if (best >= 0) return best;
      // Fall back to nearest slot center so preview still shows while dragging between cells
      list.forEach((slot, i) => {
        const r = slot.getBoundingClientRect();
        const dist = Math.hypot(clientX - (r.left + r.width / 2), clientY - (r.top + r.height / 2));
        if (dist < bestDist) {
          bestDist = dist;
          best = i;
        }
      });
      return best;
    };

    const updateDropPreview = (clientX, clientY) => {
      if (!drag) return;
      const index = slotIndexAt(clientX, clientY);
      if (index < 0) {
        if (drag.targetIndex != null) {
          clearDropPreview();
          drag.targetIndex = null;
        }
        return;
      }
      if (index === drag.targetIndex) return;
      drag.targetIndex = index;
      clearDropPreview();
      const slot = slots()[index];
      if (!slot) return;
      slot.classList.add('app-slot--target');
      const drop = slot.querySelector('.app-slot-drop');
      if (drop && drag.previewHtml) {
        drop.innerHTML = drag.previewHtml;
      }
    };

    const endDrag = () => {
      if (!drag) return;
      const { source, ghost, fromIndex, targetIndex } = drag;
      ghost?.el?.remove();
      clearDropPreview();
      source.classList.remove('app-icon--dragging', 'app-icon--pressing');
      grid.classList.remove('app-grid--dragging');
      els.screen.classList.remove('is-reordering-apps');

      const appId = source.dataset.app;
      const pageStart = state.homePage * pageSize;
      drag = null;
      suppressClick = true;
      setTimeout(() => {
        suppressClick = false;
      }, 0);

      if (!appId || targetIndex == null || targetIndex < 0 || targetIndex === fromIndex) {
        renderHome();
        return;
      }

      moveAppToSlot(appId, pageStart + fromIndex, pageStart + targetIndex);
      renderHome();
    };

    const startDrag = (btn, point) => {
      const x = point.x;
      const y = point.y;
      const slot = btn.closest('.app-slot');
      const fromIndex = slot ? Number(slot.dataset.slot) : 0;
      const pageStart = state.homePage * pageSize;
      const ghost = createGhost(btn, x, y);
      const previewHtml = `<div class="app-slot-preview">${btn.querySelector('.app-icon-tile')?.outerHTML || ''}</div>`;

      btn.classList.add('app-icon--dragging');
      btn.classList.remove('app-icon--pressing');
      grid.classList.add('app-grid--dragging');
      els.screen.classList.add('is-reordering-apps');
      suppressClick = true;
      if (navigator.vibrate) navigator.vibrate(18);

      drag = {
        source: btn,
        ghost,
        pointerId: point.pointerId,
        pageStart,
        fromIndex,
        targetIndex: null,
        previewHtml,
      };
      press = null;
      updateDropPreview(x, y);
    };

    grid.querySelectorAll('.app-icon[data-app]').forEach((btn) => {
      btn.addEventListener(
        'click',
        (e) => {
          if (suppressClick || drag) {
            e.preventDefault();
            e.stopPropagation();
            return;
          }
          const removeBtn = e.target.closest('[data-remove-app]');
          if (removeBtn) {
            e.preventDefault();
            e.stopPropagation();
            const pageStart = state.homePage * pageSize;
            const slotEl = btn.closest('.app-slot');
            const localSlot = slotEl ? Number(slotEl.dataset.slot) : -1;
            const globalSlot = localSlot >= 0 ? pageStart + localSlot : -1;
            removeAppFromHome(removeBtn.getAttribute('data-remove-app'), globalSlot);
            return;
          }
          if (state.homeEditing) {
            e.preventDefault();
            e.stopPropagation();
            return;
          }
          openApp(btn.dataset.app);
        },
        { signal }
      );

      btn.addEventListener(
        'pointerdown',
        (e) => {
          if (e.button != null && e.button !== 0) return;
          if (drag) return;
          if (e.target.closest('[data-remove-app]')) return;
          clearPress();
          btn.classList.add('app-icon--pressing');
          const start = pointerPos(e);
          press = {
            btn,
            start,
            last: start,
            pointerId: e.pointerId,
            timer: setTimeout(() => {
              if (!press || press.btn !== btn) return;
              const point = press.last || press.start;
              const pointerId = press.pointerId;
              try {
                btn.setPointerCapture(pointerId);
              } catch {
                /* ignore */
              }
              setHomeEditing(true);
              startDrag(btn, { x: point.x, y: point.y, pointerId });
            }, LONG_PRESS_MS),
          };
        },
        { signal }
      );

      btn.addEventListener(
        'contextmenu',
        (e) => {
          e.preventDefault();
          e.stopPropagation();
          clearPress();
          const app = apps.get(btn.dataset.app);
          if (app) showAppContextMenu(app, btn, e.clientX, e.clientY);
        },
        { signal }
      );
    });

    grid.querySelectorAll('[data-folder]').forEach((btn) => {
      btn.addEventListener(
        'click',
        () => {
          const layout = getHomeLayout();
          const folder = layout.find((slot) => slot && slot.type === 'folder' && slot.id === btn.dataset.folder);
          if (folder) openFolder(folder);
        },
        { signal }
      );
      btn.addEventListener(
        'contextmenu',
        (e) => {
          e.preventDefault();
        },
        { signal }
      );
    });

    const onPointerMove = (e) => {
      const { x, y } = pointerPos(e);
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;

      if (press) {
        press.last = { x, y };
        if (Math.hypot(x - press.start.x, y - press.start.y) > CANCEL_MOVE_PX) {
          clearPress();
        }
      }

      if (!drag) return;
      if (e.cancelable) e.preventDefault();
      drag.ghost.place(x, y);
      updateDropPreview(x, y);
    };

    const onPointerUp = () => {
      if (press) clearPress();
      if (drag) endDrag();
    };

    // Pointer events only — avoid duplicate mouse+pointer end/move handling
    window.addEventListener('pointermove', onPointerMove, { passive: false, signal });
    window.addEventListener('pointerup', onPointerUp, { signal });
    window.addEventListener('pointercancel', onPointerUp, { signal });
  }

  function renderEdge() {
    const edgeApps = getOrderedApps().filter((a) => a.edge).slice(0, 6);
    els.edgePanel.innerHTML = edgeApps.map((a) => renderAppIconButton(a, 'edge-app')).join('');
    els.edgePanel.querySelectorAll('[data-app]').forEach((btn) => {
      btn.addEventListener('click', () => openApp(btn.dataset.app));
    });
  }

  function renderPlaceholder(app) {
    const label = app ? app.label : state.currentApp;
    els.stage.innerHTML = `
      <div class="placeholder-app">
        <div class="placeholder-card">
          <h1>${escapeHtml(label || 'App')}</h1>
          <p>Framework placeholder. Register a <code>ui</code> URL from your resource to load content here.</p>
        </div>
      </div>
    `;
  }

  function renderRecents() {
    const tabs = state.openTabs
      .map((id) => apps.get(id))
      .filter(Boolean);
    const previewH = kind === 'phone' ? 120 : 150;
    const previewW = kind === 'phone' ? 170 : 230;

    els.stage.innerHTML = `
      <div class="recents-view">
        <div class="recents-header">
          <h1>Recents</h1>
          ${
            tabs.length
              ? `<button type="button" class="recents-clear" data-recents="clear">Close all</button>`
              : ''
          }
        </div>
        ${
          tabs.length
            ? `<div class="recents-grid">
                ${tabs
                  .map((app) => {
                    const snap = appPreviews.get(app.id);
                    let body = `<div class="recents-app-icon">${renderAppGlyph(app)}</div>`;
                    let live = false;
                    if (snap?.type === 'image' && snap.src) {
                      live = true;
                      body = `<img class="recents-shot" src="${escapeAttr(snap.src)}" alt="" draggable="false" />`;
                    } else if (snap?.type === 'dom' && snap.html) {
                      live = true;
                      const scale = Math.max(previewH / snap.h, previewW / snap.w);
                      body = `<div class="recents-snapshot-host" style="background-color:${escapeAttr(snap.wallpaperColor || '#111')}">
                          <div class="recents-snapshot" style="width:${snap.w}px;height:${snap.h}px;transform:scale(${scale})">${snap.html}</div>
                        </div>`;
                    }
                    return `
                      <div class="recents-card" data-recents-open="${escapeAttr(app.id)}">
                        <div class="recents-preview ${live ? 'recents-preview--live' : ''}" style="--app-tint:${escapeAttr(appTint(app))};height:${previewH}px">
                          ${body}
                          <button type="button" class="recents-close" data-recents-close="${escapeAttr(app.id)}" aria-label="Close ${escapeHtml(app.label)}">✕</button>
                        </div>
                        <div class="recents-label">${escapeHtml(app.label)}</div>
                      </div>`;
                  })
                  .join('')}
              </div>`
            : `<div class="recents-empty">
                <p>No open apps</p>
                <span>Apps you open will show up here</span>
              </div>`
        }
      </div>
    `;

    els.stage.querySelector('[data-recents="clear"]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      clearAllTabs();
    });

    els.stage.querySelectorAll('[data-recents-open]').forEach((card) => {
      card.addEventListener('click', (e) => {
        if (e.target.closest('[data-recents-close]')) return;
        openApp(card.dataset.recentsOpen, true);
      });
    });

    els.stage.querySelectorAll('[data-recents-close]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        closeTab(btn.dataset.recentsClose);
        if (state.currentApp === '__recents__') renderRecents();
      });
    });
  }

  function toggle(on) {
    return `<div class="toggle${on ? ' on' : ''}"><span></span></div>`;
  }

  function settingsNavItems() {
    return [
      { id: 'display', label: 'Display', color: '#47d764', icon: 'Aa' },
      { id: 'wallpaper', label: 'Wallpaper', color: '#a35efe', icon: 'WP' },
      { id: 'sound', label: 'Sound', color: '#fe9a3d', icon: '♪' },
      { id: 'security', label: 'Security', color: '#3d8afe', icon: '🔒' },
      { id: 'navigation', label: 'Navigation', color: '#00bcd4', icon: '☰' },
      { id: 'notifications', label: 'Notifications', color: '#e91e63', icon: '🔔' },
      { id: 'storage', label: 'Storage', color: '#9c27b0', icon: '🗄' },
      { id: 'about', label: 'About', color: '#9E9E9E', icon: 'i' },
    ];
  }

  function settingsBodyHtml(cat) {
    const hasPin = Boolean(localStorage.getItem(sk(`pin_${state.tabletId}`)));
    if (cat === 'display') {
      return `
        <h2>Display</h2>
        <div class="settings-group">
          <div class="settings-card" data-action="theme">
            <div><p>Dark mode</p><small>Use a dark interface theme</small></div>
            ${toggle(state.theme === 'dark')}
          </div>
          <div class="settings-card" data-action="clock12h">
            <div><p>12-hour clock</p><small>Show AM/PM instead of 24-hour time</small></div>
            ${toggle(state.clock12h)}
          </div>
          <div class="settings-card" data-action="showBattery">
            <div><p>Battery percentage</p><small>Show battery in the status bar</small></div>
            ${toggle(state.showBattery)}
          </div>
          <div class="settings-card" data-action="reduceMotion">
            <div><p>Reduce motion</p><small>Limit animations where possible</small></div>
            ${toggle(state.reduceMotion)}
          </div>
        </div>
      `;
    }
    if (cat === 'wallpaper') {
      const custom = loadCustomWallpapers();
      return `
        <h2>Wallpaper</h2>
        <div class="settings-group wallpaper-url-card">
          <div class="settings-card" style="display:block">
            <p style="margin:0 0 8px;font-weight:700">Custom image URL</p>
            <small>Paste a direct link to a .jpg, .png, .webp, or similar image</small>
            <form class="wallpaper-url-form" data-wallpaper-form>
              <input type="url" name="url" placeholder="https://example.com/wallpaper.jpg" value="" autocomplete="off" />
              <div class="wallpaper-url-actions">
                <button type="submit" class="settings-action-btn" data-wallpaper-apply>Set wallpaper</button>
                <button type="button" class="settings-action-btn ghost" data-wallpaper-save>Save to list</button>
              </div>
            </form>
            <p class="settings-hint" data-wallpaper-msg hidden></p>
          </div>
        </div>
        ${
          custom.length
            ? `<h3 class="settings-subhead">Your URLs</h3>
               <div class="wallpaper-grid">
                 ${custom
                   .map(
                     (url) => `
                   <div class="wallpaper-custom-wrap">
                     <button type="button" class="wallpaper-item${state.wallpaper === url ? ' active' : ''}" data-wallpaper="${escapeAttr(url)}" style="background-image:url('${escapeAttr(url)}')"></button>
                     <button type="button" class="wallpaper-remove" data-wallpaper-remove="${escapeAttr(url)}" title="Remove">✕</button>
                   </div>`
                   )
                   .join('')}
               </div>`
            : ''
        }
        <h3 class="settings-subhead">Presets</h3>
        <div class="wallpaper-grid">
          ${WALLPAPERS.map(
            (url) =>
              `<button type="button" class="wallpaper-item${state.wallpaper === url ? ' active' : ''}" data-wallpaper="${escapeAttr(url)}" style="background-image:url('${escapeAttr(url)}')"></button>`
          ).join('')}
        </div>
      `;
    }
    if (cat === 'sound') {
      return `
        <h2>Sound</h2>
        <div class="settings-group">
          <div class="settings-card" data-action="clickSounds">
            <div><p>Touch sounds</p><small>Play a click when opening apps</small></div>
            ${toggle(state.clickSounds)}
          </div>
          <div class="settings-card" data-action="testSound">
            <div><p>Test sound</p><small>Play a sample system beep</small></div>
            <span class="settings-chevron">›</span>
          </div>
        </div>
      `;
    }
    if (cat === 'security') {
      return `
        <h2>Security</h2>
        <div class="settings-group">
          <div class="settings-card" style="display:block">
            <small>PIN status</small>
            <p style="margin-top:4px;font-weight:700">${hasPin ? 'PIN is enabled' : 'No PIN set'}</p>
          </div>
          <div class="settings-card" data-action="setPin">
            <div><p>${hasPin ? 'Change PIN' : 'Set PIN'}</p><small>Protect this ${deviceLabel} when opening</small></div>
            <span class="settings-chevron">›</span>
          </div>
          ${
            hasPin
              ? `<div class="settings-card" data-action="removePin">
                  <div><p>Remove PIN</p><small>Unlock without a code</small></div>
                  <span class="settings-chevron">›</span>
                </div>
                <div class="settings-card" data-action="lockNow">
                  <div><p>Lock ${deviceLabel}</p><small>Show the lock screen now</small></div>
                  <span class="settings-chevron">›</span>
                </div>`
              : ''
          }
        </div>
      `;
    }
    if (cat === 'navigation') {
      return `
        <h2>Navigation</h2>
        <div class="settings-group">
          <div class="settings-card" data-action="autoHideNav">
            <div><p>Auto-hide navigation bar</p><small>Hide system buttons while using apps</small></div>
            ${toggle(state.autoHideNav)}
          </div>
        </div>
        <div class="settings-hint">Swipe up from the bottom edge to show navigation. Swipe down on the bar to hide it.</div>
      `;
    }
    if (cat === 'notifications') {
      return `
        <h2>Notifications</h2>
        <div class="settings-group">
          <div class="settings-card" data-action="notifyPreview">
            <div><p>Notification previews</p><small>Show message text in the drawer</small></div>
            ${toggle(state.notifyPreview)}
          </div>
          <div class="settings-card" data-action="testNotif">
            <div><p>Send test notification</p><small>Add a sample alert to the drawer</small></div>
            <span class="settings-chevron">›</span>
          </div>
          <div class="settings-card" data-action="clearNotifs">
            <div><p>Clear all notifications</p><small>${state.notifications.length} currently stored</small></div>
            <span class="settings-chevron">›</span>
          </div>
        </div>
        <div class="settings-hint">Swipe down from the top edge to open notifications. Swipe up on the shade to close it.</div>
      `;
    }
    if (cat === 'storage') {
      return `
        <h2>Storage</h2>
        <div class="settings-group">
          <div class="settings-card" style="display:block">
            <small>Local data</small>
            <p style="margin-top:8px">Open apps: <strong>${state.openTabs.length}</strong></p>
            <p style="margin-top:4px">Registered apps: <strong>${apps.size}</strong></p>
            <p style="margin-top:4px">Notifications: <strong>${state.notifications.length}</strong></p>
          </div>
          <div class="settings-card" data-action="clearRecents">
            <div><p>Clear recents</p><small>Close all open app tabs</small></div>
            <span class="settings-chevron">›</span>
          </div>
          <div class="settings-card danger" data-action="resetSettings">
            <div><p>Reset settings</p><small>Restore defaults for theme, sounds, and navigation</small></div>
            <span class="settings-chevron">›</span>
          </div>
        </div>
      `;
    }
    return `
      <h2>About ${deviceLabel}</h2>
      <div class="settings-group">
        <div class="settings-card" style="display:block">
          <small>Owner</small>
          <p style="font-size:18px;margin-top:4px">${escapeHtml(owner?.name || '…')}</p>
          <small style="margin-top:16px">My number</small>
          <p style="font-size:18px;margin-top:4px">${escapeHtml(formatPhoneNumber(owner?.number) || '…')}</p>
          <small style="margin-top:16px">Software</small>
          <p style="margin-top:4px">Vanta Phone 1.1</p>
          <small style="margin-top:16px">Theme</small>
          <p style="margin-top:4px">${state.theme === 'dark' ? 'Dark' : 'Light'}</p>
          <small style="margin-top:16px">Installed apps</small>
          <p style="margin-top:4px">${getApps().map((a) => a.label).join(', ') || 'None'}</p>
        </div>
      </div>
    `;
  }

  function bindSettingsActions() {
    const actions = {
      theme: () => setTheme(state.theme === 'light' ? 'dark' : 'light'),
      clock12h: () => setPref('clock12h', !state.clock12h),
      showBattery: () => setPref('showBattery', !state.showBattery),
      reduceMotion: () => setPref('reduceMotion', !state.reduceMotion),
      clickSounds: () => {
        setPref('clickSounds', !state.clickSounds);
        if (state.clickSounds) playClick();
      },
      testSound: () => {
        const prev = state.clickSounds;
        state.clickSounds = true;
        playClick();
        state.clickSounds = prev;
      },
      autoHideNav: () => {
        setPref('autoHideNav', !state.autoHideNav);
        if (!state.autoHideNav) setNavHidden(false);
      },
      notifyPreview: () => setPref('notifyPreview', !state.notifyPreview),
      testNotif: () => {
        addNotification({
          title: 'Settings',
          message: `This is a test notification from your ${deviceLabel}.`,
          color: '#3d8afe',
        });
      },
      clearNotifs: () => {
        clearNotifications();
      },
      setPin: () => {
        state.setupRequired = true;
        state.securityStep = 'setup';
        state.pinMode = 'setup';
        state.pin = '';
        state.confirmPin = '';
        state.securityError = '';
        renderSecurity();
      },
      removePin: () => {
        if (!confirm(`Remove PIN protection from this ${deviceLabel}?`)) return;
        localStorage.removeItem(sk(`pin_${state.tabletId}`));
        state.locked = false;
        state.setupRequired = false;
        renderSecurity();
        renderSettings();
      },
      lockNow: () => {
        if (!lockDevice()) {
          addNotification({
            title: 'Security',
            message: 'Set a PIN before locking the device.',
            color: '#3d8afe',
          });
        }
      },
      clearRecents: () => {
        if (!confirm('Close all recent apps?')) return;
        clearAllTabs();
        openApp('settings', true);
      },
      resetSettings: () => {
        if (!confirm('Reset display, sound, and navigation preferences?')) return;
        setTheme('dark');
        setPref('clock12h', true);
        setPref('showBattery', false);
        setPref('clickSounds', false);
        setPref('autoHideNav', true);
        setPref('notifyPreview', true);
        setPref('reduceMotion', false);
      },
    };

    Object.keys(actions).forEach((key) => {
      const el = els.stage.querySelector(`[data-action="${key}"]`);
      if (!el) return;
      el.addEventListener('click', () => {
        actions[key]();
        if (state.currentApp === 'settings') renderSettings();
      });
    });

    els.stage.querySelectorAll('[data-wallpaper]').forEach((btn) => {
      btn.addEventListener('click', () => {
        setWallpaper(btn.dataset.wallpaper);
        renderSettings();
      });
    });

    const wallpaperForm = els.stage.querySelector('[data-wallpaper-form]');
    if (wallpaperForm) {
      const msg = els.stage.querySelector('[data-wallpaper-msg]');
      const showMsg = (text, ok) => {
        if (!msg) return;
        msg.hidden = false;
        msg.textContent = text;
        msg.classList.toggle('ok', Boolean(ok));
      };
      wallpaperForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const url = wallpaperForm.querySelector('input[name="url"]')?.value?.trim() || '';
        if (!isImageUrl(url)) {
          showMsg('Enter a valid image URL (http/https).', false);
          return;
        }
        setWallpaper(url);
        showMsg('Wallpaper updated.', true);
        renderSettings();
      });
      els.stage.querySelector('[data-wallpaper-save]')?.addEventListener('click', () => {
        const url = wallpaperForm.querySelector('input[name="url"]')?.value?.trim() || '';
        if (!isImageUrl(url)) {
          showMsg('Enter a valid image URL to save.', false);
          return;
        }
        const list = loadCustomWallpapers();
        if (!list.includes(url)) list.unshift(url);
        saveCustomWallpapers(list);
        setWallpaper(url);
        showMsg('Saved and set as wallpaper.', true);
        renderSettings();
      });
    }

    els.stage.querySelectorAll('[data-wallpaper-remove]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const url = btn.dataset.wallpaperRemove;
        saveCustomWallpapers(loadCustomWallpapers().filter((u) => u !== url));
        renderSettings();
      });
    });
  }

  function renderSettings() {
    const nav = settingsNavItems();
    const cat = state.settingsCategory;

    if ((kind === 'phone') && !cat) {
      els.stage.innerHTML = `
        <div class="settings settings-phone">
          <div class="settings-phone-root">
            <h1>Settings</h1>
            <div class="settings-list">
              ${nav
                .map(
                  (item) => `
                <button type="button" data-cat="${item.id}">
                  <span class="cat-icon" style="background:${item.color}">${item.icon}</span>
                  <span class="settings-list-label">${item.label}</span>
                  <span class="settings-chevron">›</span>
                </button>`
                )
                .join('')}
            </div>
          </div>
        </div>
      `;
      els.stage.querySelectorAll('[data-cat]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.settingsCategory = btn.dataset.cat;
          renderSettings();
        });
      });
      return;
    }

    if ((kind === 'phone')) {
      els.stage.innerHTML = `
        <div class="settings settings-phone">
          <div class="settings-phone-detail">
            <button type="button" class="settings-back" data-settings-back>
              <span>‹</span> Settings
            </button>
            <section class="settings-body">${settingsBodyHtml(cat)}</section>
          </div>
        </div>
      `;
      els.stage.querySelector('[data-settings-back]')?.addEventListener('click', () => {
        state.settingsCategory = null;
        renderSettings();
      });
      bindSettingsActions();
      return;
    }

    els.stage.innerHTML = `
      <div class="settings">
        <aside class="settings-nav">
          <h1>Settings</h1>
          ${nav
            .map(
              (item) => `
            <button type="button" class="${item.id === cat ? 'active' : ''}" data-cat="${item.id}">
              <span class="cat-icon" style="background:${item.color}">${item.icon}</span>
              ${item.label}
            </button>`
            )
            .join('')}
        </aside>
        <section class="settings-body">${settingsBodyHtml(cat || 'display')}</section>
      </div>
    `;

    els.stage.querySelectorAll('[data-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.settingsCategory = btn.dataset.cat;
        renderSettings();
      });
    });
    bindSettingsActions();
  }

  function formatLockDate(date = new Date()) {
    return date.toLocaleDateString([], {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
    });
  }

  function lockNotifPreviewHtml() {
    const items = state.notifications.slice(0, 3);
    if (!items.length) return '';
    return `
      <div class="lock-notifs">
        ${items
          .map(
            (n) => `
          <div class="lock-notif">
            <div class="lock-notif-icon" style="background:${escapeAttr(n.color || '#0381fe')}">${escapeHtml((n.title || 'S').charAt(0).toUpperCase())}</div>
            <div class="lock-notif-copy">
              <strong>${escapeHtml(n.title || 'System')}</strong>
              <p>${state.notifyPreview ? escapeHtml(n.message || '') : 'Notification'}</p>
            </div>
          </div>`
          )
          .join('')}
      </div>`;
  }

  function bindLockGestures(rootEl) {
    let startY = null;
    let tracking = false;

    const begin = (y) => {
      tracking = true;
      startY = y;
    };
    const end = (y) => {
      if (!tracking || startY == null) return;
      const dy = y - startY;
      tracking = false;
      startY = null;
      if (dy < -36) {
        state.securityStep = 'enter';
        state.pin = '';
        state.securityError = '';
        state.lockShake = false;
        renderSecurity();
      }
    };

    rootEl.addEventListener(
      'touchstart',
      (e) => {
        begin(e.changedTouches[0].clientY);
      },
      { passive: true }
    );
    rootEl.addEventListener(
      'touchend',
      (e) => {
        end(e.changedTouches[0].clientY);
      },
      { passive: true }
    );

    rootEl.addEventListener('mousedown', (e) => {
      begin(e.clientY);
      const onUp = (ev) => {
        window.removeEventListener('mouseup', onUp);
        end(ev.clientY);
      };
      window.addEventListener('mouseup', onUp);
    });
  }

  function tryUnlockWithPin() {
    const saved = localStorage.getItem(sk(`pin_${state.tabletId}`)) || '';
    if (!saved || state.pin.length < 4) return false;

    if (state.pin === saved) {
      unlockDevice();
      return true;
    }

    if (state.pin.length >= saved.length) {
      state.securityError = 'Incorrect PIN';
      state.pin = '';
      state.lockShake = true;
      renderSecurity();
      setTimeout(() => {
        state.lockShake = false;
        const dots = els.security?.querySelector('.pin-dots');
        if (dots) dots.classList.remove('shake');
      }, 420);
    }
    return false;
  }

  function renderSecurity() {
    const show = state.setupRequired || state.locked;
    els.security.hidden = !show;
    els.frame.classList.toggle('device-locked', show);
    if (!show) {
      els.security.innerHTML = '';
      els.security.className = 'security-overlay';
      return;
    }

    const now = new Date();
    const wallpaperStyle = state.wallpaper ? `background-image:${cssUrl(state.wallpaper)}` : '';

    if (state.setupRequired && state.securityStep === 'intro') {
      els.security.className = 'security-overlay lock-screen';
      els.security.style.cssText = wallpaperStyle;
      els.security.innerHTML = `
        <div class="lock-scrim"></div>
        <div class="security-panel lock-setup">
          <div class="security-badge"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="3"/><path d="M8 11V7.5a4 4 0 0 1 8 0V11"/></svg></div>
          <h1>Welcome to your ${DeviceLabel}</h1>
          <p>Secure your ${deviceLabel} with a PIN or continue without protection. You can change this later in Settings.</p>
          <div class="security-actions">
            <button type="button" class="btn btn-primary" id="sec-set-pin">Set PIN</button>
            <button type="button" class="btn btn-ghost" id="sec-skip">Skip Setup</button>
          </div>
        </div>
      `;
      els.security.querySelector('#sec-set-pin').onclick = () => {
        state.securityStep = 'setup';
        state.pinMode = 'setup';
        state.pin = '';
        state.confirmPin = '';
        state.securityError = '';
        renderSecurity();
      };
      els.security.querySelector('#sec-skip').onclick = () => {
        localStorage.setItem(sk(`setup_done_${state.tabletId}`), 'true');
        state.setupRequired = false;
        renderSecurity();
      };
      return;
    }

    // Lock face — clock + notifications + swipe up
    if (state.locked && state.securityStep === 'lock') {
      els.security.className = 'security-overlay lock-screen';
      els.security.style.cssText = wallpaperStyle;
      els.security.innerHTML = `
        <div class="lock-scrim"></div>
        <div class="lock-face" data-el="lock-face">
          <div class="lock-top">
            <div class="lock-lock-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="22" height="22"><path fill="currentColor" d="M17 8h-1V6a4 4 0 0 0-8 0v2H7a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V10a2 2 0 0 0-2-2zm-7-2a2 2 0 1 1 4 0v2h-4V6zm7 14H7V10h10v10z"/></svg>
            </div>
            <h1 class="lock-time" data-el="lock-time">${clockMarkup(now)}</h1>
            <p class="lock-date" data-el="lock-date">${formatLockDate(now)}</p>
          </div>
          ${lockNotifPreviewHtml()}
          <div class="lock-bottom">
            <button type="button" class="lock-unlock-btn" data-el="lock-show-pin">Unlock</button>
            <div class="lock-hint">
              <span class="lock-chevron" aria-hidden="true">⌃</span>
              <span>Swipe up to unlock</span>
            </div>
          </div>
        </div>
      `;

      const face = els.security.querySelector('[data-el="lock-face"]');
      const showPin = () => {
        state.securityStep = 'enter';
        state.pin = '';
        state.securityError = '';
        state.lockShake = false;
        renderSecurity();
      };
      els.security.querySelector('[data-el="lock-show-pin"]')?.addEventListener('click', (e) => {
        e.stopPropagation();
        showPin();
      });
      face?.addEventListener('click', (e) => {
        if (e.target.closest('.lock-notif')) return;
        showPin();
      });
      if (face) bindLockGestures(face);
      return;
    }

    const isSetup = state.setupRequired;
    const title =
      state.pinMode === 'confirm'
        ? 'Confirm PIN'
        : isSetup
          ? 'Create a PIN'
          : 'Enter Passcode';
    const subtitle = isSetup
      ? state.pinMode === 'confirm'
        ? 'Enter the same PIN again'
        : 'Choose a 4–6 digit PIN'
      : 'Enter your PIN to unlock';
    const dots = state.pinMode === 'confirm' ? state.confirmPin : state.pin;
    const pinLen = Math.max(4, Math.min(6, (localStorage.getItem(sk(`pin_${state.tabletId}`)) || '____').length));
    const dotCount = isSetup ? 6 : pinLen;

    els.security.className = `security-overlay lock-screen${isSetup ? '' : ' lock-pin-mode'}`;
    els.security.style.cssText = wallpaperStyle;
    els.security.innerHTML = `
      <div class="lock-scrim"></div>
      <div class="lock-pin-sheet">
        ${
          !isSetup
            ? `<button type="button" class="lock-back" id="sec-back-lock" aria-label="Back">‹</button>
               <div class="lock-pin-clock">
                 <div class="lock-time lock-time-sm" data-el="lock-time">${clockMarkup(now)}</div>
               </div>`
            : ''
        }
        <div class="security-panel lock-pin-panel">
          <h1>${title}</h1>
          <p class="lock-pin-sub">${subtitle}</p>
          <div class="pin-dots${state.lockShake ? ' shake' : ''}">
            ${Array.from({ length: dotCount }, (_, i) => `<div class="pin-dot${i < dots.length ? ' filled' : ''}"></div>`).join('')}
          </div>
          <div class="security-error">${escapeHtml(state.securityError)}</div>
          <div class="pin-pad">
            ${[1, 2, 3, 4, 5, 6, 7, 8, 9, '', 0, '⌫']
              .map((key) =>
                key === ''
                  ? '<div></div>'
                  : `<button type="button" class="pin-key" data-key="${key}">${key === '⌫' ? '⌫' : key}</button>`
              )
              .join('')}
          </div>
          ${
            isSetup && state.pinMode === 'setup'
              ? '<div class="security-actions" style="margin-top:20px"><button type="button" class="btn btn-primary" id="sec-next" disabled>Next</button></div>'
              : isSetup && state.pinMode === 'confirm'
                ? '<div class="security-actions" style="margin-top:20px"><button type="button" class="btn btn-primary" id="sec-save" disabled>Save PIN</button></div>'
                : ''
          }
        </div>
      </div>
    `;

    const nextBtn = els.security.querySelector('#sec-next');
    const saveBtn = els.security.querySelector('#sec-save');
    if (nextBtn) nextBtn.disabled = state.pin.length < 4;
    if (saveBtn) saveBtn.disabled = state.confirmPin.length < 4;

    els.security.querySelector('#sec-back-lock')?.addEventListener('click', () => {
      state.securityStep = 'lock';
      state.pin = '';
      state.securityError = '';
      state.lockShake = false;
      renderSecurity();
    });

    els.security.querySelectorAll('[data-key]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.key;
        state.securityError = '';
        state.lockShake = false;
        const target = state.pinMode === 'confirm' ? 'confirmPin' : 'pin';
        if (key === '⌫') {
          state[target] = state[target].slice(0, -1);
        } else if (state[target].length < 6) {
          state[target] += key;
        }

        if (!isSetup) {
          renderSecurity();
          tryUnlockWithPin();
          return;
        }

        renderSecurity();
      });
    });

    if (nextBtn) {
      nextBtn.onclick = () => {
        if (state.pin.length < 4) {
          state.securityError = 'PIN must be at least 4 digits';
          renderSecurity();
          return;
        }
        state.pinMode = 'confirm';
        state.confirmPin = '';
        renderSecurity();
      };
    }

    if (saveBtn) {
      saveBtn.onclick = () => {
        if (state.pin !== state.confirmPin) {
          state.securityError = 'PINs do not match';
          state.confirmPin = '';
          state.lockShake = true;
          renderSecurity();
          return;
        }
        localStorage.setItem(sk(`pin_${state.tabletId}`), state.pin);
        localStorage.setItem(sk(`setup_done_${state.tabletId}`), 'true');
        state.setupRequired = false;
        state.locked = false;
        state.pin = '';
        state.confirmPin = '';
        state.securityError = '';
        renderSecurity();
        addNotification({
          title: 'Security',
          message: 'PIN enabled. Your device will lock when closed.',
          color: '#34c759',
        });
      };
    }
  }

  let notifToastTimer = null;
  let notifCloseTimer = null;
  const MAX_NOTIFICATIONS = 40;

  function updateNotifBadge() {
    if (!els.statusNotif) return;
    const count = state.notifications.length;
    if (count <= 0) {
      els.statusNotif.hidden = true;
      els.statusNotif.textContent = '';
      return;
    }
    els.statusNotif.hidden = false;
    els.statusNotif.textContent = count > 9 ? '9+' : String(count);
  }

  function hideNotifToast() {
    clearTimeout(notifToastTimer);
    notifToastTimer = null;
    if (!els.notifToast) return;
    els.notifToast.classList.remove('show');
    els.notifToast.hidden = true;
    els.notifToast.innerHTML = '';
  }

  function showNotifToast(n) {
    if (!els.notifToast || !state.open || state.locked) return;
    if (els.notifDrawer && !els.notifDrawer.hidden) return;

    const preview = state.notifyPreview
      ? escapeHtml(n.message || '')
      : 'Notification content hidden';
    els.notifToast.hidden = false;
    els.notifToast.innerHTML = `
      <div class="notif-toast-icon" style="background:${escapeAttr(n.color || '#0381fe')}">${escapeHtml((n.title || 'S').charAt(0).toUpperCase())}</div>
      <div class="notif-toast-body">
        <strong>${escapeHtml(n.title || 'System')}</strong>
        <p>${preview}</p>
      </div>`;
    // Force reflow so the enter animation plays.
    void els.notifToast.offsetWidth;
    els.notifToast.classList.add('show');

    clearTimeout(notifToastTimer);
    notifToastTimer = setTimeout(() => hideNotifToast(), 4200);
  }

  function openNotifications() {
    if (!els.notifDrawer || !state.open || state.locked || state.setupRequired) return;
    hideNotifToast();
    clearTimeout(notifCloseTimer);
    notifCloseTimer = null;
    els.notifDrawer.hidden = false;
    els.frame.classList.add('notif-open');
    renderNotifications();
    requestAnimationFrame(() => {
      els.notifDrawer.classList.add('is-open');
    });
  }

  function closeNotifications(instant) {
    if (!els.notifDrawer) return;
    els.frame.classList.remove('notif-open');
    els.notifDrawer.classList.remove('is-open');

    const finish = () => {
      els.notifDrawer.hidden = true;
      notifCloseTimer = null;
    };

    clearTimeout(notifCloseTimer);
    if (instant || state.reduceMotion || els.notifDrawer.hidden) {
      finish();
      return;
    }
    notifCloseTimer = setTimeout(finish, 280);
  }

  function renderNotifications() {
    if (!els.notifList) return;
    if (state.notifications.length === 0) {
      els.notifList.innerHTML = `<div class="notif-empty"><p>No new notifications</p></div>`;
      updateNotifBadge();
      return;
    }
    els.notifList.innerHTML = state.notifications
      .map(
        (n) => `
      <div class="notification-item" data-notif-id="${escapeAttr(String(n.id))}">
        <div class="notification-icon" style="background:${escapeAttr(n.color || '#0381fe')}">${escapeHtml((n.title || 'S').charAt(0).toUpperCase())}</div>
        <div class="notification-copy">
          <h4>${escapeHtml(n.title)}</h4>
          ${
            state.notifyPreview
              ? `<p>${escapeHtml(n.message)}</p>`
              : '<p style="opacity:0.5">Notification content hidden</p>'
          }
        </div>
        <span class="time">${escapeHtml(n.time)}</span>
        <button type="button" class="notification-dismiss" data-notif-dismiss="${escapeAttr(String(n.id))}" aria-label="Dismiss">✕</button>
      </div>`
      )
      .join('');
    updateNotifBadge();
  }

  function dismissNotification(id) {
    const nid = String(id);
    state.notifications = state.notifications.filter((n) => String(n.id) !== nid);
    if (els.notifDrawer && !els.notifDrawer.hidden) renderNotifications();
    else updateNotifBadge();
  }

  function clearNotifications() {
    state.notifications = [];
    if (els.notifDrawer && !els.notifDrawer.hidden) renderNotifications();
    else updateNotifBadge();
  }

  function addNotification(data) {
    const entry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title: (data && data.title) || 'System',
      message: (data && data.message) || '',
      time: formatClock(),
      color: (data && data.color) || '#0381fe',
    };
    state.notifications.unshift(entry);
    if (state.notifications.length > MAX_NOTIFICATIONS) {
      state.notifications.length = MAX_NOTIFICATIONS;
    }
    if (els.notifDrawer && !els.notifDrawer.hidden) renderNotifications();
    else updateNotifBadge();

    // Only surface banners on the device that is actually open.
    if (state.open) showNotifToast(entry);
  }

  // Default system apps only — everything else comes from the App Store.
  registerApp({
    id: 'settings',
    label: 'Settings',
    tint: '#6bb8c4',
    color: 'linear-gradient(135deg, #30cfd0 0%, #330867 100%)',
    edge: true,
  });

  registerApp({
    id: 'store',
    label: 'App Store',
    tint: '#5ac8fa',
    color: 'linear-gradient(135deg, #5ac8fa 0%, #007aff 100%)',
    edge: true,
  });

  registerApp({
    id: 'maps',
    label: 'Maps',
    tint: '#5b9cff',
    color: 'linear-gradient(135deg, #4facfe 0%, #00f2fe 100%)',
    edge: true,
  });

  commonMeta.forEach((app) => registerApp(app));

  // Built-ins stay registered; home layout / homeHidden control what's visible.
  Array.from(apps.keys()).forEach((id) => {
    if (!BUILTIN_IDS.has(id)) unregisterApp(id);
  });
  homeLayout = homeLayout
    .map((slot) => {
      if (slot == null) return null;
      if (typeof slot === 'string') return BUILTIN_IDS.has(slot) ? slot : null;
      if (slot.type === 'folder') {
        const kept = (slot.apps || []).filter((id) => BUILTIN_IDS.has(id));
        return kept.length ? { ...slot, apps: kept } : null;
      }
      return null;
    });
  saveHomeLayout(homeLayout);
  try {
    const storeKey = kind === 'phone' ? 'phone_store_installed_v1' : 'tablet_store_installed_v1';
    const raw = localStorage.getItem(storeKey);
    const parsed = raw ? JSON.parse(raw) : [];
    if (Array.isArray(parsed)) {
      localStorage.setItem(storeKey, JSON.stringify(parsed.filter((id) => BUILTIN_IDS.has(id))));
    }
  } catch {
    /* ignore */
  }

  if (store?.bindShell) {
    store.bindShell({
      renderGlyph: (app) => renderAppGlyph({ glyph: app.glyph || app.id, label: app.label, id: app.id }),
      install: (app) => {
        if (!app?.id || !BUILTIN_IDS.has(app.id)) return;
        homeHidden.delete(app.id);
        saveHomeHidden();
        registerApp(app);
        // Force a layout pass so the app is placed on Home again.
        getHomeLayout();
        if (!state.currentApp) renderHome();
      },
      uninstall: (id) => {
        if (BUILTIN_IDS.has(id)) {
          removeAppFromHome(id);
          return;
        }
        unregisterApp(id);
      },
      removeFromHome: (id) => removeAppFromHome(id),
      openApp: (id) => openApp(id),
      isInstalled: (id) => apps.has(id),
      isOnHome: (id) => isAppOnHome(id),
      isProtected: (id) => BUILTIN_IDS.has(id),
    });
    store.restoreInstalled?.();
  }

  els.navHome.addEventListener('click', goHome);
  els.navBack.addEventListener('click', goBack);
  els.navRecents.addEventListener('click', openRecents);
  els.edgeHandle.addEventListener('click', () => {
    els.edgePanel.hidden = !els.edgePanel.hidden;
    if (!els.edgePanel.hidden) renderEdge();
  });
  if (els.notifClose) els.notifClose.addEventListener('click', () => closeNotifications());
  if (els.notifBackdrop) els.notifBackdrop.addEventListener('click', () => closeNotifications());
  if (els.notifClear) {
    els.notifClear.addEventListener('click', () => {
      clearNotifications();
    });
  }
  if (els.notifList) {
    els.notifList.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-notif-dismiss]');
      if (!btn) return;
      e.preventDefault();
      e.stopPropagation();
      dismissNotification(btn.getAttribute('data-notif-dismiss'));
    });
  }
  if (els.notifToast) {
    els.notifToast.addEventListener('click', () => {
      hideNotifToast();
      openNotifications();
    });
  }

  (function setupNotifGestures() {
    let startY = null;
    let startX = null;
    let tracking = false;
    let mode = null; // 'open' | 'close'
    let moved = false;

    function onStart(clientX, clientY, target) {
      const drawerOpen = els.notifDrawer && !els.notifDrawer.hidden;
      const fromGesture = Boolean(target.closest('[data-el="notif-gesture"]'));
      const fromStatus = Boolean(target.closest('[data-el="status-bar"]'));
      const fromHandle = Boolean(target.closest('.notif-handle'));
      const fromHeader = Boolean(target.closest('.notif-header'));
      const fromList = Boolean(target.closest('[data-el="notif-list"]'));

      if (!drawerOpen && (fromGesture || fromStatus)) {
        mode = 'open';
      } else if (drawerOpen && (fromHandle || fromHeader || fromStatus || fromGesture) && !fromList) {
        mode = 'close';
      } else {
        return;
      }

      tracking = true;
      moved = false;
      startX = clientX;
      startY = clientY;
    }

    function onMove(clientX, clientY) {
      if (!tracking || startY == null) return;
      if (Math.abs(clientY - startY) > 8 || Math.abs(clientX - startX) > 8) moved = true;
    }

    function onEnd(clientX, clientY) {
      if (!tracking || startY == null) return;
      const dy = clientY - startY;
      const dx = clientX - startX;
      const activeMode = mode;
      const wasMoved = moved;
      tracking = false;
      startY = null;
      startX = null;
      mode = null;
      moved = false;

      // Tap the top strip to open/close when there wasn't a real swipe.
      if (!wasMoved || (Math.abs(dy) < 12 && Math.abs(dx) < 12)) {
        if (activeMode === 'open') openNotifications();
        else if (activeMode === 'close') closeNotifications();
        return;
      }

      if (Math.abs(dy) < 28 || Math.abs(dy) < Math.abs(dx)) return;

      if (activeMode === 'open' && dy > 0) {
        openNotifications();
      } else if (activeMode === 'close' && dy < 0) {
        closeNotifications();
      }
    }

    const bind = (el) => {
      if (!el) return;
      el.addEventListener(
        'touchstart',
        (e) => {
          const tch = e.changedTouches[0];
          onStart(tch.clientX, tch.clientY, e.target);
        },
        { passive: true }
      );
      el.addEventListener(
        'touchmove',
        (e) => {
          const tch = e.changedTouches[0];
          onMove(tch.clientX, tch.clientY);
        },
        { passive: true }
      );
      el.addEventListener(
        'touchend',
        (e) => {
          const tch = e.changedTouches[0];
          onEnd(tch.clientX, tch.clientY);
        },
        { passive: true }
      );

      let mouseDown = false;
      el.addEventListener('mousedown', (e) => {
        mouseDown = true;
        onStart(e.clientX, e.clientY, e.target);
      });
      window.addEventListener('mousemove', (e) => {
        if (!mouseDown) return;
        onMove(e.clientX, e.clientY);
      });
      window.addEventListener('mouseup', (e) => {
        if (!mouseDown) return;
        mouseDown = false;
        onEnd(e.clientX, e.clientY);
      });
    };

    bind(els.notifGesture);
    bind(els.statusBar);
    bind(els.notifDrawer);
  })();

  (function setupNavGestures() {
    let startY = null;
    let startX = null;
    let tracking = false;

    function onStart(clientX, clientY, target) {
      const fromGesture = Boolean(target.closest('[data-el="nav-gesture"]'));
      const fromNav = Boolean(target.closest('[data-el="nav-bar"]'));
      if (!fromGesture && !fromNav) return;
      tracking = true;
      startX = clientX;
      startY = clientY;
    }

    function onEnd(clientX, clientY) {
      if (!tracking || startY == null) return;
      const dy = clientY - startY;
      const dx = clientX - startX;
      tracking = false;
      startY = null;
      startX = null;

      if (Math.abs(dy) < 28 || Math.abs(dy) < Math.abs(dx)) return;

      if (dy < 0) {
        showNavTemporarily(5000);
      } else if (dy > 0 && state.currentApp && state.currentApp !== '__recents__') {
        setNavHidden(true);
      }
    }

    const bind = (el) => {
      if (!el) return;
      el.addEventListener(
        'touchstart',
        (e) => {
          const tch = e.changedTouches[0];
          onStart(tch.clientX, tch.clientY, e.target);
        },
        { passive: true }
      );
      el.addEventListener(
        'touchend',
        (e) => {
          const tch = e.changedTouches[0];
          onEnd(tch.clientX, tch.clientY);
        },
        { passive: true }
      );

      let mouseDown = false;
      el.addEventListener('mousedown', (e) => {
        mouseDown = true;
        onStart(e.clientX, e.clientY, e.target);
      });
      window.addEventListener('mouseup', (e) => {
        if (!mouseDown) return;
        mouseDown = false;
        onEnd(e.clientX, e.clientY);
      });
    };

    bind(els.navGesture);
    bind(els.navBar);
  })();

  // ── Owner (Settings → About) ──
  let owner = null;
  function formatPhoneNumber(n) {
    const d = String(n || '').replace(/\D/g, '');
    return d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : d;
  }
  nuiFetch('rpc', { name: 'me', args: {} }).then((m) => { if (m && m.number !== undefined) owner = m; });

  // ── Closing with the keyboard ──
  // In game the phone key doesn't reach the game while the device has focus, so the page closes it:
  // Escape, or the phone key (sent by the client when it opens). Not while typing in a field.
  let closeKey = null;
  window.addEventListener('keydown', (e) => {
    if (!state.open || isBrowserPreview) return;
    const t = e.target;
    const typing = t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable);
    if (e.key === 'Escape' || (!typing && closeKey && e.key.toLowerCase() === closeKey)) {
      e.preventDefault();
      requestClose();
    }
  });

  // ── Moving the device ──
  // Drag the bar above it; double-click the bar to put it back. The spot is saved per character.
  const wrap = els.frame.closest('.device-wrap');
  const handle = document.createElement('div');
  handle.className = 'device-handle';
  handle.title = 'Drag to move · double-click to reset';
  if (wrap) wrap.insertBefore(handle, els.frame);
  const POS_KEY = sk('position_v1');

  function defaultPosition(w, h) {
    // phone: bottom right, like holding it; tablet: centred
    return kind === 'phone'
      ? { x: window.innerWidth - w - 48, y: window.innerHeight - h - 24 }
      : { x: (window.innerWidth - w) / 2, y: (window.innerHeight - h) / 2 };
  }

  function placeDevice(pos) {
    if (!wrap || isBrowserPreview) return null;
    const w = wrap.offsetWidth;
    const h = wrap.offsetHeight;
    if (!w || !h) return null;
    let p = pos;
    if (!p) {
      try { p = JSON.parse(localStorage.getItem(POS_KEY) || 'null'); } catch { p = null; }
    }
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) p = defaultPosition(w, h);
    // keep it on screen (the saved spot may be from a bigger resolution)
    const x = Math.round(Math.min(Math.max(0, p.x), Math.max(0, window.innerWidth - w)));
    const y = Math.round(Math.min(Math.max(0, p.y), Math.max(0, window.innerHeight - h)));
    Object.assign(wrap.style, { position: 'fixed', left: `${x}px`, top: `${y}px`, margin: '0' });
    return { x, y };
  }

  handle.addEventListener('pointerdown', (e) => {
    if (isBrowserPreview || !wrap || e.button !== 0) return;
    e.preventDefault();
    handle.setPointerCapture(e.pointerId);
    handle.classList.add('dragging');
    const r = wrap.getBoundingClientRect();
    const dx = e.clientX - r.left;
    const dy = e.clientY - r.top;
    let last = null;
    const move = (ev) => { last = placeDevice({ x: ev.clientX - dx, y: ev.clientY - dy }) || last; };
    const up = () => {
      handle.classList.remove('dragging');
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
      handle.removeEventListener('pointercancel', up);
      if (last) localStorage.setItem(POS_KEY, JSON.stringify(last));
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
    handle.addEventListener('pointercancel', up);
  });

  handle.addEventListener('dblclick', () => {
    localStorage.removeItem(POS_KEY);
    if (wrap) placeDevice(defaultPosition(wrap.offsetWidth, wrap.offsetHeight));
  });

  window.addEventListener('resize', () => { if (state.open) placeDevice(); });

  if (listenNui) {
    window.addEventListener('message', (event) => {
      const { action, data } = event.data || {};
      if (action === 'openTablet' && nuiDevice === 'tablet') openDevice(data || {});
      else if (action === 'closeTablet' && nuiDevice === 'tablet') closeDevice();
      else if (action === 'openPhone' && nuiDevice === 'phone') openDevice(data || {});
      else if (action === 'closePhone' && nuiDevice === 'phone') closeDevice();
      else if (action === 'sendNotification') {
        // Queue on every shell; toast only shows when that device is open.
        addNotification(data || {});
      }
      else if (['text', 'incomingCall', 'callStarted', 'callEnded', 'newPost', 'world', 'contactOffer'].includes(action)) {
        // live data from the server, for the apps (calls, texts, feeds, weather)
        if (commonApps?.onEvent) commonApps.onEvent(action, data || {});
        if (action === 'incomingCall' && state.open && commonApps?.has?.('phone')) openApp('phone');
      }
      else if (action === 'hideForPhoto') els.frame.style.visibility = 'hidden';
      else if (action === 'showAfterPhoto') els.frame.style.visibility = '';
      else if (action === 'updatePlayerPos') {
        if (maps?.setPlayerPosition) maps.setPlayerPosition(data || {});
      }
      else if (action === 'registerApp') registerApp(data);
      else if (action === 'unregisterApp') unregisterApp(data && data.id);
      else if (action === 'registerApps') (data && data.apps ? data.apps : []).forEach(registerApp);
    });
  }

  updateClock();
  setInterval(updateClock, 1000);
  if (notifyReady) nuiFetch('uiReady');

  if (options.autoOpen) {
    openDevice({ id: state.tabletId });
    if (isBrowserPreview && commonApps?.setPlayerProfile) {
      commonApps.setPlayerProfile({ name: 'you', verified: true, canVerify: true });
    }
  }

  return {
    open: openDevice,
    close: closeDevice,
    registerApp,
    unregisterApp,
    openApp,
    sendNotification: addNotification,
    nuiFetch,
    isOpen: () => state.open,
  };
};


// Shells start once this character's saved data has loaded (vstore.js)
(window.VStore?.ready || Promise.resolve()).then(() => {
  const isBrowserPreview = !window.invokeNative;
  if (isBrowserPreview) {
    document.body.classList.add('browser-preview');
    window.GetParentResourceName = () => 'vanta-phone';
  }

  const createMaps =
    typeof window.createMapsApp === 'function' ? window.createMapsApp : () => null;

  const createStore =
    typeof window.createStoreApp === 'function' ? window.createStoreApp : () => null;

  const createCommon =
    typeof window.createCommonApps === 'function' ? window.createCommonApps : () => null;

  const tabletRoot = document.getElementById('tablet');
  const phoneRoot = document.getElementById('phone');

  const tabletHooks = { shell: null };

  const tabletMaps = createMaps({ styleKey: 'tablet_maps_style' });
  const tabletStore = createStore({ storageKey: 'tablet_store_installed_v1', deviceKind: 'tablet' });

  const tabletCommon = createCommon
    ? createCommon({
        storagePrefix: 'tablet_',
        onNotify: (data) => tabletHooks.shell?.sendNotification?.(data),
        onOpenApp: (id) => tabletHooks.shell?.openApp?.(id),
        nuiFetch: (event, data) =>
          tabletHooks.shell?.nuiFetch?.(event, data) ?? Promise.resolve(null),
      })
    : null;

  window.TabletShell = createDeviceShell({
    root: tabletRoot,
    kind: 'tablet',
    nuiDevice: 'tablet',
    storagePrefix: 'tablet_',
    serial: isBrowserPreview ? 'GT-PREVIEW-0001' : 'GT-0000-0000',
    maps: tabletMaps,
    store: tabletStore,
    commonApps: tabletCommon,
    listenNui: true,
    notifyReady: true,
    autoOpen: isBrowserPreview,
  });
  tabletHooks.shell = window.TabletShell;

  if (phoneRoot) {
    const phoneHooks = { shell: null };
    const phoneMaps = createMaps({ styleKey: 'phone_maps_style' });
    const phoneStore = createStore({ storageKey: 'phone_store_installed_v1', deviceKind: 'phone' });

    const phoneCommon = createCommon
      ? createCommon({
          storagePrefix: 'phone_',
          onNotify: (data) => phoneHooks.shell?.sendNotification?.(data),
          onOpenApp: (id) => phoneHooks.shell?.openApp?.(id),
          nuiFetch: (event, data) =>
            phoneHooks.shell?.nuiFetch?.(event, data) ?? Promise.resolve(null),
        })
      : null;

    window.PhoneShell = createDeviceShell({
      root: phoneRoot,
      kind: 'phone',
      nuiDevice: 'phone',
      storagePrefix: 'phone_',
      serial: isBrowserPreview ? 'PH-PREVIEW-0001' : 'PH-0000-0000',
      maps: phoneMaps,
      store: phoneStore,
      commonApps: phoneCommon,
      listenNui: true,
      notifyReady: false,
      autoOpen: isBrowserPreview,
    });
    phoneHooks.shell = window.PhoneShell;
  }
});
