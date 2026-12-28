import { createBridge } from './bridge.js';
import { UI } from './i18n.js';

const params = new URLSearchParams(location.search);
// A window the shell opened on another display; leaving full screen there closes them all.
const companion = params.has('screen');
const VIEWS = {
  darshan: '../sanctuary/index.js',
  yatra: '../yatra/index.js',
  lok: '../lok/index.js',
  aaj: '../aaj/index.js',
};
const LANGS = ['en', 'hi', 'hl'];
const HTML_LANG = { en: 'en', hi: 'hi', hl: 'hi-Latn' };
const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll(selector));

const prefs = {
  get(key, fallback) {
    try {
      const value = localStorage.getItem('yv.' + key);
      return value === null ? fallback : JSON.parse(value);
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try { localStorage.setItem('yv.' + key, JSON.stringify(value)); } catch { /* storage unavailable */ }
  },
};

const listeners = new Map();
const bus = {
  on(event, fn) {
    if (!listeners.has(event)) listeners.set(event, new Set());
    listeners.get(event).add(fn);
    return () => listeners.get(event).delete(fn);
  },
  emit(event, data) {
    listeners.get(event)?.forEach((fn) => {
      try { fn(data); } catch (error) { console.error(error); }
    });
  },
};

const requestedTime = params.has('now') ? Date.parse(params.get('now')) : NaN;
const clockOffset = Number.isNaN(requestedTime) ? 0 : requestedTime - Date.now();
let lang = LANGS.includes(params.get('lang')) ? params.get('lang') : prefs.get('lang', 'en');
const bridge = createBridge(bus, prefs);
let theme = null;
// A theme may name the keep-awake control in its own words (theme.awake), e.g. a sacred fire.
const THEMED = {
  'dhuni.lit': 'lit', 'dhuni.banked': 'banked', 'dhuni.litToast': 'litToast', 'dhuni.bankedToast': 'bankedToast',
  'dhuni.screenToast': 'screenToast', 'dhuni.toggle': 'toggle', 'about.awake1': 'about', 'about.screen1': 'aboutScreen',
  'about.awake1.macos': 'aboutMac',
};
const ui = (key) => {
  const themed = theme?.awake?.[THEMED[key]];
  return themed?.[lang] ?? themed?.en ?? UI[lang]?.[key] ?? UI.en[key] ?? key;
};
// Some things work differently on macOS: only the system is held, from the menu bar.
const forPlatform = (key, platform) => (platform === 'macos' && UI.en[`${key}.macos`] ? `${key}.macos` : key);

async function getJSON(url) {
  const response = await fetch(url, { cache: 'no-cache' });
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return response.json();
}

let themeBase = '';
const content = new Map();
const asset = (path) => themeBase + path;

async function loadTheme() {
  let list = null;
  try { list = await bridge.themes(); } catch { /* fall back to the index file */ }
  if (!list?.length) list = (await getJSON('themes/index.json')).themes;
  const wanted = prefs.get('theme', list[0].id);
  const id = list.some((entry) => entry.id === wanted) ? wanted : list[0].id;
  themeBase = `themes/${id}/`;
  theme = await getJSON(asset('theme.json'));
  // A theme may recolour the design tokens in css/base.css, e.g. { "kesari": "#f28a1f" }.
  for (const [token, value] of Object.entries(theme.palette || {})) {
    document.documentElement.style.setProperty(`--${token}`, value);
  }
}

function load(name) {
  if (!content.has(name)) {
    const path = theme?.content?.[name];
    const request = path ? getJSON(asset(path)) : Promise.reject(new Error(`theme has no ${name}`));
    request.catch(() => content.delete(name));
    content.set(name, request);
  }
  return content.get(name);
}

let toastTimer = 0;
function toast(text) {
  const box = $('#toast');
  box.textContent = text;
  box.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => box.classList.remove('show'), 4200);
}

const ctx = {
  get theme() { return theme; },
  asset,
  load,
  lang: () => lang,
  t: (value) => (value == null ? '' : typeof value === 'string' ? value : value[lang] ?? value.en ?? value.hi ?? ''),
  bus,
  prefs,
  now: () => new Date(Date.now() + clockOffset),
  reducedMotion: () => matchMedia('(prefers-reduced-motion: reduce)').matches,
  online: () => prefs.get('online', true) && navigator.onLine,
  navigate(view, target) {
    const clean = Object.entries(target || {}).filter(([, v]) => v);
    const hash = '#' + view + (clean.length ? '?' + new URLSearchParams(clean) : '');
    if (location.hash === hash) route();
    else location.hash = hash;
  },
  openExternal: (url) => bridge.open(url),
  toast,
  bridge,
};

/* ---------- routing ---------- */

const mounted = new Map();
let current = null;

function parseHash() {
  const [id, query] = location.hash.slice(1).split('?');
  return { id: VIEWS[id] ? id : 'darshan', target: Object.fromEntries(new URLSearchParams(query || '')) };
}

async function mountView(id) {
  const root = document.getElementById('view-' + id);
  try {
    const module = await import(VIEWS[id]);
    return await module.mount(root, ctx);
  } catch (error) {
    console.error(error);
    const box = document.createElement('div');
    box.className = 'view-error glass';
    box.textContent = ui('view.error');
    root.replaceChildren(box);
    return null;
  }
}

async function route() {
  const { id, target } = parseHash();
  const switched = current !== id;
  if (switched && current) (await mounted.get(current))?.hide?.();
  current = id;

  const apply = () => {
    document.body.dataset.view = id;
    for (const section of $$('.view')) section.hidden = section.dataset.view !== id;
    for (const tab of $$('#tabs a')) {
      if (tab.dataset.view === id) tab.setAttribute('aria-current', 'page');
      else tab.removeAttribute('aria-current');
    }
  };
  if (switched && document.startViewTransition && !ctx.reducedMotion()) {
    const transition = document.startViewTransition(apply);
    // A newer navigation or a slow device skips the animation; the DOM is updated either way.
    for (const promise of [transition.ready, transition.finished]) promise.catch(() => {});
    await transition.updateCallbackDone;
  } else {
    apply();
  }

  if (!mounted.has(id)) mounted.set(id, mountView(id));
  const controller = await mounted.get(id);
  if (current !== id) return;
  controller?.show?.(target);
  bus.emit('view', id);
}

/* ---------- shell controls ---------- */

function applyLanguage() {
  document.documentElement.lang = HTML_LANG[lang];
  for (const el of $$('[data-ui]')) el.textContent = ui(el.dataset.ui);
  for (const el of $$('[data-ui-title]')) {
    el.title = ui(el.dataset.uiTitle);
    el.setAttribute('aria-label', ui(el.dataset.uiTitle));
  }
  for (const button of $$('#lang button')) {
    button.setAttribute('aria-checked', String(button.dataset.lang === lang));
  }
  renderDhuni(bridge.state());
}

function setLanguage(next) {
  if (!LANGS.includes(next) || next === lang) return;
  lang = next;
  prefs.set('lang', next);
  applyLanguage();
  for (const promise of mounted.values()) promise.then((c) => c?.setLang?.(lang));
  bus.emit('lang', lang);
}

// Only the Tauri app reports whether the system granted the request.
const refused = (state) => state.available && state.awake && state.systemHeld === false;

function renderDhuni(state) {
  const button = $('#btn-dhuni');
  const lit = state.available && state.awake && !refused(state);
  document.body.dataset.awake = String(lit);
  button.setAttribute('aria-pressed', String(state.available && state.awake));
  button.title = ui(refused(state) ? 'dhuni.refused' : 'dhuni.toggle');
  let label = state.available ? (lit ? 'dhuni.lit' : 'dhuni.banked') : 'dhuni.preview';
  if (refused(state)) label = 'dhuni.refusedLabel';
  button.querySelector('.label').textContent = ui(label);
}

let lastAwake = null;
let lastOnAc = true;
let lastRefused = false;
bus.on('awake', (state) => {
  renderDhuni(state);
  if (!state.available) return;
  if (refused(state)) {
    if (!lastRefused) toast(ui('dhuni.refused'));
  } else {
    if (lastAwake !== null && state.awake !== lastAwake) {
      const lit = state.web ? 'dhuni.screenToast' : 'dhuni.litToast';
      toast(ui(state.awake ? lit : 'dhuni.bankedToast'));
    }
    if (state.awake && state.onAc === false && lastOnAc !== false) toast(ui(forPlatform('dhuni.battery', state.platform)));
  }
  lastRefused = refused(state);
  lastAwake = state.awake;
  lastOnAc = state.onAc;
});

let soundOn = false;
function toggleSound() {
  soundOn = !soundOn;
  $('#btn-sound').setAttribute('aria-pressed', String(soundOn));
  bus.emit('sound', soundOn);
}

function toggleMauna(force) {
  const on = typeof force === 'boolean' ? force : !document.body.classList.contains('mauna');
  document.body.classList.toggle('mauna', on);
  $('#btn-mauna').setAttribute('aria-pressed', String(on));
  if (on) {
    if (current !== 'darshan') ctx.navigate('darshan');
    toast(ui('mauna.on'));
  }
  bus.emit('mauna', on);
}

// Full screen also fills every other display, each with the next view.
async function toggleFullscreen() {
  if (companion) { bridge.span(false); return; }
  if (document.fullscreenElement) { document.exitFullscreen(); return; }
  try { await document.documentElement.requestFullscreen(); } catch { return; }
  const ids = Object.keys(VIEWS);
  const next = ids.indexOf(current) + 1;
  bridge.span(true, [...ids.slice(next), ...ids.slice(0, next)], lang);
}

let spanned = false;
bus.on('awake', (state) => {
  // Closed from another display: this window leaves full screen as well.
  if (spanned && !state.spanned && !companion && document.fullscreenElement) document.exitFullscreen();
  spanned = !!state.spanned;
});
document.addEventListener('fullscreenchange', () => {
  if (!companion && !document.fullscreenElement) bridge.span(false);
});

/* ---------- about and credits ---------- */

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter(Boolean));
  return node;
}

function creditItem(item) {
  const link = item.sourceUrl ? el('a', { href: item.sourceUrl, textContent: item.title || item.id }) : item.title || item.id;
  const license = item.licenseUrl ? el('a', { href: item.licenseUrl, textContent: item.license }) : item.license;
  return el('li', {}, link, ` · ${item.author || 'unknown'} · `, license || '', item.changes ? ` · ${item.changes}` : '');
}

async function openAbout() {
  const dialog = $('#about');
  const state = bridge.state();
  const media = await load('media').catch(() => null);
  const close = el('button', { className: 'chip close', textContent: ui('about.close') });
  close.addEventListener('click', () => dialog.close());

  const screenToggle = el('button', { className: 'chip', textContent: ui('about.screen') });
  screenToggle.setAttribute('aria-pressed', String(state.keepScreenOn !== false));
  screenToggle.disabled = !state.available;
  screenToggle.addEventListener('click', async () => {
    const next = await bridge.setKeepScreenOn(screenToggle.getAttribute('aria-pressed') !== 'true');
    screenToggle.setAttribute('aria-pressed', String(next.keepScreenOn));
  });

  const onlineToggle = el('button', { className: 'chip', textContent: ui('about.online') });
  onlineToggle.setAttribute('aria-pressed', String(prefs.get('online', true)));
  onlineToggle.addEventListener('click', () => {
    const next = !prefs.get('online', true);
    prefs.set('online', next);
    onlineToggle.setAttribute('aria-pressed', String(next));
  });

  // The web app holds only the screen; on macOS the screen follows the system's settings.
  let screenChoice = screenToggle;
  if (state.web) screenChoice = null;
  else if (state.screenControl === false) screenChoice = el('span', { textContent: ui('about.screenMac') });
  const awakeNotes = state.web
    ? ['about.screen1', 'about.screen2']
    : ['about.awake1', 'about.awake2', 'about.awake3'].map((k) => forPlatform(k, state.platform));

  const data = [
    ['Weather data by Open-Meteo.com (CC BY 4.0)', 'https://open-meteo.com/'],
    ['Elevation: Terrain Tiles on AWS (Mapzen/Tilezen; SRTM, GMTED2010, ETOPO1 and others)', 'https://registry.opendata.aws/terrain-tiles/'],
    ['Astronomy Engine by Don Cross (MIT)', 'https://github.com/cosinekitty/astronomy'],
    ['Fonts: Yatra One, Tiro Devanagari Sanskrit, Noto Sans Devanagari (SIL OFL)', 'https://fonts.google.com/'],
  ];

  dialog.replaceChildren(
    close,
    el('h2', { id: 'about-title', textContent: 'यायावर · Yayavar' }),
    el('p', { textContent: theme?.about ? ctx.t(theme.about) : ui('about.intro') }),
    el('h3', { textContent: ui('about.awake') }),
    el('ul', {}, ...awakeNotes.map((k) => el('li', { textContent: ui(k) }))),
    el('div', { className: 'row' }, screenChoice, onlineToggle),
    el('p', { textContent: ui('about.respect'), className: 'respect' }),
    media?.photos?.length ? el('h3', { textContent: ui('about.photos') }) : null,
    media?.photos?.length ? el('ul', {}, ...media.photos.map(creditItem)) : null,
    media?.art?.length ? el('h3', { textContent: ui('about.art') }) : null,
    media?.art?.length ? el('ul', {}, ...media.art.map(creditItem)) : null,
    el('h3', { textContent: ui('about.data') }),
    el('ul', {}, ...data.map(([label, href]) => el('li', {}, el('a', { href, textContent: label })))),
  );
  dialog.showModal();
}

/* ---------- wiring ---------- */

for (const button of $$('#lang button')) {
  button.addEventListener('click', () => setLanguage(button.dataset.lang));
}
$('#btn-dhuni').addEventListener('click', () => {
  const state = bridge.state();
  if (!state.available) toast(ui('dhuni.previewHint'));
  else bridge.setAwake(!state.awake);
});
$('#btn-sound').addEventListener('click', toggleSound);
$('#btn-mauna').addEventListener('click', () => toggleMauna());
$('#btn-full').addEventListener('click', toggleFullscreen);
$('#btn-about').addEventListener('click', openAbout);
$('#about').addEventListener('click', (event) => { if (event.target === event.currentTarget) event.currentTarget.close(); });

document.addEventListener('click', (event) => {
  const anchor = /** @type {Element} */ (event.target).closest?.('a[href^="https://"]');
  if (!anchor) return;
  event.preventDefault();
  bridge.open(/** @type {HTMLAnchorElement} */ (anchor).href);
});

document.addEventListener('keydown', (event) => {
  const target = /** @type {Element} */ (event.target);
  if (event.ctrlKey || event.altKey || event.metaKey || target.closest('input, textarea, select, dialog')) return;
  const keys = Object.keys(VIEWS);
  const k = event.key.toLowerCase();
  if (k >= '1' && k <= String(keys.length)) ctx.navigate(keys[Number(k) - 1]);
  else if (k === 'm') toggleMauna();
  else if (k === 'f') toggleFullscreen();
  else if (k === 's') toggleSound();
  else if (k === 'l') setLanguage(LANGS[(LANGS.indexOf(lang) + 1) % LANGS.length]);
  else if (k === 'escape' && document.body.classList.contains('mauna')) toggleMauna(false);
  else if (k === 'escape' && companion) bridge.span(false);
});

document.addEventListener('visibilitychange', () => bus.emit('visibility', !document.hidden));
addEventListener('hashchange', route);

applyLanguage();
try {
  await loadTheme();
} catch (error) {
  console.error(error);
  toast(ui('view.error'));
}
await bridge.init();
await route();

// Build the heaviest view ahead of time, when the page is idle, so opening it is quick. Windows on other
// displays skip it, as each would build its own copy.
if (!companion) {
  setTimeout(() => requestIdleCallback(() => {
    if (!mounted.has('yatra')) mounted.set('yatra', mountView('yatra'));
  }, { timeout: 10000 }), 4000);
}
