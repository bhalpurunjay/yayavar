// Darshan: the living landscape of the home screen. Theme words and motifs come from the theme.
import { getContext, createNoise, createQuad, programsReady, forgetPrograms } from './gl.js';
import { createScene } from './scene.js';
import { createGallery } from './gallery.js';
import { createPreparer } from './preparer.js';
import { createHearth } from './hearth.js';
import { createBell } from './bell.js';
import { createCloth } from './cloth.js';
import { createLintel } from './lintel.js';
import { createDiyas } from './diyas.js';
import { createSnow } from './snow.js';
import { createVerses } from './verses.js';
import { createAudio } from './audio.js';
import { createTend } from './tend.js';
import { bandOf, createGrade, gradeAt, moonAt } from './time.js';
import { themeStrings, PHASES } from './strings.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => t * t * (3 - 2 * t);
const IDLE_AFTER = 10000;
const HUD_FADES_AFTER = 8000;
const CURSOR_HIDES_AFTER = 3000;
const WIPES = 20;
const NARROW = 700;
const SHORT = 520;
const TINY = 720;
// threads tied along the bell's bracket: [offset from the bell, length]
const THREADS = [[-80, 92], [-62, 130], [66, 106], [86, 70], [107, 120]];
const PHONE_THREADS = [[-38, 56], [-27, 84], [33, 62]];

const icon = (path) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;

const TEMPLATE = `
<div class="sx" role="group">
  <canvas class="sx-canvas" aria-hidden="true"></canvas>
  <div class="sx-shade" aria-hidden="true"></div>
  <div class="sx-dock" aria-hidden="true"></div>
  <figure class="sx-verse" data-side="left">
    <blockquote><p class="sx-deva" lang="sa"></p></blockquote>
    <p class="sx-roman" lang="sa-Latn"></p>
    <p class="sx-meaning"></p>
    <figcaption><a class="sx-source"></a>
      <button type="button" class="sx-next-verse">${icon('M20 12a8 8 0 1 1-2.6-5.9M20 4v5h-5')}</button></figcaption>
    <button type="button" class="sx-unfold" aria-expanded="false"></button>
  </figure>
  <button type="button" class="sx-hit sx-bell"></button>
  <button type="button" class="sx-hit sx-dhuni" aria-pressed="false" aria-describedby="sx-dhuni-hint">
    <svg class="sx-hold" viewBox="0 0 270 250" aria-hidden="true">
      <path class="sx-hold-track" d="M135 143A128 54 0 1 1 134.9 143Z"/>
      <path class="sx-hold-fill" d="M135 143A128 54 0 1 1 134.9 143Z" pathLength="1" stroke-dasharray="1 1" stroke-dashoffset="1"/>
    </svg>
  </button>
  <div class="sx-sheet">
    <button type="button" class="sx-grab" aria-expanded="true"><i aria-hidden="true"></i></button>
    <div class="sx-dhuni-info">
      <p class="sx-dhuni-name"><span></span><small></small></p>
      <p class="sx-dhuni-state" role="status"><i aria-hidden="true"></i><span></span></p>
      <p class="sx-dhuni-since"></p>
      <p class="sx-dhuni-hint" id="sx-dhuni-hint"></p>
    </div>
    <div class="sx-caption">
      <p class="sx-moon"><svg viewBox="-12 -12 24 24" aria-hidden="true"><circle r="10"/><path/></svg><span></span></p>
      <p class="sx-tithi-note"></p>
      <h2 class="sx-place"><span class="sx-place-deva" lang="hi"></span><span class="sx-place-latin"></span></h2>
      <p class="sx-region"></p>
      <p class="sx-season"></p>
      <p class="sx-credit"></p>
      <a class="sx-walk" href="#yatra"><span></span><small></small>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></a>
    </div>
    <div class="sx-controls">
      <button type="button" class="sx-ctl sx-prev">${icon('M14.5 6 8.5 12l6 6')}</button>
      <button type="button" class="sx-lamp">
        <svg viewBox="0 0 32 32" aria-hidden="true">
          <path class="sx-lamp-flame" d="M18.8 3.4c2.7 3.5 4 6.2 4 8.6a3.8 3.8 0 0 1-7.6 0c0-2.5 1.4-5.1 3.6-8.6z"/>
          <path class="sx-lamp-bowl" d="M3 18.4h22.4l4.6-2.7c-.8 6.3-6.6 11.1-14.6 11.1-7.1 0-11.8-3.6-12.4-8.4z"/>
          <path class="sx-lamp-rim" d="M3 18.4h22.4l4.6-2.7"/>
        </svg>
        <span class="sx-lamp-text"><b></b><small></small></span>
        <kbd aria-hidden="true">D</kbd>
      </button>
      <button type="button" class="sx-ctl sx-next">${icon('M9.5 6l6 6-6 6')}</button>
      <button type="button" class="sx-ctl sx-keep" aria-pressed="false">${icon('M9 4h6l-.6 6 3.1 3.2H6.5L9.6 10 9 4zm3 9.2V20')}</button>
      <button type="button" class="sx-ctl sx-help" aria-expanded="false" aria-controls="sx-hints">?</button>
    </div>
  </div>
  <div class="sx-hints" id="sx-hints"></div>
</div>`;

function element(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter((child) => child != null));
  return node;
}

/**
 * The theme's words (content/ui-darshan.json) and motifs (art/darshan.js). Both are optional; without
 * them the view speaks and draws neutrally. theme.json can point elsewhere with art.darshan.
 */
function loadTheme(ctx) {
  const words = ctx.load('ui-darshan').catch(() => ({}));
  const art = ctx.theme?.art;
  // theme.json may set art.darshan (null for none); otherwise a theme with its own words is asked for motifs
  const path = art && 'darshan' in art ? art.darshan : ctx.theme?.content?.['ui-darshan'] && 'art/darshan.js';
  const motifs = path
    ? import(new URL(ctx.asset(path), document.baseURI).href).then((module) => module.default || {}, () => ({}))
    : Promise.resolve({});
  return Promise.all([words, motifs]);
}

// Text that may hold Devanagari gets lang="hi" so the right glyph shapes are used.
function setText(node, text) {
  node.textContent = text;
  if (/[\u0900-\u097f]/.test(text)) node.lang = 'hi';
  else node.removeAttribute('lang');
}

/** Expanding rings (water ripples, bell waves) packed as x, y, age, strength. */
function createPulses(count, decay) {
  const data = new Float32Array(count * 4);
  const power = new Float32Array(count);
  let next = 0;
  return {
    data,
    add(x, y, strength) {
      const i = next++ % count;
      data[i * 4] = x;
      data[i * 4 + 1] = y;
      data[i * 4 + 2] = 0;
      data[i * 4 + 3] = power[i] = strength;
    },
    update(dt) {
      for (let i = 0; i < count; i++) {
        if (!power[i]) continue;
        data[i * 4 + 2] += dt;
        let w = power[i] * Math.exp(-data[i * 4 + 2] * decay);
        if (w < 0.02) w = power[i] = 0;
        data[i * 4 + 3] = w;
      }
    },
  };
}

/** Where the pointer has cleared mist and cloud, like breath on glass; it fogs back over a few seconds. */
function createWipes() {
  const data = new Float32Array(WIPES * 4);
  let next = 0;
  let lastX = -1e4;
  let lastY = -1e4;
  return {
    data,
    add(x, y, radius) {
      if (Math.hypot(x - lastX, y - lastY) < radius * 0.35) return;
      lastX = x;
      lastY = y;
      data.set([x, y, 1, radius], (next++ % WIPES) * 4);
    },
    update(dt) {
      for (let i = 2; i < data.length; i += 4) data[i] = Math.max(0, data[i] - dt / 3.5);
    },
  };
}

function moonPath(elongation) {
  const waxing = elongation < Math.PI;
  const crescent = Math.cos(elongation) > 0;
  const rx = Math.abs(Math.cos(elongation) * 10).toFixed(2);
  const limb = waxing ? 1 : 0;
  const terminator = waxing === crescent ? 0 : 1;
  return `M0 -10A10 10 0 0 ${limb} 0 10A${rx} 10 0 0 ${terminator} 0 -10Z`;
}

export async function mount(root, ctx) {
  root.innerHTML = TEMPLATE;
  const $ = (selector) => root.querySelector(selector);
  const el = {
    box: $('.sx'), canvas: $('.sx-canvas'), dock: $('.sx-dock'), verse: $('.sx-verse'), bell: $('.sx-bell'),
    dhuni: $('.sx-dhuni'), sheet: $('.sx-sheet'), grab: $('.sx-grab'), dhuniState: $('.sx-dhuni-state span'),
    dhuniHint: $('.sx-dhuni-hint'), lamp: $('.sx-lamp'), lampSub: $('.sx-lamp-text small'), caption: $('.sx-caption'),
    moonBox: $('.sx-moon'), moonShape: $('.sx-moon path'), moonText: $('.sx-moon span'), tithiNote: $('.sx-tithi-note'),
    placeDeva: $('.sx-place-deva'), placeLatin: $('.sx-place-latin'), region: $('.sx-region'),
    season: $('.sx-season'), credit: $('.sx-credit'), walk: $('.sx-walk'), walkSub: $('.sx-walk small'),
    walkLead: $('.sx-walk span'), fireName: $('.sx-dhuni-name span'), fireSub: $('.sx-dhuni-name small'),
    lampName: $('.sx-lamp-text b'), hints: $('.sx-hints'), controls: $('.sx-controls'), prev: $('.sx-prev'),
    next: $('.sx-next'), keep: $('.sx-keep'), help: $('.sx-help'), nextVerse: $('.sx-next-verse'), unfold: $('.sx-unfold'),
  };
  const coarse = window.matchMedia('(pointer: coarse)');
  const [words, motifs] = await loadTheme(ctx);
  const T = themeStrings(words);
  const effects = ctx.theme?.effects || {};
  const river = effects.river !== false;
  // pennants are a theme effect (its motifs give colours, else plain linen); a lintel replaces them
  const pennants = effects.pennants && !motifs.lintel
    ? motifs.pennants || { colours: [[0.76, 0.72, 0.64], [0.58, 0.64, 0.72]], order: [0, 1] } : null;
  el.box.classList.toggle('no-river', !river);
  if (motifs.cursor) el.box.style.setProperty('--cursor-water', `url("data:image/svg+xml,${encodeURIComponent(motifs.cursor)}") 16 22, pointer`);

  const state = {
    shown: false, introduced: false, lost: false, live: false, band: null, minute: -1, month: 0, moon: null, clock: 0,
    mauna: document.body.classList.contains('mauna'), presence: 1, fire: 1, fireTarget: 1, lastInput: performance.now(),
    windPointer: 0, gust: 0, quality: 1, layoutKey: '', clothKey: '', narrow: false, short: false, frameMs: 17, slow: 0,
    moonX: 0.69, moonTarget: 0.69, lampFloor: 0, holding: false, idle: false, still: false, explicit: false, water: river,
  };
  const layout = {
    scale: 1, bar: 76, drop: 0, hearth: { x: 0, y: 0, r: 90 }, bell: { x: 0, y: 0, chain: 60, height: 118 },
    lintel: { x0: 0, x1: 0, y: 0, hook: 0, scale: 1 },
  };
  const origin = { x: 0, y: 0 };
  const grade = createGrade();
  const rings = createPulses(6, 0.95);
  const waves = createPulses(3, 1.25);
  const wipes = createWipes();
  const frame = {
    width: 0, height: 0, dpr: 1, time: Math.random() * 600, snowTime: Math.random() * 600, waterY: 1, foot: 1, wet: 1,
    scale: 1, calm: 0, a: null, fit: new Float32Array(4), cloud: 1, wipes: wipes.data, grade,
    lightX: 0, lightY: 0, moon: new Float32Array(4), moonPhase: 0, diyas: new Float32Array(36),
    rings: rings.data, waves: waves.data, fire: new Float32Array(4), mistLevel: 1, wind: 0, windOffset: 0,
  };
  const scratch = new Float32Array(4);
  const centre = { x: 0, y: 0 };
  let picture;
  let places = new Map();
  let seasons = null;
  let contentAt = 0;
  let hintsFor = 0;

  const audio = createAudio(motifs.drone);
  const preparer = createPreparer();
  const verses = createVerses(el.verse, ctx, { place: () => placeVerse(), afterRender: () => fitVerse() });

  const gl = getContext(el.canvas);
  let parts = null;

  function initGL() {
    createNoise(gl);
    const quad = createQuad(gl);
    const scene = createScene(gl, quad);
    const events = { show: onPicture, leave: onLeave };
    parts = {
      scene,
      gallery: createGallery(gl, quad, ctx, scene.blank, events, motifs.painting, preparer),
      hearth: createHearth(gl, quad, motifs.hearth),
      bell: createBell(gl, quad, onStrike, motifs.emblem),
      cloth: createCloth(gl, { pennants, threads: motifs.threads, bracket: !motifs.lintel }),
      lintel: motifs.lintel ? createLintel(gl, quad, motifs.lintel) : null,
      diyas: createDiyas(gl, quad, motifs.petals),
      snow: createSnow(gl),
    };
    parts.gallery.hold(state.holding);
  }

  // Without WebGL the words and controls still work over a still photograph.
  function fallBack() {
    parts = null;
    el.box.classList.add('no-gl');
    verses.arrive(1);
    ctx.load('media').then((media) => {
      const photo = media.photos?.[0];
      if (photo) el.box.style.backgroundImage = `url("${ctx.asset(photo.file)}")`;
    }, () => {});
    setInterval(() => {
      if (!state.shown) return;
      tickClock(false);
      verses.update(1);
    }, 1000);
  }

  /* ---------- content ---------- */

  function loadContent() {
    const now = performance.now();
    if (now < contentAt || (places.size && seasons)) return;
    contentAt = now + 60000;
    ctx.load('places').then((data) => {
      places = new Map((data.places || []).map((place) => [place.id, place]));
      renderCaption(false);
    }, () => {});
    ctx.load('seasons').then((data) => {
      seasons = data;
      renderMoon();
      renderCaption(false);
    }, () => {});
  }

  /* ---------- words on screen ---------- */

  function renderMoon() {
    const moon = state.moon;
    if (!moon) return;
    el.moonShape.setAttribute('d', moonPath(moon.elongation));
    let text = ctx.t(PHASES[moon.phase]);
    // a theme with a lunar calendar names the tithi (tithi.1 .. tithi.30, paksha.*)
    const tithi = words[`tithi.${moon.tithi}`] || words[`tithi.${((moon.tithi - 1) % 15) + 1}`];
    if (tithi) {
      const paksha = moon.tithi === 15 || moon.tithi === 30 ? '' : `${ctx.t(words[`paksha.${moon.paksha}`])} `;
      text = `${paksha.trimStart()}${ctx.t(tithi)} · ${text}`;
    }
    el.moonText.textContent = text;
    el.moonBox.title = `${ctx.t(T.moonLabel)}: ${Math.round(moon.illumination * 100)}% ${ctx.t(T.lit)}`;
    const note = seasons?.tithi?.[moon.tithi];
    el.tithiNote.textContent = note ? ctx.t(note) : '';
  }

  function renderCaption(animate) {
    if (picture === undefined) return;
    const meta = picture;
    const place = meta?.place ? places.get(meta.place) : null;
    // a photo's caption is its own short headline; else the place's names, else the title
    const caption = meta?.caption ? ctx.t(meta.caption) : '';
    const deva = caption ? (ctx.lang() === 'hi' ? caption : '') : place?.name?.hi ?? (meta ? '' : T.paintedName.hi);
    const latin = caption ? (ctx.lang() === 'hi' ? '' : caption) : place?.name?.en ?? (meta ? meta.title || '' : T.paintedName.en);
    setText(el.placeDeva, deva);
    el.placeLatin.textContent = latin;
    el.caption.classList.toggle('is-untitled', Boolean(caption) || Boolean(meta && !place));
    el.caption.classList.toggle('is-long', (Boolean(caption) || !place) && latin.length > 30);
    const seat = place && seasons?.winterSeats?.find((w) => w.shrine === meta.place && w.months?.includes(state.month + 1));
    const winter = seat ? `${ctx.t(T.winterSeat)}: ${ctx.t(seat.seat)}` : '';
    el.region.textContent = place ? ctx.t(place.region) : meta ? '' : ctx.t(motifs.painting ? T.paintedRegion : T.skyRegion);
    el.season.textContent = winter;
    if (meta) {
      const author = meta.author || meta.title || '';
      const who = meta.sourceUrl ? element('a', { href: meta.sourceUrl, textContent: author }) : author;
      const license = meta.license && meta.licenseUrl ? element('a', { href: meta.licenseUrl, textContent: meta.license }) : meta.license;
      el.credit.replaceChildren(element('span', { textContent: `${ctx.t(T.photo)} · ` }), who, license ? ' · ' : '', license || '');
    } else el.credit.replaceChildren();
    // only places the theme actually describes can be walked to
    el.walk.hidden = !place;
    el.walk.href = place ? `#yatra?place=${encodeURIComponent(meta.place)}` : '#yatra';
    if (animate) {
      el.caption.classList.remove('is-on');
      void el.caption.offsetWidth;
      el.caption.classList.add('is-on');
    }
  }

  // With the launcher the dhuni keeps the laptop awake; in a browser it can only hold the screen on.
  const tend = createTend({
    box: el.box, button: el.dhuni, ring: $('.sx-hold-fill'), state: el.dhuniState, since: $('.sx-dhuni-since'),
    hint: el.dhuniHint, ctx, words: T, coarse,
  });

  function renderDhuni() {
    tend.render();
    state.fireTarget = tend.level;
    audio.setFire(state.fireTarget);
  }

  function renderHints() {
    if (coarse.matches) {
      const lead = !river ? T.touchHintDry : state.water ? T.touchHint : T.touchHintGhat;
      el.hints.replaceChildren(element('span', { className: 'sx-hint-lead', textContent: ctx.t(lead) }));
      return;
    }
    const list = [['← →', T.hintView], ['H', T.hintKeep], ['V', T.hintVerse], ['D', state.water ? T.hintLamp : T.hintLampGhat],
      ['B', T.hintBell], ['↵', T.hintFire], ['S', T.hintSound], ['M', T.hintMauna]];
    el.hints.replaceChildren(
      ...(river ? [element('span', { className: 'sx-hint-lead', textContent: ctx.t(state.water ? T.hintLead : T.hintLeadGhat) })] : []),
      ...list.filter(([key]) => river || key !== 'D')
        .map(([key, label]) => element('span', {}, element('kbd', { textContent: key }), ctx.t(label))),
    );
  }

  // the words for the river or the ghat, whichever the picture stands above
  function renderFooting() {
    el.box.dataset.foot = state.water ? 'water' : 'ghat';
    const label = ctx.t(state.water ? T.lampButton : T.lampButtonGhat);
    el.lamp.setAttribute('aria-label', label);
    el.lamp.title = label;
    const sub = state.water ? T.lampSub : T.lampSubGhat;
    el.lampSub.textContent = ctx.t(sub);
    renderHints();
  }

  function renderLabels() {
    el.box.setAttribute('aria-label', ctx.t(T.scene));
    el.box.dataset.lang = ctx.lang();
    setText(el.fireName, ctx.t(T.fire));
    el.fireSub.textContent = ctx.t(T.fireRoman);
    setText(el.lampName, ctx.t(T.lamp));
    setText(el.walkLead, ctx.t(T.walkLead));
    el.walkSub.textContent = ctx.t(T.walk);
    const titled = [[el.bell, T.bellButton], [el.prev, T.prevView], [el.next, T.nextView], [el.keep, T.keepView],
      [el.help, T.help], [el.nextVerse, T.nextVerse]];
    for (const [node, label] of titled) {
      node.setAttribute('aria-label', ctx.t(label));
      node.title = ctx.t(label);
    }
    el.grab.setAttribute('aria-label', ctx.t(T.sheetToggle));
    setText(el.unfold, ctx.t(T.meaning));
    renderFooting();
  }

  function toggleHints(on = !el.hints.classList.contains('is-on')) {
    el.hints.classList.toggle('is-on', on);
    el.help.setAttribute('aria-expanded', String(on));
    hintsFor = on ? 14 : 0;
  }

  /* ---------- composition ---------- */

  // the picture stands on the water line; a ghat sits a little lower so temples show more
  const footOf = (slot) => frame.waterY + (river && slot?.water === false ? layout.drop : 0);

  // uv = p * fit.xy + fit.zw, covering the sky above the foot line with a slow drift and gentle parallax.
  function fitFor(slot, out, px, py) {
    const { width, calm, scale } = frame;
    const foot = footOf(slot);
    const drift = calm ? 0 : Math.min(slot.age / 110, 1);
    const zoom = Math.max(width / slot.imageWidth, foot / slot.imageHeight) * (1.045 + 0.07 * drift);
    const dw = slot.imageWidth * zoom;
    const dh = slot.imageHeight * zoom;
    const sway = calm ? 0 : scale;
    // narrow screens see a slice of the picture, so keep its subject centred
    const hold = state.narrow ? 0 : 0.5;
    const ox = clamp((width - dw) * slot.focalX * hold + (width * 0.5 - slot.focalX * dw) * (1 - hold)
      + Math.sin(slot.age * 0.023) * 14 * sway + px, width - dw, 0);
    const oy = clamp(foot * 0.4 - slot.focalY * dh + Math.sin(slot.age * 0.017 + 1.3) * 6 * sway + py, foot - dh, 0);
    out[0] = 1 / dw;
    out[1] = 1 / dh;
    out[2] = -ox / dw;
    out[3] = -oy / dh;
  }

  function focusOfPicture() {
    const slot = parts?.gallery.focus;
    if (!slot || !frame.width) return null;
    fitFor(slot, scratch, 0, 0);
    centre.x = (slot.focalX - scratch[2]) / scratch[0] / frame.width;
    centre.y = (slot.focalY - scratch[3]) / scratch[1] / footOf(slot);
    return centre;
  }

  // Mean brightness, detail and open sky of the picture behind a screen rectangle.
  function behind(slot, x0, y0, x1, y1) {
    const stats = slot.stats;
    if (!stats) return { light: 0.35, busy: 0.02, open: 1 };
    fitFor(slot, scratch, 0, 0);
    const column = (x) => clamp(Math.floor((x * scratch[0] + scratch[2]) * stats.columns), 0, stats.columns - 1);
    const row = (y) => clamp(Math.floor((Math.min(y, footOf(slot)) * scratch[1] + scratch[3]) * stats.rows), 0, stats.rows - 1);
    let light = 0;
    let busy = 0;
    let open = 0;
    let count = 0;
    for (let gy = row(y0); gy <= row(y1); gy++) {
      for (let gx = column(x0); gx <= column(x1); gx++) {
        light += stats.lum[gy * stats.columns + gx];
        busy += stats.busy[gy * stats.columns + gx];
        open += stats.open[gy * stats.columns + gx];
        count++;
      }
    }
    return { light: light / count, busy: busy / count, open: open / count };
  }

  // The verse goes where the picture is quietest, preferably open sky and away from the subject.
  // Returns false when every spot is busy, so the verse can wait for a calmer picture.
  function placeVerse() {
    const focus = focusOfPicture();
    if (!focus) return true;
    const slot = parts.gallery.focus;
    const { width, height } = frame;
    const floating = !state.narrow && !state.short;
    const w = el.verse.offsetWidth || Math.min(590, width * 0.37);
    const h = el.verse.offsetHeight || height * 0.3;
    const inset = clamp(width * 0.058, 28, 134);
    const bellBottom = layout.bell.y + layout.bell.chain + layout.bell.height * 1.35;
    let best = null;
    for (const side of floating ? ['left', 'right', 'center'] : ['center']) {
      const x = side === 'left' ? inset : side === 'right' ? width - inset - w : (width - w) / 2;
      for (const level of floating ? [0.05, 0.13, 0.23] : [0.12]) {
        let top = layout.bar + height * level;
        if (side === 'right' && x + w > layout.lintel.x0) top = Math.max(top, bellBottom);
        if (floating && top + h > footOf(slot) - 24) continue;
        const spot = behind(slot, x, top, x + w, top + h);
        let score = spot.busy * 9 + spot.light * 0.6 - spot.open * 0.45 + level * 0.4;
        if (side === 'center') score += 0.16;
        else if ((focus.x <= 0.5) === (side === 'left')) score += 0.14;
        if (!best || score < best.score) best = { ...spot, side, top, score };
      }
    }
    best ??= { ...behind(slot, inset, layout.bar, inset + w, layout.bar + h), side: 'left', top: layout.bar + 12, score: 1 };
    el.verse.dataset.side = best.side;
    el.verse.style.setProperty('--vy', `${Math.round(best.top)}px`);
    el.verse.style.setProperty('--veil', clamp(0.14 + best.light * 0.5 + best.busy * 7 - best.open * 0.12, 0.2, 0.74).toFixed(2));
    el.box.style.setProperty('--glare', clamp((slot.stats?.mean ?? 0.3) * (slot.gain ?? 1), 0, 0.6).toFixed(2));
    return best.open > 0.6 || best.busy < 0.03;
  }

  // On phones and short screens a long verse gives up lines until it clears the controls below it.
  function fitVerse() {
    delete el.verse.dataset.fit;
    if (!state.short) return;
    const limit = el.controls.offsetTop - 6;
    for (let fit = 1; fit <= 4 && el.verse.offsetTop + el.verse.offsetHeight > limit; fit++) el.verse.dataset.fit = String(fit);
  }

  // Cloud is closing over the picture: its words step back with it.
  function onLeave() {
    el.caption.classList.remove('is-on');
    verses.leave();
  }

  function onPicture(meta) {
    picture = meta ?? null;
    state.water = river && parts.gallery.front.water !== false;
    frame.foot = footOf(parts.gallery.front);
    parts.diyas.keepAfloat(frame.foot + 16 * frame.scale, Math.max(frame.foot + 18 * frame.scale, state.lampFloor));
    renderCaption(true);
    renderFooting();
    const focus = focusOfPicture();
    if (focus) state.moonTarget = state.narrow ? 0.62 : focus.x > 0.55 ? 0.3 : 0.69;
    verses.arrive(state.introduced ? 1.3 : 0.6);
    if (!state.mauna) audio.toll();
  }

  function relayout(force = false) {
    const width = root.clientWidth;
    const height = root.clientHeight;
    if (!width || !height) return;
    const ratio = window.devicePixelRatio || 1;
    const narrow = width <= NARROW;
    const dock = el.dock.offsetHeight;
    const sheet = narrow ? el.sheet.offsetHeight : 0;
    const key = `${width} ${height} ${ratio} ${dock} ${sheet}`;
    if (!force && key === state.layoutKey) return;
    state.layoutKey = key;
    const wasNarrow = state.narrow;
    state.narrow = narrow;

    const rect = root.getBoundingClientRect();
    origin.x = rect.left;
    origin.y = rect.top;
    const bar = document.getElementById('topbar')?.offsetHeight || 76;
    const short = !narrow && height < SHORT;
    state.short = short;
    const s = clamp(Math.min(width / 1920, height / 1200), 0.62, 1.4);
    // cap total pixels too: soft mist and water need no more, and the machine may run for hours
    const dpr = Math.min(ratio, 1.5, Math.sqrt(4.2e6 / (width * height))) * state.quality;
    Object.assign(frame, { width, height, scale: s, dpr });
    const canvasWidth = Math.round(width * frame.dpr);
    const canvasHeight = Math.round(height * frame.dpr);
    if (el.canvas.width !== canvasWidth || el.canvas.height !== canvasHeight) {
      el.canvas.width = canvasWidth;
      el.canvas.height = canvasHeight;
    }
    layout.scale = s;
    layout.bar = bar;
    const { hearth, bell, lintel } = layout;
    let cloth;
    el.box.classList.toggle('is-tiny', narrow && height < TINY);
    if (narrow) {
      const top = el.sheet.getBoundingClientRect().top - rect.top;
      frame.waterY = Math.round(Math.min(height * 0.66, top - (height < TINY ? 80 : 104)));
      layout.drop = 0;
      Object.assign(hearth, { x: 66, y: top - 30, r: 40 });
      Object.assign(bell, { x: width - 44, y: bar + 8, chain: 18, height: 52 });
      Object.assign(lintel, { x0: bell.x - 66, x1: width + 16, y: bell.y + 1, hook: bell.x, scale: 0.6 });
      state.lampFloor = top - 16;
      state.moonTarget = state.moonX = 0.62;
      cloth = {
        scale: 0.56,
        rope: { x0: -14, y0: bar + 82, x1: width * 0.62, y1: bar - 30 },
        flags: 6,
        rod: { x0: bell.x - 52, x1: width + 16, y: lintel.y - 2, hook: bell.x },
        threads: PHONE_THREADS.map(([dx, length]) => ({ x: bell.x + dx * 0.9, length: length * 0.7 })),
      };
    } else if (short) {
      const floor = height - dock;
      frame.waterY = Math.round(floor * 0.73);
      layout.drop = Math.round((floor - frame.waterY) * 0.1);
      Object.assign(hearth, { x: 80, y: floor - 40, r: 36 });
      Object.assign(bell, { x: width - 64, y: bar + 8, chain: 14, height: 46 });
      Object.assign(lintel, { x0: bell.x - 70, x1: width + 16, y: bell.y + 1, hook: bell.x, scale: 0.55 });
      state.lampFloor = floor - 14;
      cloth = {
        scale: 0.5,
        rope: { x0: -14, y0: bar + 70, x1: width * 0.27, y1: bar - 28 },
        flags: 6,
        rod: { x0: bell.x - 46, x1: width + 16, y: lintel.y - 2, hook: bell.x },
        threads: PHONE_THREADS.map(([dx, length]) => ({ x: bell.x + dx * 0.9, length: length * 0.6 })),
      };
    } else {
      const floor = height - dock;
      frame.waterY = Math.round(floor * 0.795);
      layout.drop = Math.round((floor - frame.waterY) * 0.14);
      const r = Math.max(94 * s, 62);
      Object.assign(hearth, { x: Math.max(198 * s, r * 2.05), y: floor - Math.max(108 * s, 72), r });
      const k = Math.max(s, 0.72);
      Object.assign(bell, { x: width - Math.max(152 * s, 112), y: bar + 16 * k, chain: 36 * k, height: Math.max(88 * s, 68) });
      Object.assign(lintel, { x0: bell.x - 150 * k, x1: width + 16, y: bell.y + 1, hook: bell.x, scale: k });
      state.lampFloor = floor - 40 * s;
      cloth = {
        scale: k,
        rope: { x0: -14, y0: bar + 172 * k, x1: 470 * k, y1: bar - 40 },
        flags: width < 1500 ? 8 : 9,
        rod: { x0: bell.x - 92 * k, x1: width + 16, y: lintel.y - 2, hook: bell.x },
        threads: THREADS.map(([dx, length]) => ({ x: bell.x + dx * k * 0.86, length: length * k * 0.72 })),
      };
    }
    // a theme without a river keeps the picture to the bottom edge
    if (!river) {
      frame.waterY = height;
      layout.drop = 0;
    }
    frame.foot = footOf(parts?.gallery.front);
    if (narrow) el.box.style.setProperty('--sheet', `${sheet}px`);
    const vars = {
      '--hx': `${hearth.x}px`, '--hy': `${hearth.y}px`, '--hr': `${hearth.r}px`, '--bx': `${bell.x}px`,
      '--by': `${bell.y}px`, '--bc': `${bell.chain}px`, '--bh': `${bell.height}px`, '--river': `${height - frame.waterY}px`,
    };
    for (const [name, value] of Object.entries(vars)) el.box.style.setProperty(name, value);
    parts?.diyas.keepAfloat(frame.foot + 16 * s, Math.max(frame.foot + 18 * s, state.lampFloor));
    parts?.scene.resize(width, height);
    parts?.gallery.setView(width, height, frame.waterY);
    const clothKey = JSON.stringify(cloth);
    if (force || clothKey !== state.clothKey) {
      state.clothKey = clothKey;
      parts?.cloth.setLayout(cloth);
    }
    if (wasNarrow !== narrow) renderCaption(false);
    placeVerse();
    fitVerse();
    arrangeBottom();
  }

  // Keep the controls clear of the words beside them: nudge them sideways, or raise them to the
  // shoreline when there is no room between.
  function arrangeBottom() {
    if (state.narrow) {
      el.box.classList.remove('is-raised');
      el.box.style.removeProperty('--shift');
      return;
    }
    const info = el.dhuniState.getBoundingClientRect();
    const caption = el.caption.getBoundingClientRect();
    const width = el.controls.offsetWidth;
    if (!info.width || !width) return;
    const centred = (frame.width - width) / 2;
    const min = info.right - origin.x + 20;
    const max = (caption.width > 0 ? caption.left - origin.x : frame.width) - 20 - width;
    const raised = max < min;
    el.box.classList.toggle('is-raised', raised);
    el.box.style.setProperty('--shift', `${raised ? 0 : Math.round(clamp(centred, min, max) - centred)}px`);
  }

  function tickClock(force) {
    const now = ctx.now();
    const band = bandOf(now);
    gradeAt(now, grade);
    const minute = Math.floor(now.getTime() / 60000);
    if (force || minute !== state.minute) {
      state.minute = minute;
      state.moon = moonAt(now);
      state.month = now.getMonth();
      renderMoon();
    }
    if (band !== state.band) {
      state.band = band;
      el.box.dataset.band = band;
      parts?.gallery.setBand(band);
      verses.setBand(band);
      renderCaption(false);
    }
    frame.calm = ctx.reducedMotion() ? 1 : 0;
    frame.mistLevel = (effects.mist ?? 0.45) / 0.6;
    tend.tick();
    loadContent();
  }

  /* ---------- moments ---------- */

  const wake = () => { state.lastInput = performance.now(); };

  function bellCentre() {
    const angle = parts.bell.motion.angle;
    const length = layout.bell.chain + layout.bell.height * 0.62;
    centre.x = layout.bell.x + Math.sin(angle) * length;
    centre.y = layout.bell.y + Math.cos(angle) * length;
    return centre;
  }

  function onStrike(strength) {
    const at = bellCentre();
    waves.add(at.x, at.y, strength * (frame.calm ? 0.3 : 1));
    audio.ring(strength, state.explicit);
  }

  // A click or key on the bell always sounds it, even while the soundscape is off.
  function ringBell() {
    audio.poke();
    state.explicit = true;
    if (parts) parts.bell.ring(1);
    else audio.ring(1, true);
    state.explicit = false;
    wake();
  }

  function floatLamp(x, y) {
    if (!parts || !river) return;
    const { foot, height, width, scale: s } = frame;
    const wet = state.water;
    const px = clamp(x, layout.hearth.x + layout.hearth.r * 2.3, width - (state.narrow ? 24 : 60));
    const py = clamp(y, foot + 16 * s, Math.max(foot + 18 * s, state.lampFloor));
    const depth = lerp(0.62, 1.22, clamp((py - foot) / Math.max(1, height - foot), 0, 1));
    parts.diyas.place(px, py, depth);
    if (wet) rings.add(px, py + 10 * s * depth, 1);
    audio.plip(wet);
    verses.request('diya');
    wake();
  }

  function floatLampAnywhere() {
    const { width, foot } = frame;
    const x = state.narrow ? 0.42 + Math.random() * 0.34 : 0.27 + Math.random() * 0.36;
    floatLamp(width * x, foot + (state.lampFloor - foot) * (0.2 + Math.random() * 0.45));
  }

  function changeView(direction) {
    if (parts?.gallery.step(direction)) wake();
  }

  function setHold(on) {
    state.holding = on;
    parts?.gallery.hold(on);
    el.keep.setAttribute('aria-pressed', String(on));
    ctx.toast(ctx.t(on ? T.kept : T.released));
  }

  // A mouse or touch click leaves no focus ring behind for the next key press (keyboard focus stays).
  function dropFocus(event) {
    if (event.detail > 0) event.currentTarget.blur();
  }

  /* ---------- input: mouse, touch and keys ---------- */

  const pointer = { x: -1e4, y: -1e4, vx: 0, vy: 0, inside: false, strength: 0, at: 0 };
  const aim = { x: 0, y: 0, sx: 0, sy: 0 };
  const ripple = { x: 0, y: 0 };
  let overBell = false;
  let press = null;

  function track(event) {
    const x = event.clientX - origin.x;
    const y = event.clientY - origin.y;
    const now = performance.now();
    if (pointer.inside && now - pointer.at < 150) {
      const dt = Math.max(now - pointer.at, 8) / 1000;
      pointer.vx = lerp(pointer.vx, (x - pointer.x) / dt, 0.5);
      pointer.vy = lerp(pointer.vy, (y - pointer.y) / dt, 0.5);
    } else pointer.vx = pointer.vy = 0;
    pointer.x = x;
    pointer.y = y;
    pointer.inside = true;
    pointer.at = now;
  }

  function release() {
    pointer.inside = false;
    aim.x = aim.y = 0;
    overBell = false;
  }

  el.box.addEventListener('pointerdown', (event) => {
    pointer.inside = false;
    track(event);
    wake();
  }, { passive: true });
  el.box.addEventListener('pointermove', (event) => {
    track(event);
    const { x, y } = pointer;
    aim.x = (x / frame.width) * 2 - 1;
    aim.y = (y / frame.height) * 2 - 1;
    const overFoot = y > frame.foot + 6;
    el.box.classList.toggle('over-water', river && overFoot && event.target === el.canvas);
    if (state.water && y > frame.foot + 8 && Math.hypot(x - ripple.x, y - ripple.y) > 56 * frame.scale) {
      rings.add(x, y, 0.3);
      ripple.x = x;
      ripple.y = y;
    }
    if (!overFoot && y > layout.bar) wipes.add(x, y, (66 + Math.min(54, Math.hypot(pointer.vx, pointer.vy) / 18)) * Math.max(frame.scale, 0.7));
    if (parts) {
      const at = bellCentre();
      const near = Math.hypot(x - at.x, y - at.y) < layout.bell.height * 0.55;
      if (near && !overBell && !state.mauna && Math.abs(pointer.vx) > 120) parts.bell.push(pointer.vx);
      overBell = near;
    }
    wake();
  }, { passive: true });
  el.box.addEventListener('pointerleave', release);
  el.box.addEventListener('pointercancel', release);
  el.box.addEventListener('pointerup', (event) => {
    audio.poke();
    if (event.pointerType !== 'mouse') release();
  });

  // On the canvas a swipe changes the view, a tap on the water or ghat sets a lamp and a tap on the sky stirs the wind.
  el.canvas.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    press = { id: event.pointerId, x: event.clientX - origin.x, y: event.clientY - origin.y, at: performance.now() };
    if (state.water && press.y > frame.foot) rings.add(press.x, press.y, 0.4);
  });
  el.canvas.addEventListener('pointerup', (event) => {
    if (!press || event.pointerId !== press.id) return;
    const x = event.clientX - origin.x;
    const y = event.clientY - origin.y;
    const dx = x - press.x;
    const dy = y - press.y;
    const ms = performance.now() - press.at;
    press = null;
    if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.5 && ms < 900) changeView(dx < 0 ? 1 : -1);
    else if (Math.hypot(dx, dy) < 14 && ms < 700) {
      if (y > frame.foot) floatLamp(x, y);
      else state.gust += (x < frame.width / 2 ? 1 : -1) * 90;
    }
  });
  el.canvas.addEventListener('pointercancel', () => { press = null; });

  el.bell.addEventListener('click', (event) => {
    ringBell();
    dropFocus(event);
  });
  el.dhuni.addEventListener('click', (event) => {
    wake();
    dropFocus(event);
  });
  el.dhuni.addEventListener('pointerdown', wake);
  el.lamp.addEventListener('click', floatLampAnywhere);
  el.prev.addEventListener('click', () => changeView(-1));
  el.next.addEventListener('click', () => changeView(1));
  el.keep.addEventListener('click', () => setHold(!state.holding));
  el.help.addEventListener('click', () => toggleHints());
  el.nextVerse.addEventListener('click', () => {
    verses.next();
    wake();
  });
  for (const button of [el.lamp, el.prev, el.next, el.keep, el.help, el.nextVerse]) button.addEventListener('click', dropFocus);
  function unfoldVerse(open = !el.verse.classList.contains('is-open')) {
    el.verse.classList.toggle('is-open', open);
    el.unfold.setAttribute('aria-expanded', String(open));
  }
  el.unfold.addEventListener('click', (event) => {
    event.stopPropagation();
    unfoldVerse();
  });
  el.verse.addEventListener('click', (event) => {
    if (state.narrow && !event.target.closest('a, button')) unfoldVerse();
  });
  el.walk.addEventListener('click', (event) => {
    event.preventDefault();
    if (picture?.place) ctx.navigate('yatra', { place: picture.place });
  });

  // Phone bottom sheet: tap the handle or swipe to fold it away.
  function foldSheet(folded) {
    el.sheet.classList.toggle('is-folded', folded);
    el.grab.setAttribute('aria-expanded', String(!folded));
    ctx.prefs.set('darshan.sheetFolded', folded);
    relayout();
  }
  let swipe = null;
  el.sheet.addEventListener('pointerdown', (event) => { swipe = event.clientY; });
  el.sheet.addEventListener('pointerup', (event) => {
    if (swipe !== null && state.narrow && Math.abs(event.clientY - swipe) > 28) foldSheet(event.clientY > swipe);
    swipe = null;
  });
  el.grab.addEventListener('click', () => foldSheet(!el.sheet.classList.contains('is-folded')));

  document.addEventListener('keydown', (event) => {
    if (!state.shown || event.ctrlKey || event.altKey || event.metaKey || event.repeat) return;
    const target = /** @type {Element} */ (event.target);
    if (target.closest?.('input, textarea, select, dialog')) return;
    audio.poke();
    const key = event.key.toLowerCase();
    if (key === 'b') ringBell();
    else if (key === 'd') floatLampAnywhere();
    else if ((key === 'arrowleft' || key === 'arrowright') && !target.closest?.('[role="radiogroup"]')) {
      changeView(key === 'arrowleft' ? -1 : 1);
    } else if (key === 'h') setHold(!state.holding);
    else if (key === 'v') verses.next();
    else if (key === '?' || key === '/') toggleHints();
    else if (key === 'enter') {
      // Enter tends the fire from anywhere that has no action of its own
      if (target.closest?.('button, a, summary, [tabindex]')) return;
      el.dhuni.focus({ preventScroll: true });
      tend.keyDown(event);
    } else return;
    wake();
  });

  /* ---------- loop ---------- */

  function step(dt) {
    state.clock += dt;
    if (state.clock >= 1) {
      state.clock = 0;
      tickClock(false);
    }
    if (hintsFor > 0) {
      hintsFor -= dt;
      if (hintsFor <= 0) toggleHints(false);
    }
    const quiet = performance.now() - state.lastInput;
    const idle = quiet > HUD_FADES_AFTER;
    if (idle !== state.idle) {
      state.idle = idle;
      el.box.classList.toggle('is-idle', idle);
    }
    const still = state.mauna && quiet > CURSOR_HIDES_AFTER;
    if (still !== state.still) {
      state.still = still;
      el.box.classList.toggle('is-still', still);
    }
    const fade = Math.exp(-dt * 7);
    pointer.vx *= fade;
    pointer.vy *= fade;
    const speed = pointer.inside ? Math.min(1, Math.hypot(pointer.vx, pointer.vy) / 700) : 0;
    pointer.strength += (speed - pointer.strength) * Math.min(1, dt * 6);
    const follow = 1 - Math.exp(-dt * 2.2);
    aim.sx += (aim.x - aim.sx) * follow;
    aim.sy += (aim.y - aim.sy) * follow;
    state.windPointer = clamp(state.windPointer * Math.exp(-dt * 0.9) + (pointer.inside ? pointer.vx : 0) * dt * 0.09, -150, 150);
    state.gust *= Math.exp(-dt * 0.8);
    frame.wind = state.windPointer + state.gust;
    frame.windOffset += (14 * frame.scale + frame.wind * 0.9) * dt * (frame.calm ? 0.3 : 1);
    frame.time = (frame.time + dt) % 21600;
    frame.snowTime = (frame.snowTime + dt * (frame.calm ? 0.35 : 1)) % 21600;
    state.fire += (state.fireTarget - state.fire) * (1 - Math.exp(-dt * 1.3));
    state.presence += ((state.mauna ? 0 : 1) - state.presence) * (1 - Math.exp(-dt * 1.8));
    state.moonX += (state.moonTarget - state.moonX) * (1 - Math.exp(-dt * 0.7));
    frame.wet += ((state.water ? 1 : 0) - frame.wet) * (1 - Math.exp(-dt * 2.4));
    if (Math.abs(frame.wet - (state.water ? 1 : 0)) < 0.004) frame.wet = state.water ? 1 : 0;
    rings.update(dt);
    waves.update(dt);
    wipes.update(dt);
    const { gallery, bell, cloth, diyas } = parts;
    gallery.update(dt, frame.calm);
    bell.update(dt, frame.calm ? 0 : frame.wind);
    cloth.update(dt, frame.wind, frame.calm ? null : pointer, frame.calm);
    diyas.update(dt, frame);
    verses.update(dt);
    render();
  }

  function render() {
    const { scene, gallery, cloth, lintel, bell, diyas, hearth, snow } = parts;
    const s = layout.scale;
    const calm = frame.calm;
    const a = gallery.front;
    frame.a = a;
    frame.foot = footOf(a);
    frame.cloud = ease(gallery.veil);
    const px = calm ? 0 : -aim.sx * 15 * s;
    const py = calm ? 0 : -aim.sy * 9 * s;
    fitFor(a, frame.fit, px, py);

    const illumination = state.moon?.illumination ?? 0;
    frame.moon[0] = state.moonX * frame.width + px * 0.25;
    frame.moon[1] = layout.bar + frame.waterY * 0.12 + py * 0.25;
    frame.moon[2] = 27 * s;
    frame.moon[3] = illumination > 0.02 ? grade.moon : 0;
    frame.moonPhase = state.moon?.elongation ?? 0;
    const byMoon = frame.moon[3] * illumination > grade.sun;
    frame.lightX = byMoon ? frame.moon[0] : grade.lightX * frame.width;
    frame.lightY = byMoon ? frame.moon[1] : grade.lightY * frame.waterY;
    const flicker = 0.92 + 0.05 * Math.sin(frame.time * 11.3) + 0.03 * Math.sin(frame.time * 23.1);
    // the flames sink while the fire is held down to be banked
    const flame = state.fire * (1 - 0.6 * ease(tend.progress));
    frame.fire.set([layout.hearth.x, layout.hearth.y, flame * flicker, layout.hearth.r]);
    diyas.write(frame.diyas);

    scene.drawMist(frame);
    gl.viewport(0, 0, el.canvas.width, el.canvas.height);
    scene.draw(frame);
    lintel?.draw(frame, layout.lintel, flame, state.presence);
    cloth.draw(frame, state.presence);
    bell.draw(frame, layout.bell, flame, state.presence);
    diyas.draw(frame);
    hearth.draw(frame, layout.hearth, flame);
    const flakes = 440 * ((effects.snow ?? 0) / 0.55) * (motifs.snowByMonth?.[state.month] ?? 1) * (calm ? 0.2 : 1);
    snow.draw(frame, flakes, 0.3 + 0.7 * state.presence, pointer);
  }

  let raf = 0;
  let last = 0;

  function checkReady() {
    try {
      if (!programsReady(gl)) return false;
    } catch (error) {
      console.error(error);
      cancelAnimationFrame(raf);
      raf = 0;
      fallBack();
      return false;
    }
    state.live = true;
    el.box.classList.add('is-live');
    return true;
  }

  function loop(now) {
    raf = requestAnimationFrame(loop);
    if (!state.live && !checkReady()) return;
    const idle = now - state.lastInput > IDLE_AFTER;
    const gap = now - last;
    if (last && gap < (idle || frame.calm ? 29 : 13)) return;
    const elapsed = last ? gap / 1000 : 1 / 60;
    last = now;
    if (!idle && !frame.calm) watchSpeed(elapsed);
    step(Math.min(elapsed, 0.1));
  }

  // Lower the render resolution if frames stay under about 25 fps, so hours of running stay cool.
  // (30 fps alone is no sign of strain: power saving caps the browser there.)
  function watchSpeed(elapsed) {
    state.frameMs += (Math.min(elapsed, 0.2) * 1000 - state.frameMs) * 0.05;
    state.slow = state.frameMs > 40 ? state.slow + elapsed : Math.max(0, state.slow - elapsed);
    if (state.slow > 5 && state.quality > 0.67) {
      state.quality -= 0.17;
      state.slow = 0;
      state.frameMs = 17;
      relayout(true);
    }
  }

  function setRunning() {
    const run = state.shown && !document.hidden && !state.lost && Boolean(parts);
    if (run && !raf) {
      last = 0;
      raf = requestAnimationFrame(loop);
    } else if (!run && raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
    if (!state.shown || document.hidden) tend.cancel();
    audio.setActive(state.shown && !document.hidden);
  }

  /* ---------- wiring ---------- */

  try {
    if (gl) initGL();
  } catch (error) {
    console.error(error);
    parts = null;
  }
  if (!parts) fallBack();
  el.canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    state.lost = true;
    setRunning();
  });
  el.canvas.addEventListener('webglcontextrestored', () => {
    state.lost = false;
    state.live = false;
    parts?.gallery.dispose();
    forgetPrograms(gl);
    try {
      initGL();
    } catch (error) {
      console.error(error);
      return;
    }
    // A hidden view cannot be measured now: forget the old layout so the next one sizes the new parts.
    state.layoutKey = '';
    state.clothKey = '';
    relayout(true);
    parts.gallery.setBand(state.band);
    if (picture?.id) parts.gallery.request({ photo: picture.id });
    setRunning();
  });

  ctx.bus.on('awake', renderDhuni);
  ctx.bus.on('visibility', setRunning);
  ctx.bus.on('sound', (on) => {
    audio.setEnabled(on);
    wake();
  });
  ctx.bus.on('mauna', (on) => {
    state.mauna = on;
    verses.setMauna(on);
    // the mouse click that led here should not leave a focus mark glowing in the silence
    if (on && root.contains(document.activeElement)) /** @type {HTMLElement} */ (document.activeElement).blur();
  });
  coarse.addEventListener?.('change', () => {
    renderHints();
    renderDhuni();
  });
  const observer = new ResizeObserver(() => {
    relayout();
    arrangeBottom();
  });
  for (const node of [root, el.sheet, el.dhuniState, el.caption, el.controls]) observer.observe(node);

  if (ctx.prefs.get('darshan.sheetFolded', true)) {
    el.sheet.classList.add('is-folded');
    el.grab.setAttribute('aria-expanded', 'false');
  }
  renderLabels();
  renderDhuni();
  state.fire = state.fireTarget;

  return {
    show(params = {}) {
      state.shown = true;
      state.lastInput = performance.now();
      relayout();
      tickClock(true);
      if (params.photo || params.place) parts?.gallery.request(params);
      if (!state.introduced) requestAnimationFrame(() => {
        state.introduced = true;
        el.box.classList.add('is-ready');
      });
      setRunning();
    },
    hide() {
      state.shown = false;
      setRunning();
    },
    setLang() {
      renderLabels();
      renderDhuni();
      renderMoon();
      renderCaption(false);
      verses.setLang();
      relayout();
    },
  };
}
