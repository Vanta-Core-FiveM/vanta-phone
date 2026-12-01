window.createMapsApp = function createMapsApp(options = {}) {
  const STYLE_KEY = options.styleKey || 'tablet_maps_style';
  const POSTALS_KEY = options.postalsKey || 'tablet_maps_postals';
  const isBrowserPreview = !window.invokeNative;

  // Satellite imagery: Oulsen high-res sat (nogrid) from https://github.com/Oulsen/oulsen_satmap
  const STYLES = [
    { id: 'satellite', label: 'Oulsen', bg: '#0a1a2e', file: 'img/maps/satellite.jpg' },
    { id: 'game', label: 'Game', bg: '#2a363c', file: 'img/maps/game.jpg' },
    { id: 'atlas', label: 'Atlas', bg: '#3a9bb8', file: 'img/maps/atlas.jpg' },
  ];

  // Game world corners (x, y). Leaflet latlng is [y, x].
  const TOP_LEFT = { x: -4140, y: 8400 };
  const BOTTOM_RIGHT = { x: 4860, y: -5100 };
  const POSTAL_LABEL_MIN_ZOOM = -0.5;

  const POIS = [
    { name: 'Legion Square', x: 195.17, y: -933.0, kind: 'landmark' },
    { name: 'Mission Row PD', x: 428.23, y: -984.28, kind: 'service' },
    { name: 'Pillbox Hospital', x: 298.6, y: -584.5, kind: 'service' },
    { name: 'LSIA', x: -1037.8, y: -2738.0, kind: 'travel' },
    { name: 'Sandy Shores', x: 1848.7, y: 3689.9, kind: 'landmark' },
    { name: 'Paleto Bay', x: -275.5, y: 6225.8, kind: 'landmark' },
    { name: 'Casino', x: 925.3, y: 46.2, kind: 'leisure' },
    { name: 'Maze Bank Arena', x: -250.5, y: -2030.0, kind: 'leisure' },
    { name: 'Del Perro Pier', x: -1850.1, y: -1231.7, kind: 'leisure' },
    { name: 'Mount Chiliad', x: 501.8, y: 5604.2, kind: 'landmark' },
  ];

  const KIND_LABEL = {
    landmark: 'Landmark',
    service: 'Service',
    travel: 'Travel',
    leisure: 'Leisure',
    postal: 'Postal',
  };

  let root = null;
  let map = null;
  let imageLayer = null;
  let playerMarker = null;
  let poiLayer = null;
  let postalLayer = null;
  let highlightMarker = null;
  let followPlayer = false;
  let showPostals = localStorage.getItem(POSTALS_KEY) === '1';
  let styleId = localStorage.getItem(STYLE_KEY) || 'satellite';
  if (!STYLES.some((s) => s.id === styleId)) styleId = 'satellite';
  let playerPos = null;
  let searchQuery = '';
  let worldBounds = null;
  let postals = [];
  let postalsReady = null;

  function ensureLeaflet() {
    return new Promise((resolve, reject) => {
      if (window.L) {
        resolve(window.L);
        return;
      }
      if (!document.getElementById('leaflet-css')) {
        const link = document.createElement('link');
        link.id = 'leaflet-css';
        link.rel = 'stylesheet';
        link.href = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css';
        document.head.appendChild(link);
      }
      const existing = document.getElementById('leaflet-js');
      if (existing) {
        existing.addEventListener('load', () => resolve(window.L));
        existing.addEventListener('error', () => reject(new Error('Failed to load Leaflet')));
        return;
      }
      const script = document.createElement('script');
      script.id = 'leaflet-js';
      script.src = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js';
      script.onload = () => resolve(window.L);
      script.onerror = () => reject(new Error('Failed to load Leaflet'));
      document.head.appendChild(script);
    });
  }

  function gameToLatLng(x, y) {
    return window.L.latLng(y, x);
  }

  function currentStyle() {
    return STYLES.find((s) => s.id === styleId) || STYLES[0];
  }

  function mapImageUrl(file) {
    try {
      return new URL(file, window.location.href).href;
    } catch {
      return file;
    }
  }

  function postalsUrl() {
    try {
      return new URL('data/oulsen_satmap_postals.json', window.location.href).href;
    } catch {
      return 'data/oulsen_satmap_postals.json';
    }
  }

  function loadPostals() {
    if (postalsReady) return postalsReady;
    postalsReady = fetch(postalsUrl())
      .then((r) => {
        if (!r.ok) throw new Error('postals ' + r.status);
        return r.json();
      })
      .then((data) => {
        postals = Array.isArray(data)
          ? data
              .map((p) => ({
                code: String(p.code || '').padStart(3, '0'),
                x: Number(p.x),
                y: Number(p.y),
              }))
              .filter((p) => p.code && Number.isFinite(p.x) && Number.isFinite(p.y))
          : [];
        return postals;
      })
      .catch((err) => {
        console.warn('[maps] Failed to load Oulsen postals', err);
        postals = [];
        return postals;
      });
    return postalsReady;
  }

  function nearestPostal(x, y) {
    if (!postals.length) return null;
    let best = null;
    let bestD = Infinity;
    for (let i = 0; i < postals.length; i++) {
      const p = postals[i];
      const dx = p.x - x;
      const dy = p.y - y;
      const d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return best;
  }

  function playerIcon(L) {
    return L.divIcon({
      className: 'maps-player-icon',
      html: `
        <div class="maps-player-marker">
          <span class="maps-player-pulse"></span>
          <span class="maps-player-dot">
            <span class="maps-player-chevron"></span>
          </span>
        </div>
      `,
      iconSize: [36, 36],
      iconAnchor: [18, 18],
    });
  }

  function poiIcon(L, kind) {
    return L.divIcon({
      className: `maps-poi-icon maps-poi-${kind || 'landmark'}`,
      html: `
        <div class="maps-poi-pin">
          <span class="maps-poi-head"></span>
          <span class="maps-poi-stem"></span>
        </div>
      `,
      iconSize: [22, 28],
      iconAnchor: [11, 28],
    });
  }

  function postalIcon(L, code, active) {
    return L.divIcon({
      className: `maps-postal-icon${active ? ' is-active' : ''}`,
      html: `<span class="maps-postal-label">${escapeHtml(code)}</span>`,
      iconSize: [34, 18],
      iconAnchor: [17, 9],
    });
  }

  function createPostalCanvasLayer(L) {
    return L.GridLayer.extend({
      createTile(coords) {
        const tile = document.createElement('canvas');
        const size = this.getTileSize();
        tile.width = size.x;
        tile.height = size.y;
        const ctx = tile.getContext('2d');
        if (!ctx || !map || !showPostals || map.getZoom() < POSTAL_LABEL_MIN_ZOOM) return tile;

        const nw = map.unproject(coords.scaleBy(size), coords.z);
        const se = map.unproject(coords.add([1, 1]).scaleBy(size), coords.z);
        const minX = Math.min(nw.lng, se.lng);
        const maxX = Math.max(nw.lng, se.lng);
        const minY = Math.min(nw.lat, se.lat);
        const maxY = Math.max(nw.lat, se.lat);
        const pad = 120;

        ctx.font = '600 11px "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        for (let i = 0; i < postals.length; i++) {
          const p = postals[i];
          if (p.x < minX - pad || p.x > maxX + pad || p.y < minY - pad || p.y > maxY + pad) continue;
          const pt = map.project(gameToLatLng(p.x, p.y), coords.z);
          const origin = coords.scaleBy(size);
          const x = pt.x - origin.x;
          const y = pt.y - origin.y;
          const tw = ctx.measureText(p.code).width + 10;
          const th = 16;
          ctx.fillStyle = 'rgba(8, 14, 22, 0.72)';
          ctx.strokeStyle = 'rgba(255, 214, 102, 0.85)';
          ctx.lineWidth = 1;
          roundRect(ctx, x - tw / 2, y - th / 2, tw, th, 4);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#ffe6a3';
          ctx.fillText(p.code, x, y + 0.5);
        }
        return tile;
      },
    });
  }

  function roundRect(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function shellHtml() {
    const style = currentStyle();
    return `
      <div class="maps-app">
        <div class="maps-vignette" aria-hidden="true"></div>
        <div class="maps-toolbar">
          <div class="maps-search">
            <span class="maps-search-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">
                <circle cx="11" cy="11" r="6.5"/>
                <path d="M16.5 16.5L21 21"/>
              </svg>
            </span>
            <input type="search" data-maps="search" placeholder="Search postals or places…" value="${escapeAttr(searchQuery)}" />
          </div>
          <div class="maps-styles" role="tablist" aria-label="Map style">
            ${STYLES.map(
              (s) =>
                `<button type="button" role="tab" aria-selected="${s.id === style.id}" class="${s.id === style.id ? 'active' : ''}" data-maps-style="${s.id}">${s.label}</button>`
            ).join('')}
          </div>
          <div class="maps-actions">
            <button type="button" class="${showPostals ? 'active' : ''}" data-maps="postals" title="Highlight postals" aria-label="Highlight postals" aria-pressed="${showPostals}">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M4 7h16M4 12h10M4 17h7"/>
                <circle cx="18" cy="17" r="3"/>
              </svg>
            </button>
            <button type="button" class="${followPlayer ? 'active' : ''}" data-maps="locate" title="Follow my location" aria-label="Follow my location">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="12" cy="12" r="3"/>
                <path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>
                <circle cx="12" cy="12" r="8"/>
              </svg>
            </button>
            <button type="button" data-maps="fit" title="Show full map" aria-label="Show full map">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>
              </svg>
            </button>
          </div>
        </div>
        <div class="maps-canvas" data-maps="canvas"></div>
        <aside class="maps-side" data-maps="side" hidden></aside>
        <div class="maps-hud">
          <span class="maps-hud-dot" data-maps="gps-dot" aria-hidden="true"></span>
          <div class="maps-hud-meta">
            <span class="maps-hud-label">GPS · Oulsen</span>
            <span data-maps="coords">Waiting…</span>
            <span class="maps-hud-postal" data-maps="postal">Postal —</span>
          </div>
        </div>
      </div>
    `;
  }

  function escapeAttr(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;');
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function updateCoordsLabel() {
    if (!root) return;
    const el = root.querySelector('[data-maps="coords"]');
    const postalEl = root.querySelector('[data-maps="postal"]');
    const dot = root.querySelector('[data-maps="gps-dot"]');
    if (!el) return;
    if (!playerPos) {
      el.textContent = isBrowserPreview ? 'Preview · Legion Square' : 'Waiting for signal…';
      if (postalEl) postalEl.textContent = 'Postal —';
      dot?.classList.remove('live');
      return;
    }
    el.textContent = `${playerPos.x.toFixed(1)}, ${playerPos.y.toFixed(1)}`;
    const near = nearestPostal(playerPos.x, playerPos.y);
    if (postalEl) postalEl.textContent = near ? `Postal ${near.code}` : 'Postal —';
    dot?.classList.add('live');
  }

  function showFullMap() {
    if (!map || !worldBounds) return;
    map.fitBounds(worldBounds, { padding: [20, 20], animate: false });
  }

  function setStyle(id) {
    if (!STYLES.some((s) => s.id === id)) return;
    styleId = id;
    localStorage.setItem(STYLE_KEY, id);
    if (!map || !window.L || !worldBounds) return;
    const style = currentStyle();
    map.getContainer().style.background = style.bg;
    if (imageLayer) map.removeLayer(imageLayer);
    imageLayer = window.L.imageOverlay(mapImageUrl(style.file), worldBounds, {
      opacity: 1,
      interactive: false,
    }).addTo(map);
    root.querySelectorAll('[data-maps-style]').forEach((btn) => {
      const on = btn.dataset.mapsStyle === id;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
    });
  }

  function refreshPostalLayer() {
    if (!map || !window.L) return;
    if (postalLayer) {
      map.removeLayer(postalLayer);
      postalLayer = null;
    }
    if (!showPostals || !postals.length) return;
    const PostalLayer = createPostalCanvasLayer(window.L);
    postalLayer = new PostalLayer({
      minZoom: -3,
      maxZoom: 3,
      opacity: 1,
    }).addTo(map);
  }

  function searchResults(query) {
    const q = (query || '').trim().toLowerCase();
    if (!q) return { pois: [], postals: [] };
    const pois = POIS.filter((p) => p.name.toLowerCase().includes(q));
    const digits = q.replace(/\s+/g, '');
    const postalHits = postals
      .filter((p) => p.code.includes(digits) || `postal ${p.code}`.includes(q))
      .slice(0, 40)
      .map((p) => ({ name: p.code, x: p.x, y: p.y, kind: 'postal', code: p.code }));
    return { pois, postals: postalHits };
  }

  function renderPois(filter) {
    if (!map || !window.L) return;
    if (poiLayer) {
      map.removeLayer(poiLayer);
      poiLayer = null;
    }
    const q = (filter || '').trim();
    const { pois, postals: postalHits } = q ? searchResults(q) : { pois: POIS, postals: [] };
    const list = q ? [...postalHits, ...pois] : pois;

    poiLayer = window.L.layerGroup().addTo(map);
    list.forEach((p) => {
      if (p.kind === 'postal') {
        window.L.marker(gameToLatLng(p.x, p.y), { icon: postalIcon(window.L, p.code, true) })
          .bindPopup(
            `<div class="maps-popup">
              <strong>Postal ${escapeHtml(p.code)}</strong>
              <span class="maps-popup-kind">Oulsen satmap</span>
              <span class="maps-popup-coords">${p.x.toFixed(0)}, ${p.y.toFixed(0)}</span>
            </div>`
          )
          .addTo(poiLayer);
        return;
      }
      window.L.marker(gameToLatLng(p.x, p.y), { icon: poiIcon(window.L, p.kind) })
        .bindPopup(
          `<div class="maps-popup">
            <strong>${escapeHtml(p.name)}</strong>
            <span class="maps-popup-kind">${escapeHtml(KIND_LABEL[p.kind] || 'Place')}</span>
            <span class="maps-popup-coords">${p.x.toFixed(0)}, ${p.y.toFixed(0)}</span>
          </div>`
        )
        .addTo(poiLayer);
    });
    renderSide(list);
  }

  function renderSide(list) {
    const side = root?.querySelector('[data-maps="side"]');
    if (!side) return;
    if (!searchQuery.trim()) {
      side.hidden = true;
      side.innerHTML = '';
      return;
    }
    side.hidden = false;
    if (!list.length) {
      side.innerHTML = `
        <div class="maps-side-head">Places</div>
        <div class="maps-side-empty">No places match “${escapeHtml(searchQuery.trim())}”</div>`;
      return;
    }
    side.innerHTML =
      `<div class="maps-side-head">${list.length} result${list.length === 1 ? '' : 's'}</div>` +
      list
        .map(
          (p) => `
      <button type="button" data-maps-hit="${escapeAttr(p.kind === 'postal' ? `postal:${p.code}` : `poi:${p.name}`)}">
        <span class="maps-side-pin maps-poi-${escapeAttr(p.kind)}"></span>
        <span class="maps-side-text">
          <strong>${escapeHtml(p.kind === 'postal' ? `Postal ${p.code}` : p.name)}</strong>
          <span>${escapeHtml(KIND_LABEL[p.kind] || 'Place')} · ${p.x.toFixed(0)}, ${p.y.toFixed(0)}</span>
        </span>
      </button>`
        )
        .join('');
    side.querySelectorAll('[data-maps-hit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.mapsHit || '';
        let target = null;
        if (key.startsWith('postal:')) {
          const code = key.slice(7);
          const hit = postals.find((p) => p.code === code);
          if (hit) target = { ...hit, name: hit.code, kind: 'postal' };
        } else if (key.startsWith('poi:')) {
          target = POIS.find((p) => p.name === key.slice(4));
        }
        if (!target || !map) return;
        followPlayer = false;
        root.querySelector('[data-maps="locate"]')?.classList.remove('active');
        focusPoint(target.x, target.y, target.kind === 'postal' ? target.code : null);
      });
    });
  }

  function focusPoint(x, y, postalCode) {
    if (!map || !window.L) return;
    map.flyTo(gameToLatLng(x, y), Math.max(map.getZoom(), -0.25), { duration: 0.55 });
    if (highlightMarker) {
      map.removeLayer(highlightMarker);
      highlightMarker = null;
    }
    if (postalCode) {
      highlightMarker = window.L.marker(gameToLatLng(x, y), {
        icon: postalIcon(window.L, postalCode, true),
        zIndexOffset: 800,
      })
        .bindPopup(
          `<div class="maps-popup">
            <strong>Postal ${escapeHtml(postalCode)}</strong>
            <span class="maps-popup-kind">Oulsen satmap</span>
            <span class="maps-popup-coords">${x.toFixed(0)}, ${y.toFixed(0)}</span>
          </div>`
        )
        .addTo(map)
        .openPopup();
    }
  }

  function upsertPlayer(x, y, heading) {
    playerPos = { x, y, heading: heading || 0 };
    updateCoordsLabel();
    if (!map || !window.L) return;
    const latlng = gameToLatLng(x, y);
    if (!playerMarker) {
      playerMarker = window.L.marker(latlng, { icon: playerIcon(window.L), zIndexOffset: 1000 }).addTo(map);
      playerMarker.bindPopup('<div class="maps-popup"><strong>You</strong><span class="maps-popup-kind">Current location</span></div>');
    } else {
      playerMarker.setLatLng(latlng);
    }
    const marker = playerMarker.getElement()?.querySelector('.maps-player-marker');
    if (marker) marker.style.transform = `rotate(${-(heading || 0)}deg)`;
    if (followPlayer) map.panTo(latlng, { animate: true, duration: 0.35 });
  }

  function bindUi() {
    root.querySelectorAll('[data-maps-style]').forEach((btn) => {
      btn.addEventListener('click', () => setStyle(btn.dataset.mapsStyle));
    });
    root.querySelector('[data-maps="postals"]')?.addEventListener('click', () => {
      showPostals = !showPostals;
      localStorage.setItem(POSTALS_KEY, showPostals ? '1' : '0');
      const btn = root.querySelector('[data-maps="postals"]');
      btn?.classList.toggle('active', showPostals);
      btn?.setAttribute('aria-pressed', showPostals ? 'true' : 'false');
      refreshPostalLayer();
    });
    root.querySelector('[data-maps="locate"]')?.addEventListener('click', () => {
      followPlayer = true;
      root.querySelector('[data-maps="locate"]')?.classList.add('active');
      if (playerPos) {
        map?.flyTo(gameToLatLng(playerPos.x, playerPos.y), Math.max(map.getZoom(), -0.25), { duration: 0.5 });
      } else if (isBrowserPreview) {
        upsertPlayer(195.17, -933.0, 90);
      }
    });
    root.querySelector('[data-maps="fit"]')?.addEventListener('click', () => {
      followPlayer = false;
      root.querySelector('[data-maps="locate"]')?.classList.remove('active');
      if (!map || !worldBounds) return;
      map.flyToBounds(worldBounds, { padding: [20, 20], duration: 0.55 });
    });
    const search = root.querySelector('[data-maps="search"]');
    search?.addEventListener('input', () => {
      searchQuery = search.value;
      renderPois(searchQuery);
    });
  }

  async function initMap() {
    const L = await ensureLeaflet();
    await loadPostals();
    const canvas = root.querySelector('[data-maps="canvas"]');
    if (!canvas) return;

    const southWest = L.latLng(BOTTOM_RIGHT.y, TOP_LEFT.x);
    const northEast = L.latLng(TOP_LEFT.y, BOTTOM_RIGHT.x);
    worldBounds = L.latLngBounds(southWest, northEast);

    map = L.map(canvas, {
      crs: L.CRS.Simple,
      minZoom: -3,
      maxZoom: 3,
      zoomSnap: 0.25,
      zoomDelta: 0.5,
      maxBounds: worldBounds.pad(0.04),
      maxBoundsViscosity: 1,
      zoomControl: false,
      attributionControl: false,
      preferCanvas: true,
    });

    L.control.zoom({ position: 'bottomright' }).addTo(map);
    setStyle(styleId);
    refreshPostalLayer();
    renderPois(searchQuery);
    showFullMap();

    map.on('dragstart', () => {
      followPlayer = false;
      root.querySelector('[data-maps="locate"]')?.classList.remove('active');
    });
    map.on('zoomend', () => {
      if (showPostals) refreshPostalLayer();
    });

    const refresh = () => {
      if (!map) return; // the app was closed before the map settled
      map.invalidateSize();
      showFullMap();
    };
    requestAnimationFrame(refresh);
    setTimeout(refresh, 80);
    setTimeout(refresh, 250);

    if (isBrowserPreview) {
      upsertPlayer(195.17, -933.0, 90);
    } else if (playerPos) {
      upsertPlayer(playerPos.x, playerPos.y, playerPos.heading);
    }
    updateCoordsLabel();
  }

  function render(container) {
    root = container;
    container.innerHTML = shellHtml();
    bindUi();
    updateCoordsLabel();
    initMap().catch((err) => {
      console.error(err);
      const canvas = root.querySelector('[data-maps="canvas"]');
      if (canvas) {
        canvas.innerHTML = `<div class="maps-error">Could not load Oulsen map. Check ui/img/maps/satellite.jpg</div>`;
      }
    });
  }

  function unmount() {
    if (map) {
      map.remove();
      map = null;
    }
    imageLayer = null;
    playerMarker = null;
    poiLayer = null;
    postalLayer = null;
    highlightMarker = null;
    worldBounds = null;
    root = null;
  }

  function setPlayerPosition(data) {
    if (!data) return;
    const x = Number(data.x);
    const y = Number(data.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    upsertPlayer(x, y, Number(data.heading) || 0);
  }

  return { render, unmount, setPlayerPosition };
};
