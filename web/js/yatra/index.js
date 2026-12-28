// The Yatra view: a living 3D relief of the theme's country with places, sacred paths and journeys.
import { DEG, EXAG, clamp, season, smoothstep, timeBand } from './geo.js';
import { createTerrain } from './terrain.js';
import { createEngine } from './engine.js';
import { createCamera, tanFovY, LIMITS } from './camera.js';
import { atmosphere } from './atmosphere.js';
import { createLabels, placeStyles } from './labels.js';
import { createCard, el } from './card.js';
import { createPaths } from './paths.js';
import { findPath } from './pathfind.js';
import { translator } from './strings.js';

const PLAY_DWELL = 8000;

/** Loading mark for themes without art. */
function plainMark() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 240 90');
  svg.setAttribute('aria-hidden', 'true');
  for (const d of ['M120 15a30 30 0 1 1 0 60a30 30 0 1 1 0-60', 'M120 31a14 14 0 1 1 0 28a14 14 0 1 1 0-28']) {
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

export async function mount(root, ctx) {
  // The theme's map descriptor, art and words are all optional; without them the view stays neutral.
  const mapUrl = ctx.theme?.terrain ? ctx.asset(ctx.theme.terrain) : null;
  const meta = mapUrl ? await fetch(mapUrl, { cache: 'no-cache' })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${mapUrl}: ${r.status}`))))
    .catch((error) => { console.error(error); return null; }) : null;
  const art = meta?.art ? await import(new URL(ctx.asset(meta.art), document.baseURI).href)
    .catch((error) => { console.warn('theme art unavailable', error); return null; }) : null;
  const words = await ctx.load('ui-yatra').catch(() => null);
  const tr = translator(ctx.lang, words);
  root.classList.add('yt');

  if (!meta) {
    const message = el('p', { text: tr(mapUrl ? 'errTerrain' : 'noMap') });
    root.append(el('div', { class: 'yt-loading failed', role: 'status' }, message));
    return { show() {}, hide() {}, setLang() { message.textContent = tr(mapUrl ? 'errTerrain' : 'noMap'); } };
  }

  const styles = placeStyles(meta.places);
  const landmarks = new Set(meta.places?.landmarks);
  const skyRoutes = new Set(meta.places?.skyRoutes);
  const effects = ctx.theme?.effects || {};
  const homeSpot = Number.isFinite(ctx.theme?.home?.lat) && Number.isFinite(ctx.theme.home.lon) ? ctx.theme.home : null;
  const [west, south, east, north] = meta.overview.bbox || [0, 0, 0, 0];
  const sunRef = meta.refPoint || (homeSpot ? [homeSpot.lat, homeSpot.lon] : [(south + north) / 2, (west + east) / 2]);

  const compactQuery = matchMedia('(max-width: 700px)');
  const touchQuery = matchMedia('(pointer: coarse)');
  // Phones and low-memory devices get half-resolution terrain.
  const small = Math.min(screen.width, screen.height);
  const lite = compactQuery.matches || small < 600 || (touchQuery.matches && small < 900) || (navigator.deviceMemory || 8) <= 3;

  const canvas = el('canvas', { class: 'yt-canvas', tabindex: '0' });
  const labelLayer = el('div', { class: 'yt-labels' });
  const caption = el('p', { class: 'yt-caption' });
  const attribution = el('a', { class: 'yt-attribution' });
  const hint = el('p', { class: 'yt-hint', 'aria-hidden': 'true' });
  const needle = el('span', { class: 'yt-needle', 'aria-hidden': 'true' }, el('b', { text: 'उ' }));
  const northButton = el('button', { type: 'button', class: 'yt-compass', onclick: () => faceNorth() }, needle);
  const zoomIn = el('button', { type: 'button', class: 'yt-zoom', onclick: () => zoom(0.6) }, '+');
  const zoomOut = el('button', { type: 'button', class: 'yt-zoom', onclick: () => zoom(1.65) }, '−');
  const home = el('button', { type: 'button', class: 'yt-overview', onclick: () => overview() },
    el('span', { 'aria-hidden': 'true', text: art?.overviewGlyph || '◎' }));
  const controls = el('div', { class: 'yt-tools glass' }, northButton, zoomIn, zoomOut, home);
  const loadingText = el('p');
  const loadingBar = el('span');
  const loading = el('div', { class: 'yt-loading', role: 'status' }, art?.loadingMark?.() ?? plainMark(), loadingText,
    el('div', { class: 'yt-loading-bar' }, loadingBar));
  // Probes resolve the shell's --bar and --dock (they may include safe-area insets).
  const barProbe = el('div', { class: 'yt-probe yt-probe-bar', 'aria-hidden': 'true' });
  const dockProbe = el('div', { class: 'yt-probe yt-probe-dock', 'aria-hidden': 'true' });
  root.append(canvas, el('div', { class: 'yt-vignette', 'aria-hidden': 'true' }), labelLayer, caption, attribution, hint, controls,
    barProbe, dockProbe, loading);

  const data = { places: [], routes: null, media: null, seasons: null, customs: [], terrain: null, art, climate: meta.climate };
  const byId = new Map();
  let terrain = null, rivers = [], views = null, ready = false, detailReady = false, destroyed = false;
  let pending = null, active = false, selected = null, hovered = null;
  let journey = null, playTimer = 0, legsToken = 0;
  let reveal = 1e9, revealAnim = null, pathLength = 0;
  let atmo = null, atmoAt = 0, bakedSun = null, bakeDirty = true;
  let raf = 0, lastTick = 0, lastRender = 0, lastInput = performance.now(), dirty = true, layoutDirty = true;
  let obstacles = [];
  let labelKey = '';
  let snow = 0, snowingAt = null;
  let renderScale = 1, slowFrames = 0;
  const abort = new AbortController();
  data.onSnowing = (id) => { snowingAt = id; dirty = true; };

  let failure = null;
  const fail = (key) => {
    failure = key;
    loading.classList.add('failed');
    loading.classList.remove('done');
    loadingText.textContent = tr(key);
  };

  let engine = null;
  try {
    engine = createEngine(canvas, { look: art?.ground, onRestored: () => { bakeDirty = true; dirty = true; } });
  } catch (error) {
    console.error(error);
  }
  if (!engine) {
    fail('errWebgl');
    return { show() {}, hide() {}, setLang() { loadingText.textContent = tr(failure); } };
  }

  const camera = createCamera(canvas, {
    surfaces: [labelLayer],
    minDist: lite ? 13 : LIMITS.minDist,
    onUserInput: () => { lastInput = performance.now(); stopSpin(); pausePlay(); hint.classList.add('gone'); },
    onPick: () => canvas.focus({ preventScroll: true }),
  });

  const card = createCard(root, {
    ctx, tr, data,
    onClose: () => closeCard(),
    onRoute: (routeId, placeId) => startRoute(routeId, placeId),
    onGoto: (place) => openPlace(place),
    onFly: (place) => flyToPlace(place),
    onResize: () => { layoutDirty = true; },
  });

  const paths = createPaths(root, {
    ctx, tr,
    onSelect: (id) => startRoute(id),
    onStop: (i) => { pausePlay(); goStop(i); },
    onExit: () => exitJourney(),
    onToggle: () => { layoutDirty = true; },
    onStep: (d) => { pausePlay(); step(d); },
    onPlay: () => togglePlay(),
  });

  const labels = createLabels(labelLayer, {
    styles,
    onSelect: (place) => {
      if (journey) {
        const i = journey.stops.findIndex((p) => p.id === place.id);
        if (i >= 0) { pausePlay(); goStop(i); return; }
        exitJourney({ keepView: true });
      }
      openPlace(place);
    },
    onHover: (place) => { hovered = place?.id ?? null; dirty = true; },
    onGrab: (event, tap) => camera.grab(event, tap),
  });

  /* ---------- layout ---------- */

  const portrait = () => canvas.clientHeight > canvas.clientWidth * 1.1;

  function layout() {
    layoutDirty = false;
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width || !height) { layoutDirty = true; return; }
    const compact = compactQuery.matches;
    const bar = barProbe.offsetHeight || 76;
    // The shell's header can wrap (e.g. landscape phones): keep clear of its real bottom edge.
    const header = Math.max(bar, ...['#tools', '#tabs'].map((s) => document.querySelector(s)?.getBoundingClientRect())
      .filter((r) => r && r.height && r.top < height / 3).map((r) => r.bottom));
    root.style.setProperty('--yt-top', `${Math.round(header)}px`);
    const dock = compact ? dockProbe.offsetHeight : 0;
    // The phone sheet leaves this much room under the header, so the journey bar always fits there.
    const barSpace = compact && journey ? paths.bar.offsetHeight + 16 : 0;
    root.style.setProperty('--yt-bar-space', `${barSpace}px`);
    const panel = paths.panel;
    let left = 0, right = 0, bottom = 0;
    if (compact) {
      // The card is a bottom sheet (its height includes the dock); journey controls ride on top of it.
      // A full sheet may still be growing: aim the controls at its final height so they rise with it.
      const full = card.element.dataset.sheet === 'full' && !card.element.classList.contains('dragging');
      const sheet = !card.open ? 0 : full ? height - Math.round(header) - barSpace : card.element.offsetHeight;
      const raised = Math.max(dock, sheet);
      root.style.setProperty('--yt-sheet', `${raised - dock}px`);
      bottom = raised + barSpace;
    } else {
      left = panel.classList.contains('collapsed') ? 0 : panel.offsetLeft + panel.offsetWidth;
      right = card.open ? width - card.element.offsetLeft : 0;
      bottom = journey ? 92 : 0;
      root.style.setProperty('--yt-sheet', '0px');
    }
    root.classList.toggle('yt-sheet-full', compact && card.open && card.element.dataset.sheet === 'full');
    root.classList.toggle('yt-card-open', card.open);
    root.style.setProperty('--yt-left', `${left}px`);
    root.style.setProperty('--yt-right', `${right}px`);
    camera.setShift((left - right) / width, -(bar - Math.min(bottom, height * 0.62)) / height);
    const box = (node) => (node.hidden || !node.offsetWidth ? null
      : { left: node.offsetLeft - 6, top: node.offsetTop - 6, right: node.offsetLeft + node.offsetWidth + 6, bottom: node.offsetTop + node.offsetHeight + 6 });
    const rectOf = (node) => {
      const r = node.getBoundingClientRect();
      return r.width ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom } : null;
    };
    obstacles = [
      { left: 0, top: 0, right: width, bottom: header - 8 },
      dock ? { left: 0, top: height - dock, right: width, bottom: height } : null,
      box(panel), card.open ? box(card.element) : null, box(controls), rectOf(caption),
      journey ? rectOf(paths.bar) : null,
    ].filter(Boolean);
    labelKey = '';
    dirty = true;
  }

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5) * renderScale;
    const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
    if (w && h && (canvas.width !== w || canvas.height !== h)) {
      canvas.width = w;
      canvas.height = h;
      dirty = true;
    }
    layoutDirty = true;
  }
  const observer = new ResizeObserver(() => resize());
  observer.observe(canvas);

  /* ---------- places ---------- */

  const worldOf = (place) => terrain.proj.world(place.lat, place.lon);
  const groundY = (x, z) => (terrain.heightAt(x, z) * EXAG) / 1000;

  /** A summit the theme marks as a landmark, near enough to frame behind a place (e.g. a peak behind a lake). */
  function landmarkYaw(place, x, z) {
    let best = null, near = 70;
    for (const other of data.places) {
      if (other.id === place.id || !landmarks.has(other.id)) continue;
      const [ox, oz] = worldOf(other);
      const d = Math.hypot(ox - x, oz - z);
      if (d > 5 && d < near) { near = d; best = Math.atan2(ox - x, -(oz - z)); }
    }
    return best;
  }

  function placeViewParams(place) {
    const [x, z] = worldOf(place);
    let [dist, pitch] = styles.style(place).view;
    if (!terrain.hasDetail(x, z)) dist = Math.max(dist, 38);
    if (portrait()) dist *= 1.3;
    const toward = place.kind === 'peak' ? null : landmarkYaw(place, x, z);
    if (toward != null) pitch = Math.min(pitch, 15);
    pitch *= DEG;
    return { x, z, dist, pitch, yaw: toward ?? camera.bestYaw(x, z, dist, pitch) };
  }

  /** The theme's overview and home presets (angles in degrees); without them, the region and its places. */
  function viewPresets() {
    const size = Math.max(terrain.proj.width, terrain.proj.depth);
    const whole = meta.views?.overview || { dist: size, pitch: 52 };
    let near = meta.views?.home;
    if (!near && homeSpot) near = { lat: homeSpot.lat, lon: homeSpot.lon, dist: Math.min(225, size / 3), pitch: 36 };
    if (!near && data.places.length) {
      const points = data.places.map(worldOf);
      const xs = points.map((p) => p[0]), zs = points.map((p) => p[1]);
      const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs));
      near = { x: (Math.min(...xs) + Math.max(...xs)) / 2, z: (Math.min(...zs) + Math.max(...zs)) / 2,
        dist: clamp(span * 2, 90, size * 0.6), pitch: 42 };
    }
    return { overview: whole, home: near || { ...whole, dist: whole.dist * 0.6 } };
  }

  /** Camera settings for a preset view, adapted to portrait screens. */
  function presetView({ lat, lon, x = 0, z = 0, dist, pitch = 50, yaw = 0, tallScale = 1.3, tallYaw = yaw }) {
    if (lat != null) [x, z] = terrain.proj.world(lat, lon);
    const tall = portrait();
    return { x, z, pitch: pitch * DEG, dist: dist * (tall ? tallScale : 1), yaw: (tall ? tallYaw : yaw) * DEG };
  }

  /**
   * @param {any} place
   * @param {{ instant?: boolean }} [options]
   */
  function flyToPlace(place, { instant } = {}) {
    if (!ready) return;
    stopSpin();
    pausePlay();
    camera.flyTo(placeViewParams(place), { instant: instant || ctx.reducedMotion(), onDone: () => startSpin() });
    dirty = true;
  }

  function openPlace(place, opts) {
    selected = place;
    labels.setSelected(place.id);
    card.show(place, journeyInfo(place));
    layoutDirty = true;
    flyToPlace(place, opts);
    updateMarkers();
  }

  function closeCard() {
    card.hide();
    if (!journey) {
      selected = null;
      labels.setSelected(null);
      stopSpin();
      updateMarkers();
    }
    layoutDirty = true;
    canvas.focus({ preventScroll: true });
  }

  function updateMarkers() {
    if (!terrain) return;
    const stops = new Set(journey?.stops.map((p) => p.id));
    const color = journey ? hexColor(journey.route.color) : null;
    engine.setMarkers(data.places.map((p) => {
      const [x, z] = worldOf(p);
      const rank = styles.rank(p);
      const inRoute = stops.has(p.id);
      let size = rank < 0.6 ? 17 : rank < 2 ? 13 : 10;
      if (p.id === selected?.id) size = 34;
      if (journey && !inRoute) size *= 0.6;
      return {
        pos: [x, groundY(x, z) + 0.08, z],
        phase: [...p.id].reduce((s, c) => s + c.charCodeAt(0), 0) % 97 / 97,
        color: inRoute ? color : lampColor(p),
        size,
      };
    }));
    dirty = true;
  }

  const hexColor = (hex) => {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
    const n = m ? parseInt(m[1], 16) : 0xf6c15b;
    return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  };

  const lampColor = (place) => {
    const style = styles.style(place);
    return hexColor(style.glow || style.color);
  };

  function startSpin() {
    if (!ctx.reducedMotion() && !journey?.playing) camera.setSpin(0.022);
  }
  function stopSpin() { camera.setSpin(0); }

  /* ---------- journeys ---------- */

  // Only the current stop's card carries the "stop N of M" tag (not e.g. its winter seat).
  const journeyInfo = (place) => (journey && journey.stops[journey.index]?.id === place.id
    // The name stays in all languages here; the card translates it at render time.
    ? { name: journey.route.name, color: journey.route.color || '#f6c15b', index: journey.index, total: journey.stops.length }
    : null);

  function startRoute(routeId, placeId) {
    if (!ready) { pending = { route: routeId, place: placeId }; return; }
    const route = data.routes?.find((r) => r.id === routeId);
    if (!route) return;
    const stops = route.stops.map((id) => byId.get(id)).filter(Boolean);
    if (!stops.length) return;
    pausePlay();
    stopSpin();
    journey = { route, stops, index: -1, playing: false, legs: [] };
    root.classList.add('yt-journeying');
    root.style.setProperty('--route', route.color || '#f6c15b');
    labels.setStops(stops.map((p) => p.id));
    selected = null;
    labels.setSelected(null);
    card.hide();
    paths.setJourney(journey);
    layoutDirty = true;
    updateMarkers();
    buildLegs();
    const at = placeId ? stops.findIndex((p) => p.id === placeId) : -1;
    if (at >= 0) goStop(at, { direct: true });
    else frameRoute();
  }

  /** @param {{ keepView?: boolean }} [options] */
  function exitJourney({ keepView } = {}) {
    if (!journey) return;
    pausePlay();
    legsToken++;
    journey = null;
    root.classList.remove('yt-journeying');
    engine.setPath(null);
    revealAnim = null;
    labels.setStops([]);
    paths.setJourney(null);
    card.hide();
    selected = null;
    labels.setSelected(null);
    stopSpin();
    camera.stop();
    updateMarkers();
    layoutDirty = true;
    if (!keepView) canvas.focus({ preventScroll: true });
  }

  function frameRoute(instant) {
    const points = journey.stops.map(worldOf);
    const tall = portrait();
    const yaw = tall ? -40 * DEG : 0, pitch = 52 * DEG;
    // Spans measured along the camera's right and forward axes.
    const along = points.map(([x, z]) => [x * Math.cos(yaw) + z * Math.sin(yaw), x * Math.sin(yaw) - z * Math.cos(yaw)]);
    const us = along.map((p) => p[0]), vs = along.map((p) => p[1]);
    const u = (Math.min(...us) + Math.max(...us)) / 2, v = (Math.min(...vs) + Math.max(...vs)) / 2;
    const cx = u * Math.cos(yaw) + v * Math.sin(yaw), cz = u * Math.sin(yaw) - v * Math.cos(yaw);
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const compact = compactQuery.matches;
    const freeW = w - (compact || paths.collapsed ? 40 : 320);
    const freeH = h - (compact ? (barProbe.offsetHeight + dockProbe.offsetHeight + 130) : 190);
    const spanU = Math.max(...us) - Math.min(...us), spanV = Math.max(...vs) - Math.min(...vs);
    const tan = tanFovY(w / h);
    const dist = Math.max(
      ((spanV * Math.sin(pitch) + 14) / (2 * tan)) * (h / Math.max(200, freeH)),
      (spanU + 24) / (2 * tan * (Math.max(200, freeW) / h)),
    ) * 1.12;
    camera.flyTo({ x: cx, z: cz, dist: clamp(dist, 45, LIMITS.maxDist), pitch, yaw }, { instant: instant || ctx.reducedMotion() });
    dirty = true;
  }

  function legPoints(a, b, index, total) {
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const arc = d > 130 || skyRoutes.has(journey.route.id);
    let line = arc ? null : findPath(terrain, rivers, a, b);
    if (!line) {
      line = [];
      const n = Math.max(24, Math.round(d / 2.5));
      for (let i = 0; i <= n; i++) line.push([a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]);
    }
    const dense = [line[0]];
    for (let i = 1; i < line.length; i++) {
      const [px, pz] = dense[dense.length - 1], [x, z] = line[i];
      const len = Math.hypot(x - px, z - pz);
      const n = Math.max(1, Math.ceil(len / 0.35));
      for (let s = 1; s <= n; s++) dense.push([px + ((x - px) * s) / n, pz + ((z - pz) * s) / n]);
    }
    // Ease out grid wiggles so the line reads as a path, not a zigzag.
    for (let pass = 0; pass < 10 && !arc; pass++) {
      for (let i = 1; i < dense.length - 1; i++) {
        dense[i] = [(dense[i - 1][0] + 2 * dense[i][0] + dense[i + 1][0]) / 4, (dense[i - 1][1] + 2 * dense[i][1] + dense[i + 1][1]) / 4];
      }
    }
    const rise = arc ? clamp(d * 0.16, 6, 60) : 0;
    const ya = groundY(a[0], a[1]), yb = groundY(b[0], b[1]);
    const grounds = dense.map(([x, z]) => groundY(x, z));
    const points = dense.map(([x, z], i) => {
      const t = i / (dense.length - 1);
      const ground = grounds[i];
      if (arc) return [x, Math.max(ground + 0.2, ya + (yb - ya) * t + Math.sin(Math.PI * t) * rise), z];
      // Bridge small gullies instead of diving into each one (exaggeration makes dips look jagged).
      const near = grounds.slice(Math.max(0, i - 4), i + 5);
      const soft = near.reduce((s, g) => s + g, 0) / near.length;
      return [x, clamp(soft + 0.07, ground + 0.06, ground + 0.3), z];
    });
    return { points, line: dense, arc, index, total };
  }

  async function buildLegs() {
    const mine = ++legsToken;
    const stops = journey.stops.map(worldOf);
    const legs = [];
    for (let i = 0; i < stops.length - 1; i++) {
      await new Promise((r) => setTimeout(r, 0));
      if (mine !== legsToken || !journey) return;
      legs.push(legPoints(stops[i], stops[i + 1], i, stops.length - 1));
    }
    journey.legs = legs;
    let dist = 0;
    const lines = legs.map((leg) => {
      const out = [];
      leg.points.forEach(([x, y, z], i) => {
        if (i) dist += Math.hypot(x - leg.points[i - 1][0], z - leg.points[i - 1][2]);
        out.push(x, y, z, 0, dist, leg.index);
      });
      return new Float32Array(out);
    });
    const wasNew = !pathLength || journey.revealFor !== journey.route.id;
    pathLength = dist;
    journey.revealFor = journey.route.id;
    engine.setPath({ lines, color: hexColor(journey.route.color) });
    if (wasNew && !ctx.reducedMotion()) revealAnim = { start: performance.now(), ms: 2600 };
    else reveal = 1e9;
    dirty = true;
  }

  function stopView(i) {
    const place = journey.stops[i];
    const params = placeViewParams(place);
    const leg = i > 0 ? journey.legs[i - 1] : journey.legs[0];
    if (leg && !leg.arc) {
      const near = i > 0 ? leg.line[Math.max(0, leg.line.length - 18)] : leg.line[Math.min(leg.line.length - 1, 18)];
      const [tx, tz] = i > 0 ? [params.x - near[0], params.z - near[1]] : [near[0] - params.x, near[1] - params.z];
      const travel = Math.atan2(tx, -tz);
      const mixed = travel + Math.atan2(Math.sin(params.yaw - travel), Math.cos(params.yaw - travel)) * 0.55;
      params.yaw = mixed;
    }
    params.dist = clamp(params.dist * 1.15, 12, 60);
    return params;
  }

  /**
   * @param {number} i
   * @param {{ direct?: boolean }} [options]
   */
  function goStop(i, { direct } = {}) {
    if (!journey) return;
    const from = journey.index;
    i = clamp(i, -1, journey.stops.length - 1);
    journey.index = i;
    clearTimeout(playTimer);
    stopSpin();
    paths.update(journey);
    if (i < 0) {
      card.hide();
      selected = null;
      labels.setSelected(null);
      layoutDirty = true;
      updateMarkers();
      frameRoute();
      return;
    }
    const place = journey.stops[i];
    selected = place;
    labels.setSelected(place.id);
    card.show(place, journeyInfo(place));
    layoutDirty = true;
    updateMarkers();
    const view = stopView(i);
    const arrived = () => {
      if (!journey) return;
      startSpin();
      if (journey.playing) schedule();
    };
    const leg = journey.legs[Math.min(from, i)];
    if (!direct && leg && !leg.arc && Math.abs(i - from) === 1 && from >= 0 && !ctx.reducedMotion()) {
      const line = i > from ? leg.line : [...leg.line].reverse();
      camera.followPath(line, view, { onDone: arrived });
    } else {
      camera.flyTo(view, { instant: ctx.reducedMotion(), onDone: arrived });
    }
    dirty = true;
  }

  function step(d) {
    if (!journey) return;
    goStop(journey.index + d);
  }

  function schedule() {
    clearTimeout(playTimer);
    playTimer = setTimeout(() => {
      if (!journey?.playing) return;
      if (journey.index >= journey.stops.length - 1) {
        journey.playing = false;
        paths.update(journey);
        return;
      }
      goStop(journey.index + 1);
    }, PLAY_DWELL);
  }

  function togglePlay() {
    if (!journey) return;
    journey.playing = !journey.playing;
    if (journey.playing) {
      if (journey.index >= journey.stops.length - 1) goStop(0, { direct: true });
      else goStop(journey.index + 1);
    } else {
      clearTimeout(playTimer);
      paths.update(journey);
    }
  }

  function pausePlay() {
    if (!journey?.playing) return;
    journey.playing = false;
    clearTimeout(playTimer);
    paths.update(journey);
  }

  /* ---------- camera shortcuts ---------- */

  function overview() {
    if (!views) return;
    stopSpin();
    pausePlay();
    camera.flyTo(presetView(views.overview), { instant: ctx.reducedMotion() });
    dirty = true;
  }

  // Any camera shortcut replaces a journey flight (and its arrival step), so playback pauses.
  function zoom(factor) {
    stopSpin();
    pausePlay();
    camera.zoomBy(factor);
  }

  function faceNorth() {
    stopSpin();
    pausePlay();
    camera.flyTo({ yaw: 0 }, { duration: 900, instant: ctx.reducedMotion() });
  }

  /* ---------- keyboard ---------- */

  function onKey(event) {
    if (!active || event.ctrlKey || event.altKey || event.metaKey || event.defaultPrevented) return;
    if (event.target.closest?.('input, textarea, select, dialog')) return;
    const key = event.key;
    const onControl = event.target.closest?.('button, a');
    let handled = true;
    lastInput = performance.now();
    if ((key === 'ArrowLeft' || key === 'ArrowRight') && journey && !event.shiftKey) {
      pausePlay();
      step(key === 'ArrowLeft' ? -1 : 1);
    } else if (key === ' ' && journey && (!onControl || onControl.closest('.yt-journey, .yt-stoplist'))) {
      togglePlay();
    } else if (key.startsWith('Arrow')) {
      pausePlay();
      const dx = key === 'ArrowLeft' ? -1 : key === 'ArrowRight' ? 1 : 0;
      const dy = key === 'ArrowUp' ? -1 : key === 'ArrowDown' ? 1 : 0;
      if (event.shiftKey) camera.nudge({ panX: -dx * 90, panY: -dy * 90 });
      else camera.nudge({ yaw: dx * 0.16, pitch: -dy * 0.09 });
    } else if (key === '+' || key === '=') zoom(0.7);
    else if (key === '-' || key === '_') zoom(1.42);
    else if (key === 'Home' || key === '0') overview();
    else if (key === 'n' || key === 'N') faceNorth();
    else if (key === 'Escape' && !document.body.classList.contains('mauna')) {
      if (card.open) closeCard();
      else if (journey) exitJourney();
      else handled = false;
    } else handled = false;
    if (handled) {
      event.preventDefault();
      dirty = true;
    }
  }
  document.addEventListener('keydown', onKey);

  /* ---------- frame loop ---------- */

  function refreshAtmosphere(now) {
    atmoAt = now;
    atmo = atmosphere(ctx.now(), { mistAmount: effects.mist ?? 0.3, ref: sunRef, climate: meta.climate });
    if (bakedSun && Math.hypot(atmo.light[0] - bakedSun[0], atmo.light[1] - bakedSun[1], atmo.light[2] - bakedSun[2]) > 0.035) {
      bakeDirty = true;
    }
    updateCaption();
    dirty = true;
  }

  function rebake() {
    bakeDirty = false;
    bakedSun = [...atmo.light];
    engine.planBake(atmo.light, [camera.view.x, camera.view.z]);
  }

  function updateCaption() {
    const date = ctx.now();
    const locale = ctx.lang() === 'hi' ? 'hi-IN' : 'en-IN';
    const day = compactQuery.matches ? null : date.toLocaleDateString(locale, { day: 'numeric', month: 'long' });
    const snowline = meta.climate?.snowline && effects.snow !== 0
      ? tr('snowline', { m: new Intl.NumberFormat('en-IN').format(Math.round(season(date, meta.climate).snowline / 100) * 100) })
      : null;
    const band = timeBand(date);
    const glyph = band === 'night' || band === 'brahma' ? '☾' : '☀';
    const rest = [day, snowline].filter(Boolean).join(' · ');
    caption.replaceChildren(el('b', { text: `${glyph} ${tr(band)}` }), rest ? ` · ${rest}` : '');
  }

  function markerBeam() {
    const p = selected || (hovered && byId.get(hovered));
    if (!p || !terrain) return null;
    const [x, z] = worldOf(p);
    const c = journey ? hexColor(journey.route.color) : lampColor(p);
    const night = atmo?.night ?? 0;
    const k = selected ? 0.45 + night * 0.5 : 0.3;
    return new Float32Array([x, groundY(x, z), z, 0.3, c[0] * k, c[1] * k, c[2] * k, 1]);
  }

  function snowTarget(frame) {
    if (ctx.reducedMotion() || !terrain || frame.viewDist > 70) return 0;
    const date = ctx.now();
    const alt = terrain.heightAt(frame.target[0], frame.target[2]);
    // Live weather only applies when the view shows the present.
    if (selected && snowingAt === selected.id && Math.abs(date.getTime() - Date.now()) < 36e5 * 6) return 0.95;
    const winter = effects.snow && meta.climate?.winterMonths?.includes(date.getMonth() + 1);
    return winter && alt > (atmo?.snowline ?? 3000) - 450 ? 0.5 * smoothstep(70, 35, frame.viewDist) : 0;
  }

  function tick(now) {
    raf = requestAnimationFrame(tick);
    const dt = clamp((now - lastTick) / 1000, 0.001, 0.1);
    lastTick = now;
    if (engine.lost) return;
    if (now - atmoAt > 15000 || !atmo) refreshAtmosphere(now);
    if (layoutDirty) layout();
    if (!canvas.width || !ready) return;
    if (bakeDirty && engine.baking === 0) rebake();
    const aspect = canvas.width / canvas.height;
    const { frame, moving } = camera.update(now, dt, aspect);
    if (revealAnim) {
      const t = clamp((now - revealAnim.start) / revealAnim.ms, 0, 1);
      reveal = t < 1 ? pathLength * (1 - Math.pow(1 - t, 2)) : 1e9;
      if (t >= 1) revealAnim = null;
    }
    const baking = engine.baking > 0;
    const busy = moving || baking || !!revealAnim;
    const still = ctx.reducedMotion();
    const idle = now - lastInput;
    if (idle > 90000) stopSpin();
    const interval = busy ? 0 : still ? Infinity : idle < 45000 ? 31 : 64;
    if (!dirty && !busy && now - lastRender < interval) return;

    if (baking) engine.stepBake(detailReady ? 6 : 12);
    const target = snowTarget(frame);
    snow += (target - snow) * Math.min(1, dt * 1.5);
    Object.assign(frame, {
      pixel: canvas.width / Math.max(1, canvas.clientWidth),
      time: still ? 120 : (now / 1000) % 7200,
      reveal,
      stage: journey ? journey.index : -1,
      beam: markerBeam(),
      snow,
      snowCenter: frame.target,
    });
    engine.render(frame, atmo);
    needle.style.transform = `rotate(${-frame.yaw}rad)`;

    const key = `${frame.pos.map((v) => v.toFixed(3)).join()}|${frame.yaw.toFixed(4)}|${frame.pitch.toFixed(4)}|${frame.shift.map((v) => v.toFixed(3)).join()}`;
    if (key !== labelKey) {
      labelKey = key;
      labels.update(camera, frame, terrain, obstacles, canvas.clientWidth, canvas.clientHeight);
    }

    // Drop the render resolution a little if animated frames are consistently slow.
    if (moving && lastRender && now - lastRender < 120) {
      slowFrames = clamp(slowFrames + (now - lastRender > 30 ? 1 : -1), 0, 90);
      if (slowFrames > 60 && renderScale > 0.75) {
        renderScale -= 0.15;
        slowFrames = 0;
        resize();
      }
    }
    lastRender = now;
    dirty = false;
    if (loading && !loading.classList.contains('done') && !engine.baking) loading.classList.add('done');
  }

  function start() {
    if (raf || destroyed || document.hidden || !active) return;
    lastTick = performance.now();
    lastRender = 0;
    dirty = true;
    atmoAt = 0;
    raf = requestAnimationFrame(tick);
  }

  function stop() {
    cancelAnimationFrame(raf);
    raf = 0;
  }

  ctx.bus.on('visibility', (visible) => {
    if (visible) start();
    else { stop(); pausePlay(); }
  });

  /* ---------- loading ---------- */

  const content = Promise.allSettled([
    ctx.load('places').then((j) => { data.places = (j.places || []).filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lon)); }),
    ctx.load('routes').then((j) => { data.routes = (j.routes || []).filter((r) => Array.isArray(r.stops)); }),
    ctx.load('media').then((j) => { data.media = j; }),
    ctx.load('seasons').then((j) => { data.seasons = j; }),
    ctx.load('customs').then((j) => { data.customs = j.customs || []; }),
  ]);

  function applyContent() {
    byId.clear();
    for (const p of data.places) byId.set(p.id, p);
    labels.setLang(ctx.lang());
    labels.setPlaces(data.places, terrain);
    paths.setData(data.routes, byId);
    updateMarkers();
    if (!data.places.length) ctx.toast(tr('noPlaces'));
    layoutDirty = true;
  }

  function applyPending() {
    const p = pending;
    pending = null;
    if (!p || !ready) return false;
    if (p.route && data.routes?.some((r) => r.id === p.route)) {
      startRoute(p.route, p.place);
      return true;
    }
    const place = p.place && byId.get(p.place);
    if (place) {
      if (journey) exitJourney({ keepView: true });
      openPlace(place);
      return true;
    }
    return false;
  }

  async function load() {
    loadingText.textContent = tr('loading');
    try {
      terrain = await createTerrain(mapUrl, meta, { signal: abort.signal, lite });
      const riversLoad = terrain.loadRivers().catch(() => ({ lines: [], lakes: [] }));
      await terrain.loadOverview((p) => { loadingBar.style.width = `${Math.round(p * 80)}%`; });
      terrain.buildOverviewBounds();
      const { lines, lakes } = await riversLoad;
      // Phones draw only the larger streams.
      rivers = lite ? lines.filter((l) => l.max > 120) : lines;
      await content;
      engine.setTerrain(terrain, { lake: terrain.lakeMask(lakes), climate: terrain.climate() });
      data.terrain = terrain;
      camera.setTerrain(terrain);
      views = viewPresets();
      camera.flyTo(presetView(views.overview), { instant: true });
      // A theme may hide rivers; journey paths still follow them.
      const drawRivers = () => engine.setRivers(effects.river === false ? [] : rivers);
      drawRivers();
      ready = true;
      loadingBar.style.width = '92%';
      attribution.textContent = terrain.attribution?.short || '';
      if (terrain.attribution?.url) attribution.href = terrain.attribution.url;
      applyContent();
      atmoAt = 0;
      refreshAtmosphere(performance.now());
      layout();
      camera.snapShift();
      if (!applyPending() && !ctx.reducedMotion()) {
        setTimeout(() => {
          if (!selected && !journey && performance.now() - lastInput > 1200) {
            camera.flyTo(presetView(views.home), { duration: 6500 });
          }
        }, 900);
      } else if (ctx.reducedMotion() && !selected && !journey) {
        camera.flyTo(presetView(views.home), { instant: true });
      }
      lastInput = performance.now() - 2000;

      await terrain.loadDetail((p) => { if (p < 1) loadingBar.style.width = `${92 + p * 8}%`; });
      if (destroyed) return;
      const pause = () => new Promise((r) => setTimeout(r, 16));
      await pause();
      await engine.setDetail(terrain.buildAtlas(), pause);
      detailReady = true;
      await pause();
      drawRivers();
      await pause();
      labels.setPlaces(data.places, terrain);
      labels.setSelected(selected?.id);
      labels.setStops(journey?.stops.map((p) => p.id));
      updateMarkers();
      if (journey) buildLegs();
      rebake();
      if (selected && !camera.animating) {
        const view = journey ? stopView(journey.index) : placeViewParams(selected);
        camera.flyTo(view, { duration: 900, instant: ctx.reducedMotion(), onDone: startSpin });
      }
      dirty = true;
    } catch (error) {
      if (abort.signal.aborted) return;
      console.error(error);
      fail('errTerrain');
    }
  }

  function setLang() {
    labels.setLang(ctx.lang());
    paths.setLang();
    card.refresh();
    if (journey) paths.setJourney(journey);
    applyStaticText();
    updateCaption();
    layoutDirty = true;
  }

  function applyStaticText() {
    canvas.setAttribute('aria-label', tr(touchQuery.matches ? 'helpTouch' : 'help'));
    hint.textContent = tr(touchQuery.matches ? 'helpTouch' : 'help');
    for (const [button, key] of [[northButton, 'north'], [zoomIn, 'zoomIn'], [zoomOut, 'zoomOut'], [home, 'overview']]) {
      button.title = tr(key);
      button.setAttribute('aria-label', tr(key));
    }
    loadingText.textContent = tr(failure || 'loading');
  }

  labels.setLang(ctx.lang());
  applyStaticText();
  document.fonts?.ready.then(() => { labels.remeasure(); labelKey = ''; dirty = true; });
  setTimeout(() => hint.classList.add('gone'), 12000);
  load();

  return {
    show(params = {}) {
      active = true;
      if (params.place || params.route) pending = { place: params.place, route: params.route };
      resize();
      start();
      if (ready && pending) requestAnimationFrame(() => applyPending());
    },
    hide() {
      active = false;
      pausePlay();
      stop();
    },
    setLang,
  };
}
