// Live model weather for the theme's places from Open-Meteo (CC BY 4.0): one batched request, cached
// for half an hour, only while online. Shown as a station board, highest first, with a snow gauge.
import { h, s } from '../lok/dom.js';
import { weatherKind, devaLang } from './strings.js';
import { metres } from './shrines.js';

const TTL = 30 * 60e3;
const CACHE = 'aaj.weather';
const DEEP = 250; // cm of lying snow that fills the gauge

/* ---------- glyphs ---------- */

const cloudPath = 'M18 40h28a10 10 0 0 0 1-20a14 14 0 0 0-27-3a11.5 11.5 0 0 0-2 23z';

function sun(cx = 32, cy = 32, r = 11) {
  return s('g', { class: 'wx-sun' },
    s('g', { class: 'wx-rays' },
      Array.from({ length: 8 }, (_, i) => s('path', { d: `M${cx} ${cy - r - 5}v-6`, transform: `rotate(${i * 45} ${cx} ${cy})` }))),
    s('circle', { cx, cy, r, class: 'wx-disc' }));
}
const moon = (cx = 32, cy = 30) => s('g', { class: 'wx-moon' },
  s('path', { d: `M${cx + 2} ${cy - 13}a14 14 0 1 0 12 20a11 11 0 0 1-12-20z`, class: 'wx-disc' }),
  s('circle', { cx: cx + 15, cy: cy - 10, r: 1.4, class: 'wx-star' }), s('circle', { cx: cx - 18, cy: cy - 8, r: 1, class: 'wx-star two' }));

export function weatherGlyph(kind, isDay) {
  const svg = s('svg', { viewBox: '0 0 64 64', class: `wx wx-${kind}`, 'aria-hidden': 'true' });
  const cloud = (cls = 'wx-cloud') => s('path', { d: cloudPath, class: cls });
  const drops = (cls, n) => Array.from({ length: n }, (_, i) => s('path', { d: `M${22 + i * (22 / Math.max(1, n - 1))} 46l-2 6`, class: `${cls} d${i % 3}` }));
  if (kind === 'clear') svg.append(isDay ? sun() : moon());
  else if (kind === 'partly') svg.append(isDay ? sun(24, 24, 9) : moon(26, 26), cloud());
  else if (kind === 'cloudy') svg.append(s('g', { transform: 'translate(-9 -7) scale(.8)' }, cloud('wx-cloud back')), cloud());
  else if (kind === 'fog') {
    svg.append(cloud(), ...[46, 52, 58].map((y, i) => s('path', { d: `M14 ${y}h36`, class: `wx-fog f${i}` })));
  } else if (kind === 'drizzle') svg.append(cloud(), ...drops('wx-drop fine', 3));
  else if (kind === 'rain') svg.append(cloud(), ...drops('wx-drop', 4));
  else if (kind === 'storm') svg.append(cloud(), s('path', { d: 'M33 36l-7 13h7l-4 11 12-15h-7l4-9z', class: 'wx-bolt' }), ...drops('wx-drop', 2));
  else {
    svg.append(cloud(), ...[[23, 0], [33, 1], [43, 2], [28, 2], [38, 0]].map(([x, d], i) => s('g', { class: `wx-flake d${d}`, transform: `translate(${x} ${47 + (i > 2 ? 4 : 0)})` },
      s('path', { d: 'M-3 0h6M-1.5-2.6l3 5.2M1.5-2.6l-3 5.2' }))));
  }
  return svg;
}

/* ---------- data ---------- */

async function request(places) {
  const join = (key) => places.map((p) => p[key]).join(',');
  const url = 'https://api.open-meteo.com/v1/forecast'
    + `?latitude=${join('lat')}&longitude=${join('lon')}`
    + (places.every((p) => Number.isFinite(p.alt)) ? `&elevation=${join('alt')}` : '')
    + '&current=temperature_2m,apparent_temperature,weather_code,snowfall,is_day&hourly=snow_depth&timezone=Asia%2FKolkata&forecast_days=1';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(url, { signal: controller.signal, cache: 'no-store' });
    if (!response.ok) throw new Error(`open-meteo ${response.status}`);
    const body = await response.json();
    const list = Array.isArray(body) ? body : [body];
    const entries = {};
    places.forEach((place, i) => {
      const data = list[i];
      const current = data?.current;
      if (!current || typeof current.temperature_2m !== 'number') return;
      const hour = String(current.time).slice(0, 13);
      const at = data.hourly?.time?.findIndex((time) => time.startsWith(hour)) ?? -1;
      entries[place.id] = {
        time: current.time,
        temp: current.temperature_2m,
        feels: current.apparent_temperature,
        code: current.weather_code,
        snowfall: current.snowfall || 0,
        minutes: Math.round((current.interval || 900) / 60),
        isDay: current.is_day !== 0,
        depth: at >= 0 ? data.hourly.snow_depth?.[at] ?? null : null,
      };
    });
    if (!Object.keys(entries).length) throw new Error('open-meteo returned no data');
    return entries;
  } finally {
    clearTimeout(timer);
  }
}

/* ---------- section ---------- */

export function createWeather({ ctx, shrines, onPick, onShowSky, onUpdate, formatTime, UI }) {
  const t = (v) => ctx.t(v);
  // Readings are only reused for the same places.
  const sig = shrines.map((p) => `${p.id}@${p.lat},${p.lon},${p.alt}`).join(';');
  const ordered = [...shrines].sort((a, b) => (b.alt ?? -1) - (a.alt ?? -1));
  const highest = Math.max(1, ...ordered.map((p) => p.alt || 0));
  let cache = ctx.prefs.get(CACHE, null);
  let selected = null;
  let timer = 0;
  let running = false;
  let busy = false;
  let failed = false;

  const title = h('h2', { class: 'aaj-h2' });
  const lead = h('p', { class: 'aaj-lead' });
  const columns = h('div', { class: 'aaj-wx-cols', 'aria-hidden': 'true' });
  const list = h('ul', { class: 'aaj-wx-list' });
  const status = h('p', { class: 'aaj-wx-status', 'aria-live': 'polite' });
  const refreshButton = h('button', { type: 'button', class: 'chip aaj-wx-refresh', on: { click: () => refresh(true) } });
  const credit = h('a', { href: 'https://open-meteo.com/' });
  const note = h('p', { class: 'aaj-fine' });
  const element = h('section', { class: 'aaj-section aaj-weather', 'aria-labelledby': 'aaj-wx-title' },
    h('header', { class: 'aaj-section-head' }, h('div', {}, title, lead, status), refreshButton),
    h('div', { class: 'aaj-wx-board' }, columns, list),
    h('div', { class: 'aaj-wx-foot' }, credit), note);
  title.id = 'aaj-wx-title';

  const age = () => (cache ? ctx.now().getTime() - cache.at : Infinity);
  const fresh = () => cache?.sig === sig && age() >= 0 && age() < TTL;
  const tone = (temp) => (temp <= -10 ? 'bitter' : temp <= 0 ? 'freezing' : temp <= 10 ? 'cold' : temp <= 20 ? 'mild' : 'warm');

  /** Lying snow as a gauge, and fresh snowfall only when it is measurable. */
  function gauge(entry) {
    if (!entry || entry.depth == null) return h('span', { class: 'aaj-wx-snow' });
    const cm = Math.round(entry.depth * 100);
    const lying = entry.depth >= 0.005 ? t(UI.snowDepth).replace('{v}', `${cm} cm`) : t(UI.noSnow);
    const falling = entry.snowfall >= 0.05 ? t(UI.freshSnow).replace('{v}', `${entry.snowfall.toFixed(1)} cm`).replace('{m}', entry.minutes || 15) : '';
    return h('span', { class: `aaj-wx-snow${cm > 0 ? '' : ' none'}` },
      h('span', { class: 'aaj-wx-gauge', 'aria-hidden': 'true' }, h('i', { vars: { '--depth': `${Math.min(100, (cm / DEEP) * 100)}%` } })),
      h('span', {}, lying),
      falling ? h('span', { class: 'aaj-wx-fresh' }, falling) : null);
  }

  function row(place) {
    const entry = cache?.entries?.[place.id];
    const lang = ctx.lang();
    const [primary, secondary] = lang === 'hi' ? [place.name.hi, place.name.en] : [place.name.en, place.name.hi];
    const [kind, label] = entry ? weatherKind(entry.code) : [null, null];
    const round = (v) => `${Math.round(v) || 0}°`;
    const chosen = selected === place.id;
    return h('li', { class: `aaj-wx-item${chosen ? ' chosen' : ''}`, 'data-id': place.id },
      h('button', {
        type: 'button', class: `aaj-wx ${entry ? `tone-${tone(entry.temp)}` : 'is-empty'}`, 'aria-pressed': String(chosen), 'data-id': place.id,
        on: { click: () => onPick(place.id) },
      },
      h('span', { class: 'aaj-wx-alt' }, h('span', {}, metres(place.alt)),
        h('i', { 'aria-hidden': 'true', vars: { '--h': `${((place.alt || 0) / highest) * 100}%` } })),
      h('span', { class: 'aaj-wx-name' }, primary, secondary && secondary !== primary ? h('small', { lang: devaLang(secondary) }, secondary) : null),
      h('span', { class: 'aaj-wx-sky' }, entry ? weatherGlyph(kind, entry.isDay) : weatherGlyph('cloudy', true),
        h('span', {}, entry ? t(label) : '—')),
      gauge(entry),
      h('span', { class: 'aaj-wx-temp' }, h('b', {}, entry ? round(entry.temp) : '—'),
        entry ? h('small', {}, t(UI.feels).replace('{t}', round(entry.feels))) : null)),
      chosen ? h('button', { type: 'button', class: 'aaj-wx-up', on: { click: () => onShowSky() } }, `↑ ${t(UI.seeSky)}`) : null);
  }

  function statusText() {
    const fetched = cache ? formatTime(new Date(cache.at)) : '';
    if (!ctx.prefs.get('online', true)) return cache ? t(UI.offlineCached).replace('{f}', fetched) : t(UI.onlineOff);
    if (!ctx.online()) return cache ? t(UI.offlineCached).replace('{f}', fetched) : t(UI.offline);
    if (busy) return t(UI.loading);
    if (failed) return cache ? `${t(UI.failed)} ${t(UI.offlineCached).replace('{f}', fetched)}` : t(UI.failed);
    if (!cache) return '';
    const model = Object.values(cache.entries)[0]?.time;
    const modelTime = model ? formatTime(new Date(`${model}:00+05:30`)) : '—';
    return t(UI.updated).replace('{t}', modelTime).replace('{f}', fetched);
  }

  function renderRows() {
    const focused = list.contains(document.activeElement) ? document.activeElement.closest('li')?.dataset.id : null;
    const onUp = document.activeElement?.classList.contains('aaj-wx-up');
    list.replaceChildren(...ordered.map(row));
    if (focused) list.querySelector(`li[data-id="${focused}"] ${onUp ? '.aaj-wx-up' : '.aaj-wx'}`)?.focus({ preventScroll: true });
  }

  function render() {
    title.textContent = t(UI.weatherTitle);
    lead.textContent = t(UI.weatherLead);
    refreshButton.textContent = t(UI.refresh);
    refreshButton.disabled = busy || !ctx.online();
    credit.textContent = `${t(UI.attribution)} (CC BY 4.0) ↗`;
    note.textContent = t(UI.estimates);
    columns.replaceChildren(...[UI.colAltitude, UI.colPlace, UI.colSky, UI.colSnow, UI.colTemp].map((label) => h('span', {}, t(label))));
    renderRows();
    status.textContent = statusText();
  }

  function schedule() {
    clearTimeout(timer);
    if (running) timer = setTimeout(() => refresh(false), Math.max(60e3, TTL - age()));
  }

  async function refresh(force) {
    if (busy || !ctx.online() || (!force && fresh())) {
      render();
      return;
    }
    busy = true;
    failed = false;
    render();
    try {
      cache = { at: ctx.now().getTime(), sig, entries: await request(shrines) };
      ctx.prefs.set(CACHE, cache);
    } catch (error) {
      console.warn(error);
      failed = true;
    }
    busy = false;
    render();
    onUpdate?.();
    schedule();
  }

  addEventListener('online', () => { if (running) refresh(false); });
  addEventListener('offline', () => { if (running) render(); });

  return {
    element,
    render,
    entry: (id) => cache?.entries?.[id] || null,
    select(id) {
      if (selected === id) return;
      selected = id;
      if (list.children.length) renderRows();
    },
    start() {
      running = true;
      refresh(false);
      schedule();
    },
    stop() {
      running = false;
      clearTimeout(timer);
    },
  };
}
