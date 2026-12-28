// Darshan: the living landscape of the home screen. Theme words and motifs come from the theme.
import { getContext, createNoise, createQuad, programsReady, forgetPrograms } from './gl.js';
import { createScene } from './scene.js';
import { createGallery } from './gallery.js';
import { createHearth } from './hearth.js';
import { createBell } from './bell.js';
import { createCloth } from './cloth.js';
import { createDiyas } from './diyas.js';
import { createSnow } from './snow.js';
import { createVerses } from './verses.js';
import { createAudio } from './audio.js';
import { bandOf, createGrade, gradeAt, moonAt } from './time.js';
import { themeStrings, PHASES } from './strings.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => t * t * (3 - 2 * t);
const IDLE_AFTER = 10000;
const NARROW = 700;
const SHORT = 520;
const TINY = 720;
// threads tied along the bell's bracket: [offset from the bell, length]
const THREADS = [[-80, 92], [-62, 130], [66, 106], [86, 70], [107, 120]];
const PHONE_THREADS = [[-38, 56], [-27, 84], [33, 62]];

const TEMPLATE = `
<div class="sx" role="group">
  <canvas class="sx-canvas" aria-hidden="true"></canvas>
  <div class="sx-shade" aria-hidden="true"></div>
  <div class="sx-dock" aria-hidden="true"></div>
  <figure class="sx-verse" data-side="left">
    <blockquote><p class="sx-deva" lang="sa"></p></blockquote>
    <p class="sx-roman" lang="sa-Latn"></p>
    <p class="sx-meaning"></p>
    <figcaption><a class="sx-source"></a></figcaption>
  </figure>
  <button type="button" class="sx-hit sx-bell"></button>
  <button type="button" class="sx-hit sx-dhuni" aria-pressed="false"></button>
  <div class="sx-sheet">
    <button type="button" class="sx-grab" aria-expanded="true"><i aria-hidden="true"></i></button>
    <div class="sx-dhuni-info">
      <p class="sx-dhuni-name"><span></span><small></small></p>
      <p class="sx-dhuni-state" role="status"><i aria-hidden="true"></i><span></span></p>
      <p class="sx-dhuni-hint"></p>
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
  </div>
  <button type="button" class="sx-lamp">
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <path class="sx-lamp-flame" d="M18.8 3.4c2.7 3.5 4 6.2 4 8.6a3.8 3.8 0 0 1-7.6 0c0-2.5 1.4-5.1 3.6-8.6z"/>
      <path class="sx-lamp-bowl" d="M3 18.4h22.4l4.6-2.7c-.8 6.3-6.6 11.1-14.6 11.1-7.1 0-11.8-3.6-12.4-8.4z"/>
      <path class="sx-lamp-rim" d="M3 18.4h22.4l4.6-2.7"/>
    </svg>
    <span class="sx-lamp-text"><b></b><small></small></span>
    <kbd aria-hidden="true">D</kbd>
  </button>
  <div class="sx-hints"></div>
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
    lampName: $('.sx-lamp-text b'), hints: $('.sx-hints'),
  };
  const coarse = window.matchMedia('(pointer: coarse)');
  const [words, motifs] = await loadTheme(ctx);
  const T = themeStrings(words);
  const effects = ctx.theme?.effects || {};
  const river = effects.river !== false;
  // pennants are a theme effect; its motifs give their colours, or a plain linen
  const pennants = effects.pennants ? motifs.pennants || { colours: [[0.76, 0.72, 0.64], [0.58, 0.64, 0.72]], order: [0, 1] } : null;
  el.box.classList.toggle('no-river', !river);

  const state = {
    shown: false, introduced: false, lost: false, live: false, band: null, minute: -1, month: 0, moon: null, clock: 0,
    mauna: document.body.classList.contains('mauna'), presence: 1, fire: 1, fireTarget: 1, lastInput: performance.now(),
    windPointer: 0, gust: 0, quality: 1, layoutKey: '', clothKey: '', narrow: false, short: false, frameMs: 17, slow: 0,
    moonX: 0.69, moonTarget: 0.69, lampFloor: 0,
  };
  const layout = { scale: 1, bar: 76, hearth: { x: 0, y: 0, r: 90 }, bell: { x: 0, y: 0, chain: 60, height: 118 } };
  const origin = { x: 0, y: 0 };
  const grade = createGrade();
  const rings = createPulses(6, 0.95);
  const waves = createPulses(3, 1.25);
  const frame = {
    width: 0, height: 0, dpr: 1, time: Math.random() * 600, snowTime: Math.random() * 600, waterY: 1, scale: 1, calm: 0,
    a: null, b: null, mix: 0, fitA: new Float32Array(4), fitB: new Float32Array(4), grade,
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
  const verses = createVerses(el.verse, ctx, { beforeShow: () => placeVerse(), afterRender: () => fitVerse() });

  const gl = getContext(el.canvas);
  let parts = null;

  function initGL() {
    createNoise(gl);
    const quad = createQuad(gl);
    const scene = createScene(gl, quad);
    parts = {
      scene,
      gallery: createGallery(gl, quad, ctx, scene.blank, onPicture, motifs.painting),
      hearth: createHearth(gl, quad),
      bell: createBell(gl, quad, onStrike, motifs.emblem),
      cloth: createCloth(gl, { pennants, threads: motifs.threads }),
      diyas: createDiyas(gl, quad, motifs.petals),
      snow: createSnow(gl),
    };
  }

  // Without WebGL the words and controls still work over a still photograph.
  function fallBack() {
    parts = null;
    el.box.classList.add('no-gl');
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
    setText(el.placeDeva, place?.name?.hi ?? (meta ? '' : T.paintedName.hi));
    el.placeLatin.textContent = place?.name?.en ?? (meta ? meta.title || '' : T.paintedName.en);
    el.caption.classList.toggle('is-untitled', Boolean(meta && !place));
    el.caption.classList.toggle('is-long', !place && el.placeLatin.textContent.length > 30);
    const seat = place && seasons?.winterSeats?.find((w) => w.shrine === meta.place && w.months?.includes(state.month + 1));
    const winter = seat ? `${ctx.t(T.winterSeat)}: ${ctx.t(seat.seat)}` : '';
    const region = place ? ctx.t(place.region) : meta ? '' : ctx.t(motifs.painting ? T.paintedRegion : T.skyRegion);
    // on a phone the winter seat takes the region's line so the sheet keeps its height
    el.region.textContent = state.narrow && winter ? winter : region;
    el.region.classList.toggle('is-winter', state.narrow && Boolean(winter));
    el.season.textContent = state.narrow ? '' : winter;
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
  function renderDhuni() {
    const bridge = ctx.bridge.state();
    // a browser or phone without the Screen Wake Lock has no launcher to suggest
    const web = Boolean(bridge.web) || (!bridge.available && (coarse.matches || /Mac|iPhone|iPad/.test(navigator.userAgent)));
    const mode = !bridge.available ? 'preview' : bridge.awake ? 'lit' : 'banked';
    state.fireTarget = mode === 'banked' || (web && mode === 'preview') ? 0 : 1;
    audio.setFire(state.fireTarget);
    el.box.dataset.dhuni = state.fireTarget ? mode : 'banked';
    el.box.dataset.web = String(web);
    el.dhuni.setAttribute('aria-pressed', String(mode === 'lit'));
    el.dhuni.setAttribute('aria-label', ctx.t(web ? T.fireButtonWeb : T.fireButton));
    let text;
    if (mode === 'preview') text = ctx.t(web ? T.unsupportedWeb : T.preview);
    else if (mode === 'banked') text = ctx.t(web ? T.bankedWeb : T.banked);
    else if (web) text = ctx.t(T.awakeWeb);
    else {
      const battery = bridge.battery != null ? ctx.t(T.onBattery).replace('{n}', bridge.battery) : ctx.t(T.onBatteryUnknown);
      text = `${ctx.t(T.awake)} · ${bridge.onAc !== false ? ctx.t(T.onAc) : battery}`;
    }
    el.dhuniState.textContent = text;
    const hint = mode === 'lit' ? (coarse.matches ? T.tapBank : T.bankHint) : (coarse.matches ? T.tapLight : T.lightHint);
    el.dhuniHint.textContent = mode === 'preview' && !web ? '' : ctx.t(hint);
  }

  function renderHints() {
    if (coarse.matches) {
      el.hints.replaceChildren(element('span', { className: 'sx-hint-lead', textContent: ctx.t(river ? T.touchHint : T.touchHintDry) }));
      return;
    }
    const list = [['D', T.hintLamp], ['B', T.hintBell], ['↵', T.hintFire], ['S', T.hintSound], ['M', T.hintMauna]];
    el.hints.replaceChildren(
      ...(river ? [element('span', { className: 'sx-hint-lead', textContent: ctx.t(T.hintLead) })] : []),
      ...list.filter(([key]) => river || key !== 'D')
        .map(([key, label]) => element('span', {}, element('kbd', { textContent: key }), ctx.t(label))),
    );
  }

  function showHints(seconds) {
    hintsFor = Math.max(hintsFor, seconds);
    el.hints.classList.add('is-on');
  }

  function renderLabels() {
    el.box.setAttribute('aria-label', ctx.t(T.scene));
    setText(el.fireName, ctx.t(T.fire));
    el.fireSub.textContent = ctx.t(T.fireRoman);
    el.bell.setAttribute('aria-label', ctx.t(T.bellButton));
    el.bell.title = ctx.t(T.bellButton);
    el.lamp.setAttribute('aria-label', ctx.t(T.lampButton));
    setText(el.lampName, ctx.t(T.lamp));
    el.lampSub.textContent = ctx.t(T.lampSub);
    setText(el.walkLead, ctx.t(T.walkLead));
    el.walkSub.textContent = ctx.t(T.walk);
    el.grab.setAttribute('aria-label', ctx.t(T.sheetToggle));
  }

  /* ---------- composition ---------- */

  // uv = p * fit.xy + fit.zw, covering the sky above the river with a slow drift and gentle parallax.
  function fitFor(slot, out, px, py) {
    const { width, waterY, calm, scale } = frame;
    const drift = calm ? 0 : Math.min(slot.age / 110, 1);
    const zoom = Math.max(width / slot.imageWidth, waterY / slot.imageHeight) * (1.045 + 0.07 * drift);
    const dw = slot.imageWidth * zoom;
    const dh = slot.imageHeight * zoom;
    const sway = calm ? 0 : scale;
    // narrow screens see a slice of the picture, so keep its subject centred
    const hold = state.narrow ? 0 : 0.5;
    const ox = clamp((width - dw) * slot.focalX * hold + (width * 0.5 - slot.focalX * dw) * (1 - hold)
      + Math.sin(slot.age * 0.023) * 14 * sway + px, width - dw, 0);
    const oy = clamp(waterY * 0.4 - slot.focalY * dh + Math.sin(slot.age * 0.017 + 1.3) * 6 * sway + py, waterY - dh, 0);
    out[0] = 1 / dw;
    out[1] = 1 / dh;
    out[2] = -ox / dw;
    out[3] = -oy / dh;
  }

  function focusOfPicture() {
    const slot = parts && (parts.gallery.fading ? parts.gallery.back : parts.gallery.front);
    if (!slot || !frame.width) return null;
    fitFor(slot, scratch, 0, 0);
    centre.x = (slot.focalX - scratch[2]) / scratch[0] / frame.width;
    centre.y = (slot.focalY - scratch[3]) / scratch[1] / frame.waterY;
    return centre;
  }

  // Mean brightness and detail of the picture behind a screen rectangle.
  function behind(slot, x0, y0, x1, y1) {
    const stats = slot.stats;
    if (!stats) return { light: 0.35, score: 0.35 };
    fitFor(slot, scratch, 0, 0);
    const column = (x) => clamp(Math.floor((x * scratch[0] + scratch[2]) * stats.columns), 0, stats.columns - 1);
    const row = (y) => clamp(Math.floor((Math.min(y, frame.waterY) * scratch[1] + scratch[3]) * stats.rows), 0, stats.rows - 1);
    let light = 0;
    let detail = 0;
    let count = 0;
    for (let gy = row(y0); gy <= row(y1); gy++) {
      for (let gx = column(x0); gx <= column(x1); gx++) {
        light += stats.lum[gy * stats.columns + gx];
        detail += stats.busy[gy * stats.columns + gx];
        count++;
      }
    }
    return { light: light / count, score: light / count + (detail / count) * 4 };
  }

  // The verse takes the quieter, darker side, leaning away from the photograph's subject.
  function placeVerse() {
    const focus = focusOfPicture();
    if (!focus) return;
    const slot = parts.gallery.fading ? parts.gallery.back : parts.gallery.front;
    const { width, height } = frame;
    el.verse.dataset.low = String(focus.y < 0.44);
    const top = layout.bar + height * (focus.y < 0.44 ? 0.33 : 0.18);
    const inset = clamp(width * 0.058, 28, 134);
    const reach = Math.min(590, width * 0.37);
    const subjectLeft = focus.x <= 0.5;
    const left = behind(slot, inset, top, inset + reach, top + height * 0.3);
    const right = behind(slot, width - inset - reach, top, width - inset, top + height * 0.3);
    const side = state.narrow || state.short ? 'center'
      : left.score + (subjectLeft ? 0.12 : 0) <= right.score + (subjectLeft ? 0 : 0.12) ? 'left' : 'right';
    const chosen = side === 'right' ? right : side === 'left' ? left : behind(slot, 0, top, width, top + height * 0.3);
    el.verse.dataset.side = side;
    el.verse.style.setProperty('--veil', clamp(0.26 + chosen.score * 0.9, 0.36, 0.74).toFixed(2));
    el.box.style.setProperty('--glare', clamp((slot.stats?.mean ?? 0.3) * (slot.gain ?? 1), 0, 0.6).toFixed(2));
  }

  // On phones and short screens a long verse gives up lines until it clears the controls below it.
  function fitVerse() {
    delete el.verse.dataset.fit;
    if (!state.narrow && !state.short) return;
    const below = state.narrow ? [el.lamp, el.hints.classList.contains('is-on') ? el.hints : null] : [el.lamp];
    const limit = Math.min(...below.filter((node) => node?.offsetHeight).map((node) => node.offsetTop)) - 6;
    for (let fit = 1; fit <= 4 && el.verse.offsetTop + el.verse.offsetHeight > limit; fit++) el.verse.dataset.fit = String(fit);
  }

  function onPicture(meta) {
    picture = meta ?? null;
    renderCaption(true);
    const focus = focusOfPicture();
    if (focus) state.moonTarget = state.narrow ? 0.62 : focus.x > 0.55 ? 0.3 : 0.69;
    if (!el.verse.classList.contains('is-on')) placeVerse();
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
    const { hearth, bell } = layout;
    let cloth;
    el.box.classList.toggle('is-tiny', narrow && height < TINY);
    if (narrow) {
      const top = el.sheet.getBoundingClientRect().top - rect.top;
      // very short phones give the words more sky and keep the lamp button down by the sheet
      const tiny = height < TINY;
      frame.waterY = Math.round(tiny ? top - 84 : Math.min(height * 0.64, top - 100));
      el.box.style.setProperty('--lamp', `${Math.round(height - (tiny ? top - 12 : frame.waterY - 10))}px`);
      Object.assign(hearth, { x: 70, y: top - 30, r: 40 });
      Object.assign(bell, { x: width - 46, y: bar + 10, chain: 28, height: 66 });
      state.lampFloor = top - 16;
      state.moonTarget = state.moonX = 0.62;
      cloth = {
        scale: 0.62,
        rope: { x0: -14, y0: bar + (tiny ? 54 : 82), x1: width * 0.62, y1: bar - 30 },
        flags: 6,
        rod: { x0: bell.x - 52, x1: width + 16, y: bell.y - 4, hook: bell.x },
        threads: PHONE_THREADS.map(([dx, length]) => ({ x: bell.x + dx, length })),
      };
    } else if (short) {
      const floor = height - dock;
      frame.waterY = Math.round(floor * 0.73);
      Object.assign(hearth, { x: 80, y: floor - 40, r: 36 });
      Object.assign(bell, { x: width - 72, y: bar + 8, chain: 22, height: 56 });
      state.lampFloor = floor - 14;
      cloth = {
        scale: 0.56,
        rope: { x0: -14, y0: bar + 70, x1: width * 0.27, y1: bar - 28 },
        flags: 6,
        rod: { x0: bell.x - 46, x1: width + 16, y: bell.y - 3, hook: bell.x },
        threads: PHONE_THREADS.map(([dx, length]) => ({ x: bell.x + dx * 0.9, length: length * 0.7 })),
      };
    } else {
      const floor = height - dock;
      frame.waterY = Math.round(floor * 0.795);
      const r = Math.max(94 * s, 62);
      Object.assign(hearth, { x: Math.max(198 * s, r * 2.05), y: floor - Math.max(108 * s, 72), r });
      Object.assign(bell, { x: width - Math.max(150 * s, 112), y: bar + 14 * s, chain: 60 * s, height: Math.max(118 * s, 86) });
      state.lampFloor = floor - 40 * s;
      const k = Math.max(s, 0.72);
      cloth = {
        scale: k,
        rope: { x0: -14, y0: bar + 172 * k, x1: 470 * k, y1: bar - 40 },
        flags: width < 1500 ? 8 : 9,
        rod: { x0: bell.x - 92 * k, x1: width + 16, y: bell.y - 5 * k, hook: bell.x },
        threads: THREADS.map(([dx, length]) => ({ x: bell.x + dx * k, length: length * k })),
      };
    }
    // a theme without a river keeps the picture to the bottom edge
    if (!river) frame.waterY = height;
    const vars = {
      '--hx': `${hearth.x}px`, '--hy': `${hearth.y}px`, '--hr': `${hearth.r}px`, '--bx': `${bell.x}px`,
      '--by': `${bell.y}px`, '--bc': `${bell.chain}px`, '--bh': `${bell.height}px`, '--river': `${height - frame.waterY}px`,
    };
    for (const [name, value] of Object.entries(vars)) el.box.style.setProperty(name, value);
    parts?.diyas.keepAfloat(frame.waterY + 16 * s, Math.max(frame.waterY + 18 * s, state.lampFloor));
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

  // Raise the lamp button to the shoreline when the centred spot would collide with the words beside it.
  function arrangeBottom() {
    if (state.narrow) {
      el.box.classList.remove('is-raised');
      return;
    }
    const info = el.dhuniState.getBoundingClientRect();
    const caption = el.caption.getBoundingClientRect();
    const half = el.lamp.offsetWidth / 2;
    if (!info.width || !half) return;
    const centre = frame.width / 2;
    el.box.classList.toggle('is-raised', centre - half < info.right - origin.x + 24
      || (caption.width > 0 && centre + half > caption.left - origin.x - 24));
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
    audio.ring(strength);
  }

  function floatLamp(x, y) {
    if (!parts || !river) return;
    const { waterY, height, width, scale: s } = frame;
    const px = clamp(x, layout.hearth.x + layout.hearth.r * 2.3, width - (state.narrow ? 24 : 60));
    const py = clamp(y, waterY + 16 * s, Math.max(waterY + 18 * s, state.lampFloor));
    const depth = lerp(0.62, 1.22, clamp((py - waterY) / Math.max(1, height - waterY), 0, 1));
    parts.diyas.place(px, py, depth);
    rings.add(px, py + 10 * s * depth, 1);
    audio.plip();
    verses.request('diya');
    wake();
  }

  function floatLampAnywhere() {
    const { width, waterY } = frame;
    const x = state.narrow ? 0.42 + Math.random() * 0.34 : 0.27 + Math.random() * 0.36;
    floatLamp(width * x, waterY + (state.lampFloor - waterY) * (0.2 + Math.random() * 0.45));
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
    if (y > frame.waterY + 8 && Math.hypot(x - ripple.x, y - ripple.y) > 56 * frame.scale) {
      rings.add(x, y, 0.3);
      ripple.x = x;
      ripple.y = y;
    }
    if (parts) {
      const at = bellCentre();
      const near = Math.hypot(x - at.x, y - at.y) < layout.bell.height * 0.55;
      if (near && !overBell && !state.mauna && Math.abs(pointer.vx) > 120) parts.bell.push(pointer.vx);
      overBell = near;
    }
    if (y > frame.height - 70 && Math.abs(x - frame.width / 2) < 360) showHints(6);
    wake();
  }, { passive: true });
  el.box.addEventListener('pointerleave', release);
  el.box.addEventListener('pointercancel', release);
  el.box.addEventListener('pointerup', (event) => {
    audio.poke();
    if (event.pointerType !== 'mouse') release();
  });

  // A tap (not a swipe) on the river sets a lamp; a tap on the sky stirs the wind.
  el.canvas.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    press = { id: event.pointerId, x: event.clientX - origin.x, y: event.clientY - origin.y, at: performance.now() };
    if (press.y > frame.waterY) rings.add(press.x, press.y, 0.4);
  });
  el.canvas.addEventListener('pointerup', (event) => {
    if (!press || event.pointerId !== press.id) return;
    const x = event.clientX - origin.x;
    const y = event.clientY - origin.y;
    const tap = Math.hypot(x - press.x, y - press.y) < 14 && performance.now() - press.at < 700;
    press = null;
    if (!tap) return;
    if (y > frame.waterY) floatLamp(x, y);
    else state.gust += (x < frame.width / 2 ? 1 : -1) * 90;
  });
  el.canvas.addEventListener('pointercancel', () => { press = null; });

  el.bell.addEventListener('click', () => {
    audio.poke();
    parts?.bell.ring(1);
    wake();
  });
  el.dhuni.addEventListener('click', async () => {
    wake();
    const bridge = ctx.bridge.state();
    if (!bridge.available) {
      ctx.toast(ctx.t(el.box.dataset.web === 'true' ? T.unsupportedWeb : T.previewToast));
      return;
    }
    const next = await ctx.bridge.setAwake(!bridge.awake);
    if (bridge.web && next && !next.available) ctx.toast(ctx.t(T.unsupportedWeb));
  });
  el.lamp.addEventListener('click', floatLampAnywhere);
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
    if (swipe !== null && Math.abs(event.clientY - swipe) > 28) foldSheet(event.clientY > swipe);
    swipe = null;
  });
  el.grab.addEventListener('click', () => foldSheet(!el.sheet.classList.contains('is-folded')));

  document.addEventListener('keydown', (event) => {
    if (!state.shown || event.ctrlKey || event.altKey || event.metaKey || event.repeat) return;
    if (/** @type {Element} */ (event.target).closest?.('input, textarea, select, dialog')) return;
    audio.poke();
    const key = event.key.toLowerCase();
    if (key === 'b') parts?.bell.ring(1);
    else if (key === 'd') floatLampAnywhere();
    else if (key === 'h' || event.key === '?') showHints(10);
    else return;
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
      if (hintsFor <= 0) el.hints.classList.remove('is-on');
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
    rings.update(dt);
    waves.update(dt);
    const { gallery, bell, cloth, diyas } = parts;
    gallery.update(dt);
    bell.update(dt, frame.calm ? 0 : frame.wind);
    cloth.update(dt, frame.wind, frame.calm ? null : pointer, frame.calm);
    diyas.update(dt, frame);
    verses.update(dt);
    render();
  }

  function render() {
    const { scene, gallery, cloth, bell, diyas, hearth, snow } = parts;
    const s = layout.scale;
    const calm = frame.calm;
    frame.a = gallery.front;
    frame.b = gallery.fading ? gallery.back : gallery.front;
    frame.mix = gallery.fading ? ease(Math.min(1, gallery.mix)) : 0;
    const px = calm ? 0 : -aim.sx * 15 * s;
    const py = calm ? 0 : -aim.sy * 9 * s;
    fitFor(frame.a, frame.fitA, px, py);
    fitFor(frame.b, frame.fitB, px, py);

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
    frame.fire[0] = layout.hearth.x;
    frame.fire[1] = layout.hearth.y;
    frame.fire[2] = state.fire * flicker;
    frame.fire[3] = layout.hearth.r;
    diyas.write(frame.diyas);

    scene.drawMist(frame);
    gl.viewport(0, 0, el.canvas.width, el.canvas.height);
    scene.draw(frame);
    cloth.draw(frame, state.presence);
    bell.draw(frame, layout.bell, state.fire, state.presence);
    diyas.draw(frame);
    hearth.draw(frame, layout.hearth, state.fire);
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
  });
  coarse.addEventListener?.('change', () => {
    renderHints();
    renderDhuni();
  });
  const observer = new ResizeObserver(() => {
    relayout();
    arrangeBottom();
  });
  for (const node of [root, el.sheet, el.dhuniState, el.caption, el.lamp]) observer.observe(node);

  if (ctx.prefs.get('darshan.sheetFolded', false)) {
    el.sheet.classList.add('is-folded');
    el.grab.setAttribute('aria-expanded', 'false');
  }
  renderLabels();
  renderHints();
  renderDhuni();
  state.fire = state.fireTarget;

  return {
    show(params = {}) {
      state.shown = true;
      state.lastInput = performance.now();
      relayout();
      tickClock(true);
      if (params.photo || params.place) parts?.gallery.request(params);
      if (!state.introduced) {
        state.introduced = true;
        showHints(20);
        requestAnimationFrame(() => el.box.classList.add('is-ready'));
      }
      setRunning();
    },
    hide() {
      state.shown = false;
      setRunning();
    },
    setLang() {
      renderLabels();
      renderHints();
      renderDhuni();
      renderMoon();
      renderCaption(false);
      verses.setLang();
      relayout();
    },
  };
}
