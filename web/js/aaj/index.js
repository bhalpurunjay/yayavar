// Aaj: the day's sky over a chosen place. Panchang computed on the device, a painted moon and sky,
// the winter seats, live weather, this month's customs and the official portals.
import { h, s, asList, loadOptional, loadWords, loadArt, phoneQuery } from '../lok/dom.js';
import { computeDay, instant, altitudes, civilDate, civilKey, addDays, weekday, karanaName, IST_MS } from './panchang.js';
import {
  UI as WORDS, PAKSHA, NAKSHATRA, YOGA, KARANA, VARA, MONTH, ADHIK, RASHI, RITU, tithiName, weatherKind,
} from './strings.js';
import { createMoon } from './moon.js';
import { PLAIN_ART, timeBand } from './art.js';
import { drawCycle } from './daycycle.js';
import { createWeather } from './weather.js';
import { createDrawer } from './drawer.js';
import { watchedPlaces, metres } from './shrines.js';
import { reflectSection, winterSection, customsSection, portalsSection } from './sections.js';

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
  const state = { dham: shrines.find((p) => p.id === preferred) || shrines[0], key: '', sig: '', band: '', day: null, series: null };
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

  /* ---------- skeleton ---------- */

  const sky = h('canvas', { class: 'aaj-sky', 'aria-hidden': 'true' });
  const twinkle = h('div', { class: 'aaj-twinkle', 'aria-hidden': 'true' },
    Array.from({ length: 34 }, (_, i) => h('i', { vars: { '--x': `${(i * 61.8) % 100}%`, '--y': `${(i * 37.7) % 46}%`, '--d': `${(i % 9) * 0.7}s`, '--s': `${1 + (i % 3)}px` } })));
  const mist = h('div', { class: 'aaj-mist', 'aria-hidden': 'true', hidden: !(ctx.theme?.effects?.mist > 0) });
  const snowCanvas = h('canvas', { class: 'aaj-snow', 'aria-hidden': 'true' });
  const whenColumn = h('div', { class: 'aaj-when' });
  const dhamButton = h('button', { type: 'button', class: 'aaj-dham', 'aria-haspopup': 'dialog', on: { click: () => openDhams() } });
  const moonCanvas = h('canvas', { class: 'aaj-moon-canvas', role: 'img' });
  const dialHolder = h('div', { class: 'aaj-dial-holder', 'aria-hidden': 'true' });
  const moonCaption = h('div', { class: 'aaj-moon-caption', 'aria-live': 'polite' });
  // Touch targets along the ring with touch-action: none, so turning it never scrolls the page. Small
  // separate circles (not one clipped ring) keep WebKit's touch regions off the moon itself.
  const ringHit = h('div', { class: 'aaj-ring-hit', 'aria-hidden': 'true' }, Array.from({ length: 30 }, (_, i) => {
    const a = ((14 - i) * 12 * Math.PI) / 180;
    const dot = h('i');
    dot.style.left = `${(50 + Math.sin(a) * 42.9).toFixed(2)}%`;
    dot.style.top = `${(50 - Math.cos(a) * 42.9).toFixed(2)}%`;
    return dot;
  }));
  const moonStage = h('div', { class: 'aaj-moon-stage', role: 'slider', tabindex: '0', 'aria-valuemin': '1', 'aria-valuemax': '30' },
    h('div', { class: 'aaj-halo', 'aria-hidden': 'true' }), dialHolder, moonCanvas, ringHit);
  const moonBlock = h('div', { class: 'aaj-moonblock' }, moonStage, moonCaption);
  const limbs = h('div', { class: 'aaj-limbs' });
  const cycleChart = h('div', { class: 'aaj-cycle-chart' });
  const cycleTitle = h('h2', { class: 'aaj-cycle-title' });
  const cycle = h('div', { class: 'aaj-cycle' }, cycleTitle, cycleChart);
  const grid = h('div', { class: 'aaj-grid' }, whenColumn, moonBlock);
  const hero = h('section', { class: 'aaj-hero' }, sky, twinkle, mist, snowCanvas, grid, cycle);

  const dhamDrawer = createDrawer('aaj-dham-drawer', ctx.reducedMotion);
  const panchangDrawer = createDrawer('aaj-panchang-drawer', ctx.reducedMotion);
  const peek = h('button', { type: 'button', class: 'aaj-peek', 'aria-haspopup': 'dialog', on: { click: () => panchangDrawer.open() } });
  const topfade = h('div', { class: 'aaj-topfade', 'aria-hidden': 'true' });
  const bottomfade = h('div', { class: 'aaj-bottomfade', 'aria-hidden': 'true' });

  const sections = { reflect: h('div'), winter: h('div'), customs: h('div'), portals: h('div') };
  const weather = createWeather({ ctx, shrines, UI, formatTime: clock, onPick: (id) => pick(id, true), onUpdate: () => updateSnow() });
  const scroller = h('div', { class: 'aaj-scroll' }, hero, sections.reflect, sections.winter, weather.element, sections.customs, sections.portals);
  root.classList.add('aaj');
  root.replaceChildren(scroller, topfade, bottomfade, peek, dhamDrawer.element, panchangDrawer.element);

  const moon = createMoon(moonCanvas);

  /* The panchang is a side panel on wide screens and a bottom sheet on phones. */
  function placeLimbs() {
    if (phone.matches) {
      panchangDrawer.body.append(limbs);
    } else {
      panchangDrawer.close(true);
      grid.append(limbs);
    }
  }
  phone.addEventListener?.('change', placeLimbs);
  placeLimbs();

  scroller.addEventListener('scroll', () => {
    root.classList.toggle('is-scrolled', scroller.scrollTop > 24);
    // The panchang peek steps aside once the day chart comes up (and for everything below).
    root.classList.toggle('past-hero', scroller.scrollTop + scroller.clientHeight - 150 > cycle.offsetTop);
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
      const paksha = PAKSHA_SHORT[day.shukla ? 0 : 1];
      const tithi = tithiName(day.tithi);
      const solar = solarMonths[day.solar.month];
      const sankranti = RASHI[day.solar.rashi];
      parts.push(
        h('div', { class: 'aaj-lunar' },
          h('p', { class: 'aaj-tithi-tag' }, t(UI.todayTithi)),
          h('p', { class: 'aaj-lunar-deva', lang: 'hi' }, `${adhik ? `${adhik.hi} ` : ''}${month.hi} ${paksha.hi} ${tithi.hi}`),
          h('p', { class: 'aaj-lunar-roman' }, lang === 'hi' ? t(UI.purnimanta)
            : `${adhik ? `${adhik.en} ` : ''}${roman(month)} ${roman(paksha)} ${roman(tithi)} · ${t(UI.purnimanta)}`)),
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
        parts.push(h('p', { class: 'aaj-presunrise' }, fill(UI.beforeSunrise, { v: lang === 'hi' ? VARA[(day.vara + 6) % 7].hi : roman(VARA[(day.vara + 6) % 7]) })));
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

  /* ---------- moon and tithi ring ---------- */

  function sector(a0, a1, r0, r1) {
    const point = (a, r) => `${(Math.sin((a * Math.PI) / 180) * r).toFixed(2)} ${(-Math.cos((a * Math.PI) / 180) * r).toFixed(2)}`;
    return `M${point(a0, r1)}A${r1} ${r1} 0 0 1 ${point(a1, r1)}L${point(a1, r0)}A${r0} ${r0} 0 0 0 ${point(a0, r0)}Z`;
  }

  // Purnima crowns the ring and Amavasya closes it below; the waxing half climbs the right side.
  function renderDial(current, progress, previewing) {
    const svg = s('svg', { viewBox: '-112 -112 224 224', class: `aaj-dial${previewing ? ' previewing' : ''}` });
    const sameHalf = (n) => (n <= 15) === (current <= 15);
    for (let n = 1; n <= 30; n++) {
      const centre = (15 - n) * 12;
      const cls = n === current ? 'now' : sameHalf(n) && n < current && !previewing ? 'past' : n % 15 === 0 ? 'moon' : '';
      svg.append(s('path', { d: sector(centre - 4.6, centre + 4.6, 93, 99), class: `seg ${cls}` }));
    }
    const start = (15 - current) * 12 + 4.6;
    const end = start - Math.max(0.3, 9.2 * progress);
    svg.append(s('path', { d: sector(end, start, 91, 101), class: 'seg progress' }));
    const bead = previewing ? (15 - current) * 12 : end;
    svg.append(s('circle', { cx: (Math.sin((bead * Math.PI) / 180) * 96).toFixed(2), cy: (-Math.cos((bead * Math.PI) / 180) * 96).toFixed(2), r: previewing ? 4.4 : 2.6, class: 'bead' }));
    svg.append(s('text', { x: 0, y: -104, 'text-anchor': 'middle' }, t(UI.purnimaShort)));
    svg.append(s('text', { x: 0, y: 110, 'text-anchor': 'middle' }, t(UI.amavasyaShort)));
    dialHolder.replaceChildren(svg);
  }

  function setSlider(n, text) {
    moonStage.setAttribute('aria-valuenow', String(n));
    moonStage.setAttribute('aria-valuetext', text);
    moonStage.setAttribute('aria-label', t(UI.exploreHint));
    moonStage.title = t(UI.exploreHint);
  }

  function renderMoon(now) {
    if (!now) return;
    root.classList.remove('previewing');
    renderDial(now.tithi, now.tithiProgress, false);
    const paksha = PAKSHA[pakshaOf(now.tithi)];
    const tithi = tithiName(now.tithi);
    const lit = Math.round(now.illumination * 100);
    const text = `${roman(paksha)}, ${roman(tithi)}, ${fill(UI.illumination, { p: lit })}`;
    const captionKey = `${ctx.lang()}|${now.tithi}|${lit}`;
    if (moonCaption.dataset.key !== captionKey) {
      moonCaption.dataset.key = captionKey;
      moonCaption.replaceChildren(
        h('p', { class: 'aaj-tithi-tag' }, t(UI.nowTithi)),
        h('p', { class: 'aaj-now-tithi', lang: 'hi' }, `${PAKSHA_SHORT[pakshaOf(now.tithi)].hi} ${tithi.hi}`),
        h('p', { class: 'aaj-now-sub' }, `${ctx.lang() === 'hi' ? paksha.hi : `${roman(paksha)} · ${roman(tithi)}`} · ${fill(UI.illumination, { p: lit })}`),
        h('p', { class: 'aaj-hint', 'aria-hidden': 'true' }, t(UI.exploreHint)),
      );
    }
    setSlider(now.tithi, text);
    moonCanvas.setAttribute('aria-label', text);
    root.style.setProperty('--moonlight', now.illumination.toFixed(3));
  }

  /* Turning the ring shows the moon of any tithi, with what people do on it. */
  let preview = 0;
  function showPreview(n) {
    preview = n;
    root.classList.add('previewing');
    const elongation = (n - 0.5) * 12;
    const paksha = PAKSHA[pakshaOf(n)];
    const tithi = tithiName(n);
    const lit = Math.round(((1 - Math.cos((elongation * Math.PI) / 180)) / 2) * 100);
    const note = seasons?.tithi?.[String(n)];
    moon.draw(elongation);
    renderDial(n, 1, true);
    delete moonCaption.dataset.key;
    moonCaption.replaceChildren(...[
      h('p', { class: 'aaj-now-tithi', lang: 'hi' }, `${PAKSHA_SHORT[pakshaOf(n)].hi} ${tithi.hi}`),
      h('p', { class: 'aaj-now-sub' }, `${ctx.lang() === 'hi' ? paksha.hi : `${roman(paksha)} · ${roman(tithi)}`} · ${fill(UI.illumination, { p: lit })} · ${t(UI.preview)}`),
      note ? h('p', { class: 'aaj-preview-note' }, t(note)) : null,
      h('button', { type: 'button', class: 'chip aaj-back', on: { click: () => endPreview() } }, `↺ ${t(UI.backToNow)}`),
    ].filter(Boolean));
    setSlider(n, `${roman(paksha)} ${roman(tithi)}`);
    root.style.setProperty('--moonlight', (lit / 100).toFixed(3));
  }
  function endPreview() {
    if (!preview || !A) return;
    preview = 0;
    const now = instant(A, ctx.now());
    renderMoon(now);
    moon.draw(now.phase);
  }
  function tithiAt(event, anywhere) {
    const box = moonStage.getBoundingClientRect();
    const dx = event.clientX - box.left - box.width / 2;
    const dy = event.clientY - box.top - box.height / 2;
    const radius = Math.hypot(dx, dy) / (box.width / 2);
    if (!anywhere && (radius < 0.7 || radius > 1.14)) return 0;
    const n = Math.round(15 - (Math.atan2(dx, -dy) * 180) / Math.PI / 12);
    return ((n + 29) % 30) + 1;
  }
  let turning = false;
  moonStage.addEventListener('pointerdown', (event) => {
    const n = tithiAt(event, false);
    if (!n || !A) return;
    turning = true;
    moonStage.setPointerCapture?.(event.pointerId);
    showPreview(n);
  });
  moonStage.addEventListener('pointermove', (event) => {
    if (!turning) return;
    const n = tithiAt(event, true);
    if (n !== preview) showPreview(n);
  });
  const release = () => { turning = false; };
  moonStage.addEventListener('pointerup', release);
  moonStage.addEventListener('pointercancel', release);
  moonStage.addEventListener('keydown', (event) => {
    const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[event.key];
    if (step && A) {
      event.preventDefault();
      showPreview((((preview || instant(A, ctx.now()).tithi) - 1 + step + 30) % 30) + 1);
    } else if ((event.key === 'Home' || event.key === 'Escape') && preview) {
      event.preventDefault();
      endPreview();
    }
  });

  /* ---------- the five limbs ---------- */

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
    // The day is named by its tithi at sunrise; say so once a later one is running.
    if (nameOf === tithiOf && k > 0) {
      const first = tithiOf(segments[0].index);
      detail += ` · ${fill(UI.atSunrise, { x: ctx.lang() === 'hi' ? first.hi : roman(first) })}`;
    }
    return limbRow(label, deva, nameOf(current.index), detail);
  }

  const tithiOf = (i) => {
    const paksha = PAKSHA_SHORT[pakshaOf(i + 1)];
    const name = tithiName(i + 1);
    return { en: `${paksha.en} ${name.en}`, hi: `${paksha.hi} ${name.hi}`, hl: `${paksha.hl} ${name.hl}` };
  };

  function renderPeek() {
    const day = state.day;
    const name = (value) => (ctx.lang() === 'hi' ? value.hi : roman(value));
    let line = '';
    if (day) {
      const k = currentIndex(day.limbs.tithi);
      const tithi = name(tithiName(day.limbs.tithi[k].index + 1));
      const nakshatra = name(NAKSHATRA[day.limbs.nakshatra[currentIndex(day.limbs.nakshatra)].index]);
      // Once a later tithi is running, say "now" (and drop sunrise so the line still fits a phone).
      line = (k > 0 ? [`${t(UI.nowLabel)} ${tithi}`, nakshatra] : [tithi, nakshatra, `☀ ${clock(day.sunrise)}`]).join(' · ');
    }
    peek.replaceChildren(
      h('span', { class: 'aaj-peek-title', lang: 'hi' }, 'पंचांग'),
      h('span', { class: 'aaj-peek-line' }, line),
      h('span', { class: 'aaj-peek-up', 'aria-hidden': 'true' }, '▴'),
    );
    peek.setAttribute('aria-label', `${t(UI.openPanchang)}: ${line}`);
    peek.hidden = !day;
  }

  function renderLimbs() {
    const day = state.day;
    if (!day) {
      limbs.replaceChildren(h('p', { class: 'aaj-fine' }, t(UI.astroError)));
      peek.hidden = true;
      return;
    }
    const sun = (label, date, icon) => h('div', { class: 'aaj-sun' },
      h('span', { class: `aaj-sun-icon ${icon}`, 'aria-hidden': 'true' }),
      h('span', {}, h('small', {}, t(label)), h('b', {}, date ? when(date) : t(UI.none))));
    limbs.replaceChildren(
      h('header', { class: 'aaj-limbs-head' },
        h('div', {}, h('h2', { lang: 'hi' }, 'पंचांग'), h('p', {}, t(UI.fiveLimbs))),
        h('span', { class: 'aaj-approx' }, t(UI.approx))),
      h('dl', {},
        segmentRow(UI.tithi, 'तिथि', day.limbs.tithi, tithiOf),
        limbRow(UI.vara, 'वार', VARA[day.vara], ''),
        segmentRow(UI.nakshatra, 'नक्षत्र', day.limbs.nakshatra, (i) => NAKSHATRA[i]),
        segmentRow(UI.yoga, 'योग', day.limbs.yoga, (i) => YOGA[i]),
        segmentRow(UI.karana, 'करण', day.limbs.karana, (i) => KARANA[karanaName(i)])),
      h('div', { class: 'aaj-suns' },
        sun(UI.sunrise, day.sunrise, 'rise'), sun(UI.sunset, day.sunset, 'set'),
        sun(UI.moonrise, day.moonrise, 'moonrise'), sun(UI.moonset, day.moonset, 'moonset')),
      h('p', { class: 'aaj-brahma' }, h('span', {}, t(UI.brahma)), h('b', {}, `${clock(day.brahma[0])} – ${clock(day.brahma[1])}`)),
    );
    renderPeek();
  }

  function renderCycle() {
    if (!state.day) { cycle.hidden = true; return; }
    cycle.hidden = false;
    cycleTitle.textContent = t(UI.dayCycle);
    drawCycle(cycleChart, {
      day: state.day, series: state.series, now: ctx.now(), time: clock,
      labels: { title: t(UI.dayCycle), now: t(UI.nowLabel), sun: t(UI.sun), moon: t(UI.moon), brahma: t({ en: 'brahma', hi: 'ब्रह्म', hl: 'brahma' }) },
    });
  }

  /* ---------- sections ---------- */

  function renderSections() {
    const now = ctx.now();
    const civil = civilDate(now);
    const month = civil.m;
    const dayOfYear = Math.round((Date.UTC(civil.y, civil.m - 1, civil.d) - Date.UTC(civil.y, 0, 1)) / 864e5);
    const next = {
      reflect: state.day ? reflectSection(ctx, {
        UI, seasons, verses, sunriseTithi: state.day.tithi, nowTithi: instant(A, now).tithi, band: timeBand(now), month, dayOfYear,
      }) : h('div'),
      winter: winterSection(ctx, { UI, art, seasons, places, month }),
      customs: customsSection(ctx, { UI, art, customs, media, month }),
      portals: portalsSection(ctx, UI),
    };
    for (const [key, node] of Object.entries(next)) {
      sections[key].replaceWith(node);
      sections[key] = node;
    }
  }

  /* ---------- sky and snow ---------- */

  function renderSky(force) {
    const band = timeBand(ctx.now());
    const width = hero.clientWidth;
    const height = hero.clientHeight;
    const size = `${band}|${width}x${height}`;
    if (!width || (!force && size === state.band)) return;
    state.band = size;
    hero.dataset.band = band;
    art.paintSky(sky, width, height, band);
  }

  let flakes = [];
  let snowFrame = 0;
  let snowing = false;
  let lastSnow = 0;
  function updateSnow() {
    const entry = weather.entry(state.dham.id);
    snowing = Boolean(entry && (entry.snowfall > 0 || weatherKind(entry.code)[0] === 'snow')) && !ctx.reducedMotion();
    snowCanvas.hidden = !snowing;
    if (snowing && active && !snowFrame) snowFrame = requestAnimationFrame(fallSnow);
  }
  function fallSnow(time) {
    snowFrame = 0;
    if (!snowing || !active || document.hidden) return;
    snowFrame = requestAnimationFrame(fallSnow);
    if (time - lastSnow < 32) return;
    lastSnow = time;
    if (scroller.scrollTop > hero.offsetHeight) return;
    const width = snowCanvas.clientWidth;
    const height = snowCanvas.clientHeight;
    if (snowCanvas.width !== width || snowCanvas.height !== height) {
      snowCanvas.width = width;
      snowCanvas.height = height;
      flakes = Array.from({ length: Math.round(width / 9) }, () => ({ x: Math.random() * width, y: Math.random() * height, r: 0.5 + Math.random() ** 2 * 1.8, v: 0.5 + Math.random() * 1.1, p: Math.random() * 6 }));
    }
    const context = snowCanvas.getContext('2d');
    context.clearRect(0, 0, width, height);
    context.fillStyle = '#f5f1e8';
    for (const flake of flakes) {
      flake.y += flake.v * (0.6 + flake.r / 3);
      flake.x += Math.sin((flake.y + flake.p * 40) / 46) * 0.5;
      if (flake.y > height) { flake.y = -4; flake.x = Math.random() * width; }
      context.globalAlpha = 0.28 + flake.r / 5;
      context.beginPath();
      context.arc(flake.x, flake.y, flake.r, 0, Math.PI * 2);
      context.fill();
    }
  }

  /* ---------- dham picker ---------- */

  function openDhams() {
    const lang = ctx.lang();
    const options = shrines.map((shrine) => h('button', {
      type: 'button', role: 'option', 'aria-selected': String(shrine.id === state.dham.id),
      on: { click: () => { dhamDrawer.close(); pick(shrine.id); dhamButton.focus({ preventScroll: true }); } },
    },
    h('span', {}, lang === 'hi' ? shrine.name.hi : shrine.name.en, h('small', {}, lang === 'hi' ? shrine.name.en : shrine.name.hi)),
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

  function pick(id, scrollUp) {
    const shrine = shrines.find((p) => p.id === id);
    if (!shrine) return;
    state.dham = shrine;
    ctx.prefs.set('aaj.dham', id);
    preview = 0;
    update(true);
    weather.select(id);
    updateSnow();
    if (scrollUp) scroller.scrollTo({ top: 0, behavior: ctx.reducedMotion() ? 'auto' : 'smooth' });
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
      renderSections();
    }
    renderCycle();
    renderSky(false);
    if (now && !preview) {
      renderMoon(now);
      moon.draw(now.phase);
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
    // Let the view appear first; the moon surface takes a moment to paint.
    requestAnimationFrame(() => setTimeout(() => { if (active) { update(false); updateSnow(); } }, 0));
  }
  function pause() {
    active = false;
    root.classList.add('aaj-paused');
    clearInterval(ticker);
    cancelAnimationFrame(snowFrame);
    snowFrame = 0;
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
        renderSky(false);
        renderCycle();
        if (A) moon.draw(preview ? (preview - 0.5) * 12 : instant(A, ctx.now()).phase);
      });
    }).observe(hero);
  }

  recompute();
  renderWhen();
  renderLimbs();
  renderSections();
  if (A) renderMoon(instant(A, ctx.now()));
  weather.render();
  weather.select(state.dham.id);

  return {
    show(params = {}) {
      visibleView = true;
      if (params.place && shrines.some((p) => p.id === params.place)) pick(params.place);
      renderSky(false);
      resume();
    },
    hide() {
      visibleView = false;
      dhamDrawer.close(true);
      panchangDrawer.close(true);
      pause();
    },
    setLang() {
      state.sig = '';
      preview = 0;
      update(true);
      weather.render();
      weather.select(state.dham.id);
    },
  };
}
