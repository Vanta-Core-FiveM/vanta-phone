window.createStoreApp = function createStoreApp(options = {}) {
  const STORAGE_KEY = options.storageKey || 'tablet_store_installed_v1';
  const deviceKind = options.deviceKind || 'tablet';

  // Only the four system apps — nothing else is installable.
  const CATALOG = [
    {
      id: 'maps',
      label: 'Maps',
      category: 'Navigation',
      blurb: 'Navigate Los Santos with live GPS and satellite view.',
      tint: '#5b9cff',
      color: 'linear-gradient(135deg, #4facfe 0%, #00f2fe 100%)',
      rating: 4.8,
      size: '64 MB',
      age: '4+',
      developer: 'Dynasty 8',
      featured: true,
      editors: true,
      system: true,
    },
    {
      id: 'store',
      label: 'App Store',
      category: 'Utilities',
      blurb: 'Discover and install apps for your device.',
      tint: '#5ac8fa',
      color: 'linear-gradient(135deg, #5ac8fa 0%, #007aff 100%)',
      rating: 5.0,
      size: '36 MB',
      age: '4+',
      developer: 'Device OS',
      system: true,
    },
    {
      id: 'settings',
      label: 'Settings',
      category: 'Utilities',
      blurb: 'Wallpaper, security, display, and system preferences.',
      tint: '#6bb8c4',
      color: 'linear-gradient(135deg, #30cfd0 0%, #330867 100%)',
      rating: 4.7,
      size: '15 MB',
      age: '4+',
      developer: 'Device OS',
      system: true,
    },
  ];

  const CATEGORIES = ['All', 'Navigation', 'Entertainment', 'Utilities'];

  let root = null;
  let api = null;
  let query = '';
  let category = 'All';
  let selectedId = null;
  let busyId = null;
  let installProgress = 0;
  let tab = 'today'; // today | apps | search

  function loadInstalled() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((id) => typeof id === 'string') : [];
    } catch {
      return [];
    }
  }

  function saveInstalled(ids) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
  }

  function catalogById(id) {
    return CATALOG.find((app) => app.id === id) || null;
  }

  function visibleCatalog() {
    return CATALOG.filter((app) => !(app.phoneOnly && deviceKind === 'tablet'));
  }

  function isInstalled(id) {
    if (api?.isInstalled) return api.isInstalled(id);
    return loadInstalled().includes(id);
  }

  function isProtected(id) {
    const app = catalogById(id);
    return Boolean(api?.isProtected?.(id) || app?.system);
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

  function stars(rating) {
    const full = Math.round(Number(rating) || 0);
    return '★★★★★'.slice(0, full) + '☆☆☆☆☆'.slice(full);
  }

  function isOnHome(id) {
    if (api?.isOnHome) return api.isOnHome(id);
    return isInstalled(id);
  }

  function actionButton(app, wide) {
    const onHome = isOnHome(app.id);
    const installed = isInstalled(app.id) || app.system;
    const busy = busyId === app.id;
    let action = 'get';
    let label = 'Get';
    let openClass = '';
    if (busy) {
      label = `${Math.round(installProgress)}%`;
    } else if (onHome) {
      action = 'open';
      label = 'Open';
      openClass = 'store-btn--open';
    } else if (installed || app.system) {
      action = 'add';
      label = 'Add';
    }
    return `
      <button type="button"
        class="store-btn ${openClass} ${wide ? 'store-btn--wide' : ''} ${busy ? 'store-btn--busy' : ''}"
        data-store-action="${action}"
        data-store-id="${escapeAttr(app.id)}"
        ${busy ? 'disabled' : ''}>
        ${label}
      </button>`;
  }

  function appIcon(app, large) {
    const glyph = api?.renderGlyph ? api.renderGlyph(app) : '';
    return `<div class="store-icon${large ? ' store-icon--lg' : ''}" style="background:${escapeAttr(app.color || app.tint || '#555')}">${glyph}</div>`;
  }

  function detailHtml(app) {
    if (!app) return '';
    const installed = isInstalled(app.id) || app.system;
    const onHome = isOnHome(app.id);
    return `
      <div class="store-app store-app--detail">
        <header class="store-top store-top--detail">
          <button type="button" class="store-back" data-store="back">‹ App Store</button>
        </header>
        <div class="store-body">
          <div class="store-detail">
            <div class="store-detail-hero">
              ${appIcon(app, true)}
              <div class="store-detail-head">
                <h2>${escapeHtml(app.label)}</h2>
                <p>${escapeHtml(app.developer || '')}</p>
                ${actionButton(app, true)}
              </div>
            </div>
            <p class="store-detail-blurb">${escapeHtml(app.blurb || '')}</p>
            <div class="store-detail-meta">
              <div><strong>${escapeHtml(String(app.rating || '—'))}</strong><span>Rating</span></div>
              <div><strong>${escapeHtml(app.age || '4+')}</strong><span>Age</span></div>
              <div><strong>${escapeHtml(app.size || '—')}</strong><span>Size</span></div>
              <div><strong>${onHome ? 'Home' : installed ? 'Off Home' : 'No'}</strong><span>Status</span></div>
            </div>
            ${
              onHome
                ? `<button type="button" class="store-btn store-btn--wide store-btn--remove" data-store-action="remove" data-store-id="${escapeAttr(app.id)}">Remove from Home</button>`
                : ''
            }
          </div>
        </div>
      </div>`;
  }

  function rowHtml(app) {
    return `
      <article class="store-row" data-store-open="${escapeAttr(app.id)}">
        <div class="store-row-main">
          ${appIcon(app)}
          <div class="store-row-copy">
            <strong>${escapeHtml(app.label)}</strong>
            <span>${escapeHtml(app.blurb || '')}</span>
            <small class="store-rating">${escapeHtml(stars(app.rating))} · ${escapeHtml(app.category || '')}</small>
          </div>
        </div>
        <div class="store-row-actions">${actionButton(app)}</div>
      </article>`;
  }

  function filteredApps() {
    let list = visibleCatalog();
    if (category !== 'All') list = list.filter((a) => a.category === category);
    if (query.trim()) {
      const q = query.trim().toLowerCase();
      list = list.filter(
        (a) =>
          a.label.toLowerCase().includes(q) ||
          (a.blurb || '').toLowerCase().includes(q) ||
          (a.category || '').toLowerCase().includes(q)
      );
    }
    return list;
  }

  function shellHtml() {
    if (selectedId) {
      return detailHtml(catalogById(selectedId));
    }

    const featured = visibleCatalog().filter((a) => a.featured);
    const list = filteredApps();

    return `
      <div class="store-app">
        <header class="store-top">
          <div class="store-heading">
            <p class="store-kicker">Apps</p>
            <h1>App Store</h1>
          </div>
          <nav class="store-tabs" aria-label="App Store sections">
            <button type="button" class="${tab === 'today' ? 'active' : ''}" data-store-tab="today">Today</button>
            <button type="button" class="${tab === 'apps' ? 'active' : ''}" data-store-tab="apps">Apps</button>
            <button type="button" class="${tab === 'search' ? 'active' : ''}" data-store-tab="search">Search</button>
          </nav>
        </header>
        <div class="store-toolbar">
          ${
            tab === 'search'
              ? `<div class="store-search store-search--lg">
                  <input type="search" data-store="search" placeholder="Games, apps, and more" value="${escapeAttr(query)}" />
                </div>`
              : ''
          }
          ${
            tab === 'apps'
              ? `<div class="store-cats">
                  ${CATEGORIES.map(
                    (c) =>
                      `<button type="button" class="${category === c ? 'active' : ''}" data-store-cat="${escapeAttr(c)}">${escapeHtml(c)}</button>`
                  ).join('')}
                </div>`
              : ''
          }
        </div>
        <div class="store-body">
          ${
            tab === 'today'
              ? `<section class="store-section">
                  <div class="store-section-head">
                    <h3>On Your Device</h3>
                    <span>${featured.length} featured</span>
                  </div>
                  <div class="store-list">${featured.map(rowHtml).join('')}</div>
                </section>
                <section class="store-section">
                  <div class="store-section-head">
                    <h3>All Apps</h3>
                  </div>
                  <div class="store-list">${visibleCatalog().map(rowHtml).join('')}</div>
                </section>`
              : `<div class="store-list">${
                  list.length ? list.map(rowHtml).join('') : `<div class="store-empty">No apps found</div>`
                }</div>`
          }
        </div>
      </div>`;
  }

  function startInstall(id) {
    const app = catalogById(id);
    if (!app) return;
    if (app.system || isInstalled(id)) {
      api?.install?.(app);
      paint();
      return;
    }
  }

  function paint() {
    if (!root) return;
    root.innerHTML = shellHtml();
    bind();
  }

  function bind() {
    root.querySelectorAll('[data-store-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        tab = btn.dataset.storeTab;
        selectedId = null;
        paint();
      });
    });
    root.querySelectorAll('[data-store-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        category = btn.dataset.storeCat;
        paint();
      });
    });
    root.querySelector('[data-store="search"]')?.addEventListener('input', (e) => {
      query = e.target.value;
      paint();
      const input = root.querySelector('[data-store="search"]');
      if (input) {
        input.focus();
        input.setSelectionRange(input.value.length, input.value.length);
      }
    });
    root.querySelector('[data-store="back"]')?.addEventListener('click', () => {
      selectedId = null;
      paint();
    });
    root.querySelectorAll('[data-store-open]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        if (e.target.closest('[data-store-action]')) return;
        selectedId = btn.dataset.storeOpen;
        paint();
      });
    });
    root.querySelectorAll('[data-store-action]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = btn.dataset.storeId;
        const action = btn.dataset.storeAction;
        if (action === 'open') api?.openApp?.(id);
        else if (action === 'get' || action === 'add') startInstall(id);
        else if (action === 'remove') {
          if (api?.removeFromHome) api.removeFromHome(id);
          else if (!isProtected(id)) {
            saveInstalled(loadInstalled().filter((x) => x !== id));
            api?.uninstall?.(id);
          }
          paint();
        }
      });
    });
  }

  function bindShell(nextApi) {
    api = nextApi || null;
  }

  function restoreInstalled() {
    // Catalog is system-only; nothing to restore onto the home screen.
  }

  function render(container) {
    root = container;
    paint();
  }

  function unmount() {
    root = null;
    selectedId = null;
    busyId = null;
    installProgress = 0;
  }

  return {
    render,
    unmount,
    bindShell,
    restoreInstalled,
    getCatalog: () => CATALOG.slice(),
  };
};
