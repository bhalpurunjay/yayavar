// Aaj: the day's sky over a chosen place. Panchang computed on the device, the moon of the moment with
// its tithi ring, the place's real skyline lit by the sun and moon, then the winter seats, live
// weather, this month's customs and the official portals.
import { h, s, asList, loadOptional, loadWords, loadArt, phoneQuery } from '../lok/dom.js';
import { computeDay, instant, altitudes, skyPositions, civilDate, civilKey, addDays, weekday, karanaName, IST_MS } from './panchang.js';
import {
  UI as WORDS, PAKSHA, NAKSHATRA, YOGA, KARANA, VARA, MONTH, ADHIK, RASHI, RITU, tithiName, weatherKind, devaLang,
} from './strings.js';
import { createMoon } from './moon.js';
import { createDial } from './dial.js';
import { PLAIN_ART, timeBand } from './art.js';
import { createBackdrop } from './backdrop.js';
import { drawCycle } from './daycycle.js';
import { createWeather } from './weather.js';
import { createDrawer } from './drawer.js';
import { watchedPlaces, metres } from './shrines.js';
import { winterPanorama } from './panorama.js';
import { reflectSection, customsSection, portalsSection } from './sections.js';

let astronomy = null;
function loadAstronomy() {
  if (window.Astronomy) return Promise.resolve(window.Astronomy);
  astronomy ||= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = new URL('../../vendor/astronomy.browser.min.js', import.meta.url).href;
    script.onload = () => (window.Astronomy ? resolve(window.Astronomy) : reject(new Error('Astronomy missing')));
    script.onerror = () => { astronomy = null; reject(new Error('Astronomy failed to load')); };
    document.head.append(script);
  });
  return astronomy;
}

const DAY_WORDS = { hi: ['सुबह', 'दोपहर', 'शाम', 'रात'], hl: ['subah', 'dopahar', 'shaam', 'raat'] };
const PAKSHA_SHORT = [{ en: 'Shukla', hi: 'शुक्ल', hl: 'Shukla' }, { en: 'Krishna', hi: 'कृष्ण', hl: 'Krishna' }];
const pakshaOf = (n) => (n <= 15 ? 0 : 1);
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Sun and Moon at the horizon, with an arrow for rising or setting.
const HALF_SUN = 'M2.5 19h19M7 19a5 5 0 0 1 10 0';
const CRESCENT = 'M10 6.2a7 7 0 1 0 7.8 10.9A6 6 0 0 1 10 6.2z';
const SKY_ICONS = {
  rise: `${HALF_SUN}M12 11V3.5M9 6.5l3-3 3 3`,
  set: `${HALF_SUN}M12 3.5V11M9 8l3 3 3-3`,
  moonrise: `${CRESCENT}M18.5 11V3.5M16 6l2.5-2.5L21 6`,
  moonset: `${CRESCENT}M18.5 3.5V11M16 8.5l2.5 2.5L21 8.5`,
};

export async function mount(root, ctx) {
  const t = (v) => ctx.t(v);
  const fill = (template, values) => t(template).replace(/\{(\w)\}/g, (_, key) => values[key] ?? '');
  const roman = (name) => (ctx.lang() === 'hl' ? name.hl : name.en);

  const [placesData, seasons, customsData, versesData, mediaData, A, UI] = await Promise.all([
    ...['places', 'seasons', 'customs', 'verses', 'media'].map((name) => loadOptional(ctx, name)),
    loadAstronomy().catch((error) => { console.error(error); return null; }),
    loadWords(ctx, 'ui-aaj', WORDS),
  ]);
  const art = { ...PLAIN_ART, ...await loadArt(ctx, UI.art) };
  const places = new Map(asList(placesData, 'places').map((p) => [p.id, p]));
  const customs = asList(customsData, 'customs');
  const verses = asList(versesData, 'verses');
  const media = asList(mediaData, 'photos').filter((m) => m.file);
  const shrines = watchedPlaces(UI.shrines, places, ctx.theme?.home);
  const solarMonths = UI.solarMonths || MONTH;

  const preferred = ctx.prefs.get('aaj.dham', ctx.theme?.home?.place);
  const state = { dham: shrines.find((p) => p.id === preferred) || shrines[0], key: '', sig: '', day: null, series: null, scrub: null, seat: null };
  const phone = phoneQuery();

  /* ---------- time words ---------- */

  /* Panchangs print limb end times with the seconds dropped; Sun and Moon events are rounded. */
  function clock(date, floor = false) {
    const ist = new Date((floor ? Math.floor : Math.round)(date.getTime() / 60e3) * 60e3 + IST_MS);
    const hours = ist.getUTCHours();
    const time = `${hours % 12 || 12}:${String(ist.getUTCMinutes()).padStart(2, '0')}`;
    const words = DAY_WORDS[ctx.lang()];
    if (!words) return `${time} ${hours < 12 ? 'AM' : 'PM'}`;
    return `${words[hours >= 4 && hours < 12 ? 0 : hours >= 12 && hours < 16 ? 1 : hours >= 16 && hours < 19 ? 2 : 3]} ${time}`;
  }
  const dateText = (date, options) => new Intl.DateTimeFormat(ctx.lang() === 'hi' ? 'hi-IN' : 'en-IN', { timeZone: 'Asia/Kolkata', ...options }).format(date);

  /** A time, prefixed with "tomorrow" or the date when it falls outside the civil day. */
  function when(date, floor = false) {
    const civil = state.day.civil;
    const key = civilKey(civilDate(date));
    const time = clock(date, floor);
    if (key === civilKey(civil)) return time;
    if (key === civilKey(addDays(civil, 1))) return `${t(UI.tomorrow)} ${time}`;
    return `${dateText(date, { day: 'numeric', month: 'short' })}, ${time}`;
  }
  const digits = (n) => (ctx.lang() === 'hi' ? String(n).replace(/\d/g, (d) => '०१२३४५६७८९'[d]) : String(n));

  /* ---------- skeleton ---------- */

  const backdrop = createBackdrop({ ctx, art, A, onView: () => onTerrain() });
  const whenColumn = h('div', { class: 'aaj-when' });
  const dhamButton = h('button', { type: 'button', class: 'aaj-dham', 'aria-haspopup': 'dialog', on: { click: () => openDhams() } });
  const moonCanvas = h('canvas', { class: 'aaj-moon-canvas', role: 'img' });
  const moonCaption = h('div', { class: 'aaj-moon-caption', 'aria-live': 'polite' });
  const dial = createDial({
    moon: moonCanvas,
    canTurn: () => Boolean(A),
    onTurn: (n) => showPreview(n),
    onRelease: () => endPreview(),
    step: (by) => showPreview((((preview || instant(A, ctx.now()).tithi) - 1 + by + 30) % 30) + 1),
  });
  const moonBlock = h('div', { class: 'aaj-moonblock' }, dial.stage, moonCaption);
  const limbs = h('div', { class: 'aaj-limbs' });
  const viewLine = h('div', { class: 'aaj-viewline' });
  const cycleChart = h('div', { class: 'aaj-cycle-chart' });
  const cycleTitle = h('h2', { class: 'aaj-cycle-title' });
  const cycle = h('div', { class: 'aaj-cycle' }, cycleTitle, cycleChart);
  const horizonBlock = h('div', { class: 'aaj-horizon' }, viewLine, cycle);
  const grid = h('div', { class: 'aaj-grid' }, whenColumn, moonBlock);
  const hero = h('section', { class: 'aaj-hero' }, backdrop.nodes, grid, horizonBlock);

  const dhamDrawer = createDrawer('aaj-dham-drawer', ctx.reducedMotion);
  const panchangDrawer = createDrawer('aaj-panchang-drawer', ctx.reducedMotion);
  const peek = h('button', { type: 'button', class: 'aaj-peek', 'aria-haspopup': 'dialog', on: { click: () => panchangDrawer.open() } });
  const topfade = h('div', { class: 'aaj-topfade', 'aria-hidden': 'true' });
  const bottomfade = h('div', { class: 'aaj-bottomfade', 'aria-hidden': 'true' });

  const sections = { reflect: h('div'), winter: h('div'), customs: h('div'), portals: h('div') };
  const weather = createWeather({ ctx, shrines, UI, formatTime: clock, onPick: (id) => pick(id), onShowSky: () => showSky(), onUpdate: () => updateSnow() });
  const scroller = h('div', { class: 'aaj-scroll' }, hero, sections.reflect, sections.winter, weather.element, sections.customs, sections.portals);
  root.classList.add('aaj');
  root.replaceChildren(scroller, topfade, bottomfade, peek, dhamDrawer.element, panchangDrawer.element);

  const moon = createMoon(moonCanvas);
  backdrop.setSite(state.dham);

  /* ---------- entrances ---------- */

  const seen = new Set();
  const observer = 'IntersectionObserver' in window && !ctx.reducedMotion()
    ? new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add('is-seen');
        seen.add(/** @type {HTMLElement} */ (entry.target).dataset.section);
        observer.unobserve(entry.target);
      }
    }, { root: scroller, rootMargin: '0px 0px -10% 0px' })
    : null;
  /** Sections rise into view the first time they are scrolled to. */
  function reveal(key, node) {
    node.dataset.section = key;
    if (!observer || seen.has(key)) return;
    node.classList.add('aaj-reveal');
    observer.observe(node);
  }
  reveal('weather', weather.element);

  let entrance = 0;
  function playEntrance() {
    if (ctx.reducedMotion()) return;
    clearTimeout(entrance);
    root.classList.remove('is-entering');
    void root.offsetWidth;
    root.classList.add('is-entering');
    entrance = setTimeout(() => root.classList.remove('is-entering'), 2200);
  }

  /* The panchang is a side panel on wide screens and a bottom sheet on phones. */
  function placeLimbs() {
    if (phone.matches) {
      panchangDrawer.body.append(limbs);
    } else {
      panchangDrawer.close(true);
      grid.append(limbs);
    }
  }
  phone.addEventListener?.('change', () => {
    placeLimbs();
    if (state.day) {
      renderWhen();
      renderLimbs();
    }
  });
  placeLimbs();

  let scrollFrame = 0;
  let lastTop = 0;
  scroller.addEventListener('scroll', () => {
    const top = scroller.scrollTop;
    root.classList.toggle('is-scrolled', top > 24);
    // On phones the panchang peek steps aside while reading down, and once the day chart comes up.
    if (Math.abs(top - lastTop) > 6) {
      root.classList.toggle('peek-away', top > lastTop && top > 40);
      lastTop = top;
    }
    root.classList.toggle('past-hero', top + scroller.clientHeight - 150 > horizonBlock.offsetTop);
    if (ctx.reducedMotion() || scrollFrame) return;
    // the mountains sink a little more slowly than the page, for depth
    scrollFrame = requestAnimationFrame(() => {
      scrollFrame = 0;
      const p = Math.min(scroller.scrollTop, hero.offsetHeight);
      backdrop.land.style.transform = p ? `translateY(${(p * 0.2).toFixed(1)}px)` : '';
      backdrop.sky.style.transform = p ? `translateY(${(p * 0.34).toFixed(1)}px)` : '';
      hero.style.setProperty('--sun-shift', `${(p * 0.34).toFixed(1)}px`);
    });
  }, { passive: true });

  /* ---------- data ---------- */

  function recompute() {
    const now = ctx.now();
    const civil = civilDate(now);
    const key = `${civilKey(civil)}|${state.dham.id}`;
    if (key === state.key) return false;
    state.key = key;
    if (A) {
      state.day = computeDay(A, civil, state.dham);
      state.series = altitudes(A, civil, state.day.observer);
    }
    return true;
  }

  /* ---------- left column ---------- */

  function renderWhen() {
    const now = ctx.now();
    const civil = civilDate(now);
    const lang = ctx.lang();
    const vara = VARA[state.day ? state.day.vara : weekday(civil)];
    const english = new Intl.DateTimeFormat('en-IN', { weekday: 'long', timeZone: 'Asia/Kolkata' }).format(now);
    const parts = [
      h('p', { class: 'aaj-eyebrow' }, lang === 'hi' ? 'आज का दिन' : [h('span', { lang: 'hi' }, 'आज'), ` · ${t(UI.today)}`]),
      h('h1', { class: 'aaj-vara', lang: 'hi' }, vara.hi),
      lang === 'hi' ? null : h('p', { class: 'aaj-vara-alt' }, lang === 'en' ? `${vara.en} · ${english}` : `${vara.hl} · ${english}`),
      h('p', { class: 'aaj-date' }, dateText(now, { day: 'numeric', month: 'long', year: 'numeric' })),
    ];
    const day = state.day;
    if (day) {
      const month = MONTH[day.purnimanta];
      const adhik = day.lunar.adhik ? ADHIK : null;
      const paksha = PAKSHA[day.shukla ? 0 : 1];
      const solar = solarMonths[day.solar.month];
      const sankranti = RASHI[day.solar.rashi];
      parts.push(
        h('div', { class: 'aaj-lunar' },
          h('p', { class: 'aaj-kicker' }, t(UI.lunarMonth)),
          h('p', { class: 'aaj-lunar-deva', lang: 'hi' }, `${adhik ? `${adhik.hi} ` : ''}${month.hi} ${paksha.hi}`),
          h('p', { class: 'aaj-lunar-roman' }, lang === 'hi' ? t(UI.purnimanta)
            : `${adhik ? `${adhik.en} ` : ''}${roman(month)} ${roman(paksha)} · ${t(UI.purnimanta)}`)),
        h('div', { class: 'aaj-gate' },
          h('b', {}, String(day.solar.gate)),
          h('div', {},
            h('p', { class: 'aaj-gate-deva', lang: 'hi' }, `${UI.gateDay.hi} ${solar.hi}`),
            h('p', { class: 'aaj-gate-note' }, `${t(UI.solar)} ${lang === 'hi' ? '' : `${roman(solar)} `}· ${fill(UI.gateNote, {
              r: lang === 'hi' ? sankranti.hi : roman(sankranti),
              d: dateText(day.solar.sankranti, { day: 'numeric', month: lang === 'hi' ? 'long' : 'short' }),
            })}`))),
        h('p', { class: 'aaj-samvat' }, `${t(UI.vikram)} ${day.vikram} · ${t(UI.shaka)} ${day.shaka} · ${lang === 'hi' ? `${RITU[day.ritu].hi} ${t(UI.ritu)}` : `${roman(RITU[day.ritu])} ${t(UI.ritu)}`}`),
      );
      if (now < day.sunrise) {
        const previous = VARA[(day.vara + 6) % 7];
        parts.push(h('p', { class: 'aaj-presunrise' },
          fill(phone.matches ? UI.beforeSunriseShort : UI.beforeSunrise, { v: lang === 'hi' ? previous.hi : roman(previous) })));
      }
    }
    const altitude = metres(state.dham.alt);
    dhamButton.replaceChildren(
      s('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, s('path', { d: art.placeIcon, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.6, 'stroke-linejoin': 'round' })),
      h('span', {}, h('small', {}, t(UI.dham)), h('b', {}, lang === 'hi' ? state.dham.name.hi : state.dham.name.en)),
      h('em', {}, altitude),
      h('span', { class: 'aaj-caret', 'aria-hidden': 'true' }, '▾'),
    );
    dhamButton.setAttribute('aria-label', `${t(UI.chooseDham)}: ${[state.dham.name.en, altitude].filter(Boolean).join(', ')}`);
    const focused = document.activeElement === dhamButton;
    whenColumn.replaceChildren(...parts.filter(Boolean), dhamButton);
    if (focused) dhamButton.focus({ preventScroll: true });
  }

  /* ---------- the moon and its tithi ---------- */

  const nameOfTithi = (n) => {
    const paksha = PAKSHA_SHORT[pakshaOf(n)];
    const name = tithiName(n);
    return { en: `${paksha.en} ${name.en}`, hi: `${paksha.hi} ${name.hi}`, hl: `${paksha.hl} ${name.hl}` };
  };
  const ringWords = () => ({ purnima: t(UI.purnimaShort), amavasya: t(UI.amavasyaShort), digits });

  /** "till 2:58 PM, then Shashthi" for the tithi running now. */
  function tithiTiming(n) {
    const segments = state.day?.limbs.tithi || [];
    const k = segments.findIndex((segment) => segment.index + 1 === n);
    if (k < 0 || !segments[k].end) return '';
    let text = fill(UI.till, { t: when(segments[k].end, true) });
    const next = segments[k + 1];
    if (next) {
      const after = tithiName(next.index + 1);
      text += ` · ${fill(UI.thenNext, { x: ctx.lang() === 'hi' ? after.hi : roman(after) })}`;
    }
    return text;
  }

  function renderMoon(now) {
    if (!now || preview) return;
    root.classList.remove('previewing');
    dial.render(now.phase, { words: ringWords() });
    const lang = ctx.lang();
    const lit = Math.round(now.illumination * 100);
    const name = nameOfTithi(now.tithi);
    const text = `${roman(name)}, ${fill(UI.illumination, { p: lit })}`;
    const timing = tithiTiming(now.tithi);
    const key = `${lang}|${now.tithi}|${lit}|${timing}|${state.day?.tithi}`;
    if (moonCaption.dataset.key !== key) {
      moonCaption.dataset.key = key;
      const differs = state.day && state.day.tithi !== now.tithi;
      const udaya = differs ? nameOfTithi(state.day.tithi) : null;
      moonCaption.replaceChildren(...[
        h('p', { class: 'aaj-kicker' }, t(UI.nowTithi)),
        h('p', { class: 'aaj-now-tithi', lang: 'hi' }, name.hi),
        h('p', { class: 'aaj-now-sub' }, [lang === 'hi' ? null : roman(name), fill(UI.illumination, { p: lit })].filter(Boolean).join(' · ')),
        timing ? h('p', { class: 'aaj-now-sub' }, timing) : null,
        differs ? h('p', { class: 'aaj-udaya' }, fill(UI.udaya, { x: lang === 'hi' ? udaya.hi : roman(udaya) })) : null,
        h('p', { class: 'aaj-hint', 'aria-hidden': 'true' }, t(UI.exploreHint)),
      ].filter(Boolean));
    }
    dial.describe(now.tithi, text, t(UI.exploreHint));
    moonCanvas.setAttribute('aria-label', text);
    root.style.setProperty('--moonlight', now.illumination.toFixed(3));
  }

  function drawMoon(phase, at) {
    const sunAlt = A && state.day ? skyPositions(A, at, state.day.observer).sun.alt : -90;
    moon.draw(phase, smooth(-6, 12, sunAlt));
  }

  /* Turning the ring shows the moon of any tithi, with what people do on it. */
  let preview = 0;
  function clearPreview() {
    preview = 0;
    moonCaption.style.removeProperty('min-height');
  }
  function showPreview(n) {
    if (n === preview) return;
    if (!preview) moonCaption.style.setProperty('min-height', `${moonCaption.offsetHeight}px`);
    preview = n;
    root.classList.add('previewing');
    const elongation = (n - 0.5) * 12;
    const name = nameOfTithi(n);
    const lit = Math.round(((1 - Math.cos((elongation * Math.PI) / 180)) / 2) * 100);
    const note = seasons?.tithi?.[String(n)];
    drawMoon(elongation, ctx.now());
    dial.render(elongation, { previewing: true, words: ringWords() });
    delete moonCaption.dataset.key;
    // the note floats below, so turning the ring never moves the page
    moonCaption.replaceChildren(
      h('p', { class: 'aaj-kicker' }, t(UI.preview)),
      h('p', { class: 'aaj-now-tithi', lang: 'hi' }, name.hi),
      h('p', { class: 'aaj-now-sub' }, `${ctx.lang() === 'hi' ? '' : `${roman(name)} · `}${fill(UI.illumination, { p: lit })}`),
      h('div', { class: 'aaj-preview-card' },
        note ? h('p', { class: 'aaj-preview-note' }, t(note)) : null,
        h('button', { type: 'button', class: 'chip aaj-back', on: { click: () => endPreview() } }, `↺ ${t(UI.backToNow)}`)),
    );
    dial.describe(n, roman(name), t(UI.exploreHint));
    root.style.setProperty('--moonlight', (lit / 100).toFixed(3));
  }
  function endPreview() {
    if (!preview || !A) return;
    clearPreview();
    const now = instant(A, ctx.now());
    renderMoon(now);
    drawMoon(now.phase, ctx.now());
  }

  /* ---------- the panchang ---------- */

  const currentIndex = (segments) => {
    const k = segments.findIndex((segment) => !segment.end || segment.end > ctx.now());
    return k < 0 ? segments.length - 1 : k;
  };

  function limbRow(label, deva, name, detail) {
    return h('div', { class: 'aaj-limb' },
      h('dt', {}, h('span', { lang: 'hi' }, deva), ctx.lang() === 'hi' ? null : h('small', {}, t(label))),
      h('dd', {},
        h('p', { class: 'aaj-limb-value' }, h('span', { lang: 'hi' }, name.hi), ctx.lang() === 'hi' ? null : h('small', {}, roman(name))),
        detail ? h('p', { class: 'aaj-limb-detail' }, detail) : null));
  }

  function segmentRow(label, deva, segments, nameOf) {
    const k = currentIndex(segments);
    const current = segments[k];
    const next = segments[k + 1];
    let detail = '';
    if (current.end) {
      detail = fill(UI.till, { t: when(current.end, true) });
      if (next) {
        const after = nameOf(next.index);
        detail += ` · ${fill(UI.thenNext, { x: ctx.lang() === 'hi' ? after.hi : roman(after) })}`;
      }
    }
    return limbRow(label, deva, nameOf(current.index), detail);
  }

  /** On phones the sheet covers the moon, so it carries the tithi and the day's tithi too. */
  function tithiRow(day) {
    const row = segmentRow(UI.tithi, 'तिथि', day.limbs.tithi, (i) => nameOfTithi(i + 1));
    const first = nameOfTithi(day.tithi);
    if (day.limbs.tithi[currentIndex(day.limbs.tithi)].index + 1 !== day.tithi) {
      row.querySelector('dd').append(h('p', { class: 'aaj-limb-detail' }, fill(UI.udaya, { x: ctx.lang() === 'hi' ? first.hi : roman(first) })));
    }
    return row;
  }

  function renderPeek() {
    const day = state.day;
    const name = (value) => (ctx.lang() === 'hi' ? value.hi : roman(value));
    const nakshatra = day ? name(NAKSHATRA[day.limbs.nakshatra[currentIndex(day.limbs.nakshatra)].index]) : '';
    const times = day ? [`☀ ${clock(day.sunrise)}`, day.moonrise ? `☾ ${clock(day.moonrise)}` : null].filter(Boolean).join(' · ') : '';
    peek.replaceChildren(
      h('span', { class: 'aaj-peek-title', lang: 'hi' }, 'पंचांग'),
      h('span', { class: 'aaj-peek-line' }, h('b', {}, nakshatra), h('span', {}, times)),
      h('span', { class: 'aaj-peek-up', 'aria-hidden': 'true' }, '▴'),
    );
    peek.setAttribute('aria-label', `${t(UI.openPanchang)}: ${nakshatra} · ${times}`);
    peek.hidden = !day;
  }

  function renderLimbs() {
    const day = state.day;
    if (!day) {
      limbs.replaceChildren(h('p', { class: 'aaj-fine' }, t(UI.astroError)));
      peek.hidden = true;
      return;
    }
    const ridge = backdrop.ridge(day);
    const sun = (label, date, icon) => h('div', { class: 'aaj-sun' },
      s('svg', { viewBox: '0 0 24 24', class: `aaj-sun-icon ${icon}`, 'aria-hidden': 'true' }, s('path', { d: SKY_ICONS[icon] })),
      h('span', {}, h('small', {}, t(label)), h('b', {}, date ? when(date) : t(UI.none))));
    limbs.replaceChildren(
      h('header', { class: 'aaj-limbs-head' },
        h('div', {}, h('h2', { lang: 'hi' }, 'पंचांग'), h('p', {}, t(phone.matches ? UI.fiveLimbs : UI.otherLimbs))),
        h('span', { class: 'aaj-approx' }, t(UI.approx))),
      h('dl', {},
        phone.matches ? tithiRow(day) : null,
        segmentRow(UI.nakshatra, 'नक्षत्र', day.limbs.nakshatra, (i) => NAKSHATRA[i]),
        segmentRow(UI.yoga, 'योग', day.limbs.yoga, (i) => YOGA[i]),
        segmentRow(UI.karana, 'करण', day.limbs.karana, (i) => KARANA[karanaName(i)])),
      h('div', { class: 'aaj-suns' },
        sun(UI.sunrise, day.sunrise, 'rise'),
        sun(UI.sunset, day.sunset, 'set'),
        sun(UI.moonrise, day.moonrise, 'moonrise'), sun(UI.moonset, day.moonset, 'moonset')),
      h('div', { class: 'aaj-hours' },
        h('p', { class: 'aaj-brahma' }, h('span', {}, t(UI.brahma)), h('b', {}, `${clock(day.brahma[0])} – ${clock(day.brahma[1])}`)),
        ridge?.first && ridge?.last
          ? h('p', { class: 'aaj-ridge' }, h('span', {}, t(UI.ridgeSun)), h('b', {}, `${clock(ridge.first)} – ${clock(ridge.last)}`))
          : null),
    );
    renderPeek();
  }

  /* ---------- day chart, skyline and sky ---------- */

  function renderCycle() {
    if (!state.day) { horizonBlock.hidden = true; return; }
    horizonBlock.hidden = false;
    cycleTitle.replaceChildren(t(UI.dayCycle), h('span', {}, t(UI.scrubHint)));
    drawCycle(cycleChart, {
      day: state.day, series: state.series, now: ctx.now(), time: clock, ridge: backdrop.ridge(state.day),
      horizonAt: backdrop.view?.horizonAt, scrubAt: state.scrub, onScrub,
      labels: { title: t(UI.dayCycle), now: t(UI.nowLabel), sun: t(UI.sun), moon: t(UI.moon), brahma: t(UI.brahmaShort), ridge: t(UI.ridgeShort) },
    });
  }

  function renderViewLine() {
    const view = backdrop.view;
    viewLine.hidden = !view;
    if (!view) return;
    const lang = ctx.lang();
    const place = lang === 'hi' ? state.dham.name.hi : state.dham.name.en;
    viewLine.replaceChildren(
      h('span', {}, t(UI.east)),
      h('p', {}, h('b', {}, fill(UI.viewFrom, { p: place })), view.credit ? h('small', {}, view.credit) : null),
      h('span', {}, t(UI.west)),
    );
  }

  function moonHole() {
    const box = moonCanvas.getBoundingClientRect();
    if (!box.width) return null;
    const frame = hero.getBoundingClientRect();
    return { x: box.left - frame.left + box.width / 2, y: box.top - frame.top + box.height / 2, r: box.width / 2, ring: dial.stage.offsetWidth * 0.43 };
  }

  /** Distance from the hero's top, ignoring any entrance transform. */
  function offsetInHero(element) {
    let y = 0;
    for (let node = element; node && node !== hero; node = node.offsetParent) y += node.offsetTop;
    return y;
  }

  function renderSky() {
    const at = state.scrub || ctx.now();
    const now = A ? instant(A, at) : null;
    // The skyline stands just behind the day chart (on phones, behind the lower half of the moon).
    const chart = offsetInHero(cycle) + 36;
    const horizon = phone.matches ? Math.min(chart, scroller.clientHeight * 0.8) : chart;
    backdrop.render({
      hero,
      when: at,
      observer: state.day?.observer,
      moonPhase: now?.phase ?? 0,
      moonLit: now?.illumination ?? 0,
      month: civilDate(at).m,
      series: state.series,
      hole: moonHole(),
      horizon,
      narrow: phone.matches,
      band: timeBand(at),
      bar: parseFloat(getComputedStyle(hero).paddingTop) || 84,
    });
  }

  let scrubFrame = 0;
  /** Dragging along the day chart moves the light across the mountains. */
  function onScrub(time) {
    state.scrub = time;
    cancelAnimationFrame(scrubFrame);
    scrubFrame = requestAnimationFrame(() => {
      renderSky();
      if (!preview && A) drawMoon(instant(A, ctx.now()).phase, state.scrub || ctx.now());
    });
  }

  function onTerrain() {
    renderViewLine();
    if (state.day) renderLimbs();
    renderCycle();
    renderSky();
    renderWinter();
  }

  /* ---------- sections ---------- */

  function swap(key, node) {
    sections[key].replaceWith(node);
    sections[key] = node;
    reveal(key, node);
  }

  function renderWinter() {
    const month = civilDate(ctx.now()).m;
    swap('winter', winterPanorama(ctx, {
      UI, art, seasons, places, month, snowline: backdrop.view?.climate?.snowline?.[month - 1],
      chosen: state.seat, onChoose: (id) => { state.seat = id; },
    }));
  }

  function renderSections() {
    const now = ctx.now();
    const civil = civilDate(now);
    const month = civil.m;
    const dayOfYear = Math.round((Date.UTC(civil.y, civil.m - 1, civil.d) - Date.UTC(civil.y, 0, 1)) / 864e5);
    swap('reflect', state.day ? reflectSection(ctx, {
      UI, seasons, verses, sunriseTithi: state.day.tithi, nowTithi: instant(A, now).tithi, band: timeBand(now), month, dayOfYear,
    }) : h('div'));
    renderWinter();
    swap('customs', customsSection(ctx, { UI, art, customs, media, month }));
    swap('portals', portalsSection(ctx, UI));
  }

  function updateSnow() {
    const entry = weather.entry(state.dham.id);
    backdrop.snow(Boolean(entry && (entry.snowfall >= 0.05 || weatherKind(entry.code)[0] === 'snow')));
  }

  /* ---------- the place picker ---------- */

  function openDhams() {
    const lang = ctx.lang();
    const options = shrines.map((shrine) => h('button', {
      type: 'button', role: 'option', 'aria-selected': String(shrine.id === state.dham.id),
      on: { click: () => { dhamDrawer.close(); pick(shrine.id); dhamButton.focus({ preventScroll: true }); } },
    },
    h('span', {}, lang === 'hi' ? shrine.name.hi : shrine.name.en, h('small', { lang: devaLang(lang === 'hi' ? shrine.name.en : shrine.name.hi) }, lang === 'hi' ? shrine.name.en : shrine.name.hi)),
    h('em', {}, metres(shrine.alt))));
    const list = h('div', { class: 'aaj-dham-list', role: 'listbox', 'aria-label': t(UI.chooseDham) }, options);
    list.addEventListener('keydown', (event) => {
      const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
      if (!step) return;
      event.preventDefault();
      options[(options.indexOf(document.activeElement) + step + options.length) % options.length]?.focus();
    });
    dhamDrawer.element.setAttribute('aria-label', t(UI.chooseDham));
    dhamDrawer.body.replaceChildren(h('p', { class: 'aaj-drawer-title' }, t(UI.chooseDham)), list);
    dhamDrawer.open();
    const dialog = dhamDrawer.element;
    if (!phone.matches) {
      const anchor = dhamButton.getBoundingClientRect();
      const height = dialog.offsetHeight;
      const top = height <= window.innerHeight - anchor.bottom - 16 ? anchor.bottom + 8 : Math.max(8, window.innerHeight - height - 12);
      dialog.style.setProperty('--x', `${anchor.left}px`);
      dialog.style.setProperty('--y', `${top}px`);
    }
    list.querySelector('[aria-selected="true"]')?.focus();
  }

  function pick(id) {
    const shrine = shrines.find((p) => p.id === id);
    if (!shrine || shrine === state.dham) return;
    state.dham = shrine;
    ctx.prefs.set('aaj.dham', id);
    clearPreview();
    state.scrub = null;
    backdrop.setSite(shrine);
    update(true);
    weather.select(id);
    updateSnow();
  }

  function showSky() {
    scroller.scrollTo({ top: 0, behavior: ctx.reducedMotion() ? 'auto' : 'smooth' });
    dhamButton.focus({ preventScroll: true });
  }

  /* ---------- update loop ---------- */

  function update(force) {
    const changed = recompute();
    const now = A ? instant(A, ctx.now()) : null;
    const signature = [state.key, ctx.lang(), now?.tithi, ctx.now() < (state.day?.sunrise || 0),
      state.day && Object.values(state.day.limbs).map(currentIndex).join('')].join('|');
    if (changed || force || signature !== state.sig) {
      state.sig = signature;
      renderWhen();
      renderLimbs();
      renderViewLine();
      renderSections();
    }
    renderCycle();
    renderSky();
    if (now && !preview) {
      renderMoon(now);
      drawMoon(now.phase, ctx.now());
    }
  }

  let active = false;
  let ticker = 0;
  function resume() {
    if (active) return;
    active = true;
    root.classList.remove('aaj-paused');
    ticker = setInterval(() => { if (!document.hidden) update(false); }, 30e3);
    weather.start();
    backdrop.resume();
    // Let the view appear first; the moon surface takes a moment to paint.
    requestAnimationFrame(() => setTimeout(() => { if (active) { update(false); updateSnow(); } }, 0));
  }
  function pause() {
    active = false;
    root.classList.add('aaj-paused');
    clearInterval(ticker);
    backdrop.pause();
    weather.stop();
  }

  let visibleView = false;
  ctx.bus.on('visibility', (shown) => {
    if (!visibleView) return;
    if (shown) resume();
    else pause();
  });

  let resizeFrame = 0;
  if ('ResizeObserver' in window) {
    new ResizeObserver(() => {
      cancelAnimationFrame(resizeFrame);
      resizeFrame = requestAnimationFrame(() => {
        if (!active) return;
        renderCycle();
        renderSky();
        if (A) drawMoon(preview ? (preview - 0.5) * 12 : instant(A, ctx.now()).phase, ctx.now());
      });
    }).observe(hero);
  }

  recompute();
  renderWhen();
  renderLimbs();
  renderViewLine();
  renderSections();
  if (A) renderMoon(instant(A, ctx.now()));
  weather.render();
  weather.select(state.dham.id);

  return {
    show(params = {}) {
      visibleView = true;
      if (params.place && shrines.some((p) => p.id === params.place)) pick(params.place);
      playEntrance();
      resume();
      renderSky();
      backdrop.sweep();
    },
    hide() {
      visibleView = false;
      dhamDrawer.close(true);
      panchangDrawer.close(true);
      pause();
    },
    setLang() {
      state.sig = '';
      clearPreview();
      update(true);
      weather.render();
      weather.select(state.dham.id);
    },
  };
}
