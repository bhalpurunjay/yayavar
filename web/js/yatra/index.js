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
import { journeyProfile, measure, pointAt } from './profile.js';
import { createDoliNote, winterSeats } from './seats.js';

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
  const attribution = el('a', { class: 'yt-attribution', id: 'yt-attribution' });
  // Phones keep the map credits behind an info button.
  const creditsButton = el('button', {
    type: 'button', class: 'yt-info', 'aria-expanded': 'false', 'aria-controls': 'yt-attribution',
    onclick: () => creditsButton.setAttribute('aria-expanded', String(creditsButton.getAttribute('aria-expanded') !== 'true')),
  }, 'i');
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
  root.append(canvas, el('div', { class: 'yt-vignette', 'aria-hidden': 'true' }), labelLayer, caption, creditsButton, attribution, hint, controls,
    barProbe, dockProbe, loading);

  const data = { places: [], routes: null, media: null, seasons: null, customs: [], terrain: null, art, climate: meta.climate };
  const byId = new Map();
  let terrain = null, rivers = [], views = null, ready = false, detailReady = false, destroyed = false;
  let pending = null, active = false, selected = null, hovered = null, introDue = false;
  let journey = null, playTimer = 0, legsToken = 0;
  let walking = null;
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
    onUserInput: () => { lastInput = performance.now(); stopSpin(); interrupt(); hint.classList.add('gone'); },
    onPick: () => canvas.focus({ preventScroll: true }),
  });

  const card = createCard(root, {
    ctx, tr, data,
    onClose: () => closeCard(),
    onRoute: (routeId, placeId) => startRoute(routeId, placeId),
    onGoto: (place) => openPlace(place),
    onFly: (place) => flyToPlace(place),
    onResize: () => { layoutDirty = true; },
    onDoli: (shrine) => walkDoli(shrine),
  });
  const doliNote = createDoliNote(root, { ctx, tr, onStop: () => endDoli() });

  const paths = createPaths(root, {
    ctx, tr,
    onSelect: (id) => startRoute(id),
    onStop: (i) => { pausePlay(); goStop(i); },
    onExit: () => exitJourney(),
    onToggle: () => { layoutDirty = true; },
    onStep: (d) => { pausePlay(); step(d); },
    onPlay: () => togglePlay(),
    onPreview: (id) => previewRoute(id),
  });

  // Phones: swipe the place sheet sideways to move along the journey.
  let swipe = null;
  card.element.addEventListener('pointerdown', (e) => {
    swipe = e.pointerType !== 'mouse' && journey && !e.target.closest('a, button, .yt-tools') ? { x: e.clientX, y: e.clientY } : null;
  });
  card.element.addEventListener('pointerup', (e) => {
    if (!swipe || !journey) return;
    const dx = e.clientX - swipe.x, dy = e.clientY - swipe.y;
    swipe = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 2) {
      pausePlay();
      step(dx < 0 ? 1 : -1);
    }
  });
  card.element.addEventListener('pointercancel', () => { swipe = null; });

  // Autoplay waits while the card is being read: hovered, scrolled, touched or focused.
  card.element.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') hold('hover', true); });
  card.element.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') hold('hover', false); });
  for (const type of ['wheel', 'touchmove']) card.element.addEventListener(type, () => holdFor('scroll', 5000), { passive: true });
  card.element.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') holdFor('touch', 8000); });
  card.element.addEventListener('focusin', (e) => hold('focus', e.target.matches(':focus-visible')));
  card.element.addEventListener('focusout', () => hold('focus', false));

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
    // On phones the camera tools move into the open sheet, leaving the map clear.
    const inSheet = compact && card.open;
    if (inSheet !== (controls.parentElement === card.element)) (inSheet ? card.element : root).append(controls);
    const walkingDoli = !doliNote.element.hidden;
    root.classList.toggle('yt-walking', walkingDoli);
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
      const note = walkingDoli ? dock + doliNote.element.offsetHeight + 16 : 0;
      const raised = Math.max(dock, sheet, note);
      root.style.setProperty('--yt-sheet', `${Math.max(dock, sheet) - dock}px`);
      bottom = raised + barSpace;
    } else {
      left = panel.classList.contains('collapsed') ? 0 : panel.offsetLeft + panel.offsetWidth;
      right = card.open ? width - card.element.offsetLeft : 0;
      bottom = journey ? paths.bar.offsetHeight + 26 : doliNote.element.hidden ? 0 : doliNote.element.offsetHeight + 30;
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
      box(panel), card.open ? box(card.element) : null, inSheet ? null : box(controls), rectOf(caption),
      journey ? rectOf(paths.bar) : null, rectOf(doliNote.element), compact ? rectOf(creditsButton) : null,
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

  /** The theme may author how a place is framed (e.g. looking toward its summit). */
  function framedView(place) {
    const f = meta.framing?.[place.id];
    if (!f) return null;
    const [x, z] = f.aim ? terrain.proj.world(...f.aim) : worldOf(place);
    let yaw = (f.yaw || 0) * DEG;
    if (f.toward) {
      const [tx, tz] = terrain.proj.world(...f.toward);
      yaw = Math.atan2(tx - x, -(tz - z));
    }
    return { x, z, yaw, pitch: f.pitch * DEG, dist: f.dist * (portrait() ? 1.3 : 1), framed: true };
  }

  /* ---------- close-up patches ---------- */

  let wantedPatch = null, patchCheck = 0;

  async function wantPatch(x, z, id) {
    if (!detailReady) return;
    const patch = terrain.patchFor(x, z, id);
    if (!patch || patch.id === wantedPatch) return;
    wantedPatch = patch.id;
    if (patch.id === terrain.closeUp?.id) return;
    try {
      const data = await terrain.loadPatch(patch);
      if (abort.signal.aborted || wantedPatch !== data.id) return;
      terrain.setCloseUp(data);
      engine.setPatch(data);
      reseat();
    } catch (error) {
      console.warn('close-up unavailable', error);
      wantedPatch = null;
    }
  }

  const wantPatchFor = (place) => wantPatch(...worldOf(place), place.id);

  /** Free roaming: load the close-up under the camera once it comes near a featured site. */
  function roamPatch(now) {
    if (now - patchCheck < 700 || selected || camera.view.dist > 40) return;
    patchCheck = now;
    const c = terrain.closeUp;
    const { x, z } = camera.view;
    if (c && x > c.x0 + 2 && z > c.z0 + 2 && x < c.x0 + c.width - 2 && z < c.z0 + c.depth - 2) return;
    wantPatch(x, z);
  }

  /** Labels, lamps, paths and rivers follow the finer ground. */
  function reseat() {
    labels.reseat(terrain);
    updateMarkers();
    engine.setRivers(effects.river === false ? [] : rivers);
    if (journey?.legs.length) showLegs(journey.legs.map(liftLeg));
    showThreads();
    placeSeats();
    labelKey = '';
    dirty = true;
  }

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
    const framed = framedView(place);
    if (framed) return framed;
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
    interrupt();
    wantPatchFor(place);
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
    engine.setSprites('lamps', data.places.map((p) => {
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

  /* ---------- winter: veiled shrines, warm threads and resting palanquins ---------- */

  let seats = [], threadLines = [], noteTimer = 0, seatMonth = 0;
  const seatLines = new Map();

  /** The walking line between a shrine and its winter seat (kept for reuse). */
  function seatLine(seat) {
    const key = `${seat.shrine}|${detailReady}`;
    if (!seatLines.has(key)) seatLines.set(key, legLine(worldOf(seat.from), worldOf(seat.to), ''));
    return seatLines.get(key);
  }

  function showThreads(lines = threadLines) {
    if (!lines.length) { engine.setThreads(null); return; }
    engine.setThreads({ lines: ribbons(lines.map(liftLeg)).lines, color: [1, 0.66, 0.3], soft: true });
    dirty = true;
  }

  function placeSeats() {
    const closed = seats.filter((s) => s.closed);
    engine.setSprites('veils', closed.map((s, i) => {
      const [x, z] = worldOf(s.from);
      return { pos: [x, groundY(x, z) + 0.35, z], phase: 0, color: [i * 0.37 % 1, i * 0.61 % 1, 0], size: 2.6 };
    }));
    const resting = [...new Map(closed.filter((s) => s.to).map((s) => [s.to.id, s.to])).values()];
    engine.setSprites('dolis', resting.map((p, i) => {
      const [x, z] = worldOf(p);
      return { pos: [x, groundY(x, z) + 0.1, z], phase: i * 1.7, color: [1, 1, 1], size: 22 };
    }));
    dirty = true;
  }

  async function setupSeats() {
    seatMonth = ctx.now().getMonth() + 1;
    seats = winterSeats(data.seasons, byId, seatMonth);
    labels.setClosed(seats.filter((s) => s.closed).map((s) => s.shrine), tr('kapat'));
    placeSeats();
    threadLines = [];
    for (const seat of seats.filter((s) => s.closed && s.to)) {
      await new Promise((r) => setTimeout(r, 0));
      if (abort.signal.aborted) return;
      threadLines.push(seatLine(seat));
    }
    showThreads();
  }

  /** Walk the palanquin down to the winter seat, or in the open season back up to the shrine. */
  function walkDoli(shrine) {
    if (!ready) return;
    if (!seats.length) seats = winterSeats(data.seasons, byId, ctx.now().getMonth() + 1);
    const seat = seats.find((s) => s.shrine === shrine && s.to);
    if (!seat) return;
    if (journey) exitJourney({ keepView: true });
    closeCard();
    const [from, to] = seat.closed ? [seat.from, seat.to] : [seat.to, seat.from];
    const down = seatLine(seat);
    const line = seat.closed ? down.line : [...down.line].reverse();
    if (!seat.closed) showThreads([down]);
    doliNote.show(seat);
    clearTimeout(noteTimer);
    wantPatchFor(seat.from);
    const [ax, az] = worldOf(from), [bx, bz] = worldOf(to);
    const run = { line, acc: measure(line), doli: true, from: [ax, az] };
    walking = run;
    const end = placeViewParams(to);
    end.dist = Math.max(end.dist, 16);
    const arrived = () => {
      if (walking !== run) return;
      walking = null;
      // Stay where the palanquin came to rest and open that place's card.
      selected = to;
      labels.setSelected(to.id);
      card.show(to);
      wantPatchFor(to);
      updateMarkers();
      layoutDirty = true;
      noteTimer = setTimeout(() => doliNote.hide(), 8000);
      showThreads();
      startSpin();
    };
    const start = { x: ax, z: az, dist: 15, pitch: 30 * DEG, yaw: Math.atan2(bx - ax, -(bz - az)) };
    if (ctx.reducedMotion()) {
      camera.flyTo(end, { instant: true, onDone: arrived });
    } else {
      const length = run.acc[run.acc.length - 1];
      camera.flyTo(start, {
        duration: 2400,
        onDone: () => { if (walking === run) camera.followPath(line, end, { duration: clamp(length * 320, 6000, 14000), onDone: arrived }); },
      });
    }
    layoutDirty = true;
    dirty = true;
  }

  function endDoli() {
    clearTimeout(noteTimer);
    if (walking?.doli) {
      walking = null;
      camera.stop();
      showThreads();
    }
    if (!doliNote.element.hidden) layoutDirty = true;
    doliNote.hide();
    dirty = true;
  }

  /** Anything that takes over the camera stops autoplay and the palanquin walk. */
  function interrupt() {
    pausePlay();
    if (walking?.doli) endDoli();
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
    interrupt();
    stopSpin();
    previewToken++;
    previewing = null;
    walking = null;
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
    walking = null;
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

  function legLine(a, b, routeId) {
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const arc = d > 130 || skyRoutes.has(routeId);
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
    return { line: dense, arc, a, b, length: d };
  }

  /** Lays a leg on the ground (or arcs it through the sky). */
  function liftLeg(leg) {
    const { line: dense, arc, a, b, length: d } = leg;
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
    return { ...leg, points };
  }

  /** One ribbon per leg, with distance and leg index for the flowing light. */
  function ribbons(legs) {
    let dist = 0;
    const lines = legs.map((leg, index) => {
      const out = [];
      leg.points.forEach(([x, y, z], i) => {
        if (i) dist += Math.hypot(x - leg.points[i - 1][0], z - leg.points[i - 1][2]);
        out.push(x, y, z, 0, dist, index);
      });
      return new Float32Array(out);
    });
    return { lines, length: dist };
  }

  function showLegs(legs) {
    journey.legs = legs;
    const { lines, length } = ribbons(legs);
    pathLength = length;
    engine.setPath({ lines, color: hexColor(journey.route.color) });
    dirty = true;
  }

  const legCache = new Map();
  /** Walking lines for a route, found once (with yields so frames stay smooth). */
  async function routeLines(route, stops, stale) {
    const key = `${route.id}|${detailReady}`;
    if (legCache.has(key)) return legCache.get(key);
    const spots = stops.map(worldOf);
    const lines = [];
    for (let i = 0; i < spots.length - 1; i++) {
      await new Promise((r) => setTimeout(r, 0));
      if (stale()) return null;
      lines.push(legLine(spots[i], spots[i + 1], route.id));
    }
    legCache.set(key, lines);
    return lines;
  }

  async function buildLegs() {
    const mine = ++legsToken;
    const lines = await routeLines(journey.route, journey.stops, () => mine !== legsToken || !journey);
    if (!lines || mine !== legsToken || !journey) return;
    const legs = lines.map(liftLeg);
    const wasNew = !pathLength || journey.revealFor !== journey.route.id;
    showLegs(legs);
    journey.revealFor = journey.route.id;
    if (wasNew && !ctx.reducedMotion()) revealAnim = { start: performance.now(), ms: 2600 };
    else reveal = 1e9;
    journey.profile = journeyProfile(legs, journey.stops, terrain.heightAt);
    paths.setProfile(journey.profile);
    layoutDirty = true;
    dirty = true;
  }

  /* ---------- a ghost of a route while it is pointed at in the list ---------- */

  let previewToken = 0, previewing = null;
  async function previewRoute(id) {
    const mine = ++previewToken;
    if (!ready || journey) return;
    if (!id) {
      if (previewing) { engine.setPath(null); revealAnim = null; previewing = null; dirty = true; }
      return;
    }
    const route = data.routes?.find((r) => r.id === id);
    const stops = route?.stops.map((s) => byId.get(s)).filter(Boolean);
    if (!stops?.length) return;
    const lines = await routeLines(route, stops, () => mine !== previewToken || !!journey);
    if (!lines || mine !== previewToken || journey) return;
    const shape = ribbons(lines.map(liftLeg));
    pathLength = shape.length;
    engine.setPath({ lines: shape.lines, color: hexColor(route.color), ghost: true });
    previewing = id;
    if (!ctx.reducedMotion()) revealAnim = { start: performance.now(), ms: 1500 };
    else reveal = 1e9;
    dirty = true;
  }

  function stopView(i) {
    const place = journey.stops[i];
    const params = placeViewParams(place);
    if (params.framed) return params;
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
    dwelling = false;
    paths.dwell(null);
    walking = null;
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
    wantPatchFor(place);
    layoutDirty = true;
    updateMarkers();
    const view = stopView(i);
    const arrived = () => {
      if (!journey) return;
      walking = null;
      startSpin();
      if (journey.playing) schedule();
    };
    const k = Math.min(from, i);
    const leg = journey.legs[k];
    if (!direct && leg && !leg.arc && Math.abs(i - from) === 1 && from >= 0 && !ctx.reducedMotion()) {
      const line = i > from ? leg.line : [...leg.line].reverse();
      walking = { leg, k, reverse: i < from, acc: measure(leg.line) };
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

  /* ---------- autoplay: dwell at each stop, held while the card is read ---------- */

  let dwelling = false, dwellLeft = PLAY_DWELL, dwellFrom = 0;
  const holds = new Map();

  function schedule() {
    dwellLeft = PLAY_DWELL;
    dwelling = true;
    runDwell();
  }

  function runDwell() {
    clearTimeout(playTimer);
    if (!journey?.playing) return;
    const held = holds.size > 0 && card.open;
    paths.dwell({ ms: PLAY_DWELL, elapsed: PLAY_DWELL - dwellLeft, held });
    if (held) return;
    dwellFrom = performance.now();
    playTimer = setTimeout(() => {
      dwelling = false;
      if (!journey?.playing) return;
      if (journey.index >= journey.stops.length - 1) {
        journey.playing = false;
        paths.dwell(null);
        paths.update(journey);
        return;
      }
      goStop(journey.index + 1);
    }, dwellLeft);
  }

  function hold(reason, on) {
    const was = holds.size > 0;
    if (on) {
      if (!holds.has(reason)) holds.set(reason, 0);
    } else {
      clearTimeout(holds.get(reason));
      holds.delete(reason);
    }
    if (was === holds.size > 0 || !dwelling || !journey?.playing) return;
    if (!was) {
      clearTimeout(playTimer);
      // Leave a little time to move on after letting go.
      dwellLeft = Math.max(2500, dwellLeft - (performance.now() - dwellFrom));
    }
    runDwell();
  }

  function holdFor(reason, ms) {
    hold(reason, true);
    clearTimeout(holds.get(reason));
    holds.set(reason, setTimeout(() => hold(reason, false), ms));
  }

  function togglePlay() {
    if (!journey) return;
    journey.playing = !journey.playing;
    if (journey.playing) {
      if (journey.index >= journey.stops.length - 1) goStop(0, { direct: true });
      else goStop(journey.index + 1);
    } else {
      clearTimeout(playTimer);
      dwelling = false;
      paths.dwell(null);
      paths.update(journey);
    }
  }

  function pausePlay() {
    if (!journey?.playing) return;
    journey.playing = false;
    clearTimeout(playTimer);
    dwelling = false;
    paths.dwell(null);
    paths.update(journey);
  }

  /* ---------- camera shortcuts ---------- */

  function overview() {
    if (!views) return;
    stopSpin();
    interrupt();
    camera.flyTo(presetView(views.overview), { instant: ctx.reducedMotion() });
    dirty = true;
  }

  // Any camera shortcut replaces a journey flight (and its arrival step), so playback pauses.
  function zoom(factor) {
    stopSpin();
    interrupt();
    camera.zoomBy(factor);
  }

  function faceNorth() {
    stopSpin();
    interrupt();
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
      interrupt();
      const dx = key === 'ArrowLeft' ? -1 : key === 'ArrowRight' ? 1 : 0;
      const dy = key === 'ArrowUp' ? -1 : key === 'ArrowDown' ? 1 : 0;
      if (event.shiftKey) camera.nudge({ panX: -dx * 90, panY: -dy * 90 });
      else camera.nudge({ yaw: dx * 0.16, pitch: -dy * 0.09 });
    } else if (key === '+' || key === '=') zoom(0.7);
    else if (key === '-' || key === '_') zoom(1.42);
    else if (key === 'Home' || key === '0') overview();
    else if (key === 'n' || key === 'N') faceNorth();
    else if (key === 'Escape' && !document.body.classList.contains('mauna')) {
      if (!doliNote.element.hidden) endDoli();
      else if (card.open) closeCard();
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
    // The winter seats change with the month.
    if (seats.length && ctx.now().getMonth() + 1 !== seatMonth) setupSeats();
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

  /** The soft jyoti around the selected (or pointed-at) place. */
  function markerHalo() {
    const p = selected || (hovered && byId.get(hovered));
    if (!p || !terrain) return null;
    const [x, z] = worldOf(p);
    const c = journey ? hexColor(journey.route.color) : lampColor(p);
    // Gentler by day, so it glows around a summit without washing it out.
    const k = (selected ? 1 : 0.6) * (0.4 + 0.6 * (atmo?.night ?? 0));
    return new Float32Array([x, groundY(x, z) + 0.1, z, 0.3, c[0] * k, c[1] * k, c[2] * k, selected ? 66 : 40]);
  }

  /** The traveller's lamp while the camera walks a leg. */
  function walkerLamp() {
    if (!walking || walking.doli || !journey || camera.walk == null) return null;
    const u = walking.reverse ? 1 - camera.walk : camera.walk;
    const [x, z] = pointAt(walking.leg.line, walking.acc, u);
    const marks = journey.profile?.marks;
    if (marks) paths.walkTo(marks[walking.k].d + (marks[walking.k + 1].d - marks[walking.k].d) * u);
    return new Float32Array([x, groundY(x, z) + 0.14, z, 0.6, 1.0, 0.7, 0.32, 26]);
  }

  /** The palanquin on its way: it waits at the start while the camera flies there. */
  function walkerDoli() {
    if (!walking?.doli) return null;
    const [x, z] = camera.walk == null ? walking.from : pointAt(walking.line, walking.acc, camera.walk);
    return new Float32Array([x, groundY(x, z) + 0.1, z, 0.4, 1, 1, 1, 42]);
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

  function playIntro() {
    introDue = false;
    if (selected || journey) return;
    if (ctx.reducedMotion()) {
      camera.flyTo(presetView(views.home), { instant: true });
      return;
    }
    camera.flyTo(presetView(views.overview), { instant: true });
    lastInput = performance.now() - 2000;
    setTimeout(() => {
      if (!selected && !journey && performance.now() - lastInput > 1200) camera.flyTo(presetView(views.home), { duration: 6500 });
    }, 900);
  }

  function tick(now) {
    raf = requestAnimationFrame(tick);
    const dt = clamp((now - lastTick) / 1000, 0.001, 0.1);
    lastTick = now;
    if (engine.lost) return;
    if (now - atmoAt > 15000 || !atmo) refreshAtmosphere(now);
    if (layoutDirty) layout();
    if (!canvas.width || !ready) return;
    if (introDue) playIntro();
    if (bakeDirty && engine.baking === 0) rebake();
    if (detailReady) roamPatch(now);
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
    const interval = busy ? 0 : still ? Infinity : idle < 45000 || camera.spinning ? 31 : 64;
    if (!dirty && !busy && now - lastRender < interval) return;

    if (baking) engine.stepBake(detailReady ? 6 : 12);
    const target = snowTarget(frame);
    snow += (target - snow) * Math.min(1, dt * 1.5);
    Object.assign(frame, {
      pixel: canvas.width / Math.max(1, canvas.clientWidth),
      time: still ? 120 : (now / 1000) % 7200,
      reveal,
      stage: journey ? journey.index : -1,
      beam: markerHalo(),
      walker: walkerLamp(),
      doli: walkerDoli(),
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
    // Heavy steps take turns with the page: the view may be building while another one is on screen.
    const pause = () => new Promise((r) => setTimeout(r, 16));
    try {
      terrain = await createTerrain(mapUrl, meta, { signal: abort.signal, lite });
      const riversLoad = terrain.loadRivers().catch(() => ({ lines: [], lakes: [] }));
      await terrain.loadOverview((p) => { loadingBar.style.width = `${Math.round(p * 80)}%`; });
      await pause();
      terrain.buildOverviewBounds();
      const { lines, lakes } = await riversLoad;
      // Phones draw only the larger streams.
      rivers = lite ? lines.filter((l) => l.max > 120) : lines;
      await content;
      try {
        await engine.ready();
      } catch (error) {
        console.error(error);
        fail('errWebgl');
        return;
      }
      await pause();
      const lake = terrain.lakeMask(lakes);
      await pause();
      if (destroyed) return;
      engine.setTerrain(terrain, { lake, climate: terrain.climate() });
      data.terrain = terrain;
      camera.setTerrain(terrain);
      views = viewPresets();
      camera.flyTo(presetView(views.overview), { instant: true });
      // A theme may hide rivers; journey paths still follow them.
      const drawRivers = () => engine.setRivers(effects.river === false ? [] : rivers);
      await pause();
      drawRivers();
      await pause();
      if (destroyed) return;
      ready = true;
      loadingBar.style.width = '92%';
      attribution.textContent = terrain.attribution?.short || '';
      if (terrain.attribution?.url) attribution.href = terrain.attribution.url;
      applyContent();
      atmoAt = 0;
      refreshAtmosphere(performance.now());
      layout();
      camera.snapShift();
      // The opening flight waits for the first visible frame (the view may be warmed up while hidden).
      introDue = !applyPending();
      lastInput = performance.now() - 2000;

      await terrain.loadDetail((p) => { if (p < 1) loadingBar.style.width = `${92 + p * 8}%`; });
      if (destroyed) return;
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
      setupSeats();
      rebake();
      if (selected && !camera.animating) {
        const view = journey ? stopView(journey.index) : placeViewParams(selected);
        camera.flyTo(view, { duration: 900, instant: ctx.reducedMotion(), onDone: startSpin });
      }
      if (selected) wantPatchFor(selected);
      dirty = true;
      // Warmed up while hidden: finish the light maps now, so the first visit opens at once.
      while (!active && !destroyed && !engine.lost && engine.baking) {
        engine.stepBake(8);
        await pause();
      }
    } catch (error) {
      if (abort.signal.aborted) return;
      console.error(error);
      fail('errTerrain');
    }
  }

  function setLang() {
    labels.setLang(ctx.lang());
    labels.setClosed(seats.filter((s) => s.closed).map((s) => s.shrine), tr('kapat'));
    doliNote.refresh();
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
    for (const [button, key] of [[northButton, 'north'], [zoomIn, 'zoomIn'], [zoomOut, 'zoomOut'], [home, 'overview'], [creditsButton, 'credits']]) {
      button.title = tr(key);
      button.setAttribute('aria-label', tr(key));
    }
    loadingText.textContent = tr(failure || 'loading');
  }

  labels.setLang(ctx.lang());
  applyStaticText();
  document.fonts?.ready.then(() => { labels.remeasure(); labelKey = ''; dirty = true; });
  load();
  let hintTimer = 0;

  return {
    show(params = {}) {
      active = true;
      hintTimer ||= setTimeout(() => hint.classList.add('gone'), 12000);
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
