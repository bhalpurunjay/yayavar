// The barahmasa: a hand-scroll of the twelve months, starting with this one. The theme paints it and
// names each month; a theme that brings neither still gets a plain, working year.
import { h, s, phoneQuery } from './dom.js';
import { frame } from './cards.js';
import { MONTHS, MONTHS_SHORT } from './strings.js';

const SEASON = 3; // a custom lasting this many months is drawn as a band across them
const ARROWS = { left: 'M14 6l-6 6 6 6', right: 'M10 6l6 6-6 6' };

const arrow = (dir) => s('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' },
  s('path', { d: ARROWS[dir], fill: 'none', stroke: 'currentColor', 'stroke-width': 1.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));

/** Unbroken runs of a custom's months within the rotated year, as column spans. */
function runs(custom, order) {
  const out = [];
  order.forEach((m, i) => {
    if (!custom.months.includes(m)) return;
    const last = out.at(-1);
    if (last && last.end === i - 1) last.end = i;
    else out.push({ custom, start: i, end: i });
  });
  return out;
}

/** Stacks overlapping bands into as few lanes as they need. */
function inLanes(bands) {
  const ends = [];
  return bands.sort((a, b) => a.start - b.start || b.end - a.end).map((band) => {
    let lane = ends.findIndex((end) => end < band.start);
    if (lane < 0) lane = ends.length;
    ends[lane] = band.end;
    return { ...band, lane };
  });
}

export function createBarahmasa({ ctx, library, onOpen, onMonth, onAll }) {
  const t = (v) => ctx.t(v);
  const element = h('section', { class: 'lok-bm', 'aria-labelledby': 'lok-bm-title' });
  let scroller = null;
  let strip = null;
  let layers = [];
  let dots = [];
  let back = null;
  let forward = null;
  let frameId = 0;
  let fling = 0;
  let inView = null;
  let opened = false;

  const column = () => strip.firstElementChild.clientWidth / 12;
  const behaviour = () => (ctx.reducedMotion() ? 'auto' : 'smooth');

  function sync() {
    frameId = 0;
    if (!scroller) return;
    const left = scroller.scrollLeft;
    const max = scroller.scrollWidth - scroller.clientWidth;
    const parallax = !ctx.reducedMotion();
    for (const { node, depth } of layers) {
      if (depth && parallax) node.style.transform = `translate3d(${(left * depth).toFixed(1)}px, 0, 0)`;
    }
    const w = column();
    if (!w) return;
    const lead = strip.firstElementChild.offsetLeft;
    dots.forEach((dot, i) => {
      const x = lead + i * w - left;
      dot.classList.toggle('is-shown', x > -w * 0.4 && x < scroller.clientWidth - w * 0.6);
    });
    back.disabled = left < 4;
    forward.disabled = left > max - 4;
  }
  const schedule = () => { frameId ||= requestAnimationFrame(sync); };

  function stopFling() {
    cancelAnimationFrame(fling);
    fling = 0;
    scroller?.classList.remove('is-dragging');
  }

  /** Mouse drag to pull the scroll along, with a little momentum (touch scrolls natively). */
  function draggable(node) {
    let drag = null;
    let swallow = false;
    node.addEventListener('pointerdown', (event) => {
      if (event.pointerType !== 'mouse' || event.button !== 0) return;
      stopFling();
      drag = { x: event.clientX, left: node.scrollLeft, last: event.clientX, time: event.timeStamp, speed: 0, moved: false };
    });
    node.addEventListener('pointermove', (event) => {
      if (!drag) return;
      const dx = event.clientX - drag.x;
      if (!drag.moved && Math.abs(dx) < 6) return;
      if (!drag.moved) {
        drag.moved = true;
        node.classList.add('is-dragging');
        node.setPointerCapture?.(event.pointerId);
      }
      const dt = Math.max(1, event.timeStamp - drag.time);
      drag.speed = 0.7 * ((event.clientX - drag.last) / dt) + 0.3 * drag.speed;
      drag.last = event.clientX;
      drag.time = event.timeStamp;
      node.scrollLeft = drag.left - dx;
    });
    const release = () => {
      if (!drag) return;
      const { moved, speed } = drag;
      drag = null;
      if (!moved) return;
      swallow = true;
      setTimeout(() => { swallow = false; }, 0);
      let v = ctx.reducedMotion() ? 0 : speed;
      let then = performance.now();
      const glide = (now) => {
        const dt = Math.min(40, now - then);
        then = now;
        node.scrollLeft -= v * dt;
        v *= 0.94 ** (dt / 16);
        if (Math.abs(v) > 0.02 && !document.hidden) fling = requestAnimationFrame(glide);
        else stopFling();
      };
      fling = requestAnimationFrame(glide);
    };
    node.addEventListener('pointerup', release);
    node.addEventListener('pointercancel', release);
    node.addEventListener('click', (event) => {
      if (swallow) { event.preventDefault(); event.stopPropagation(); }
    }, true);
    node.addEventListener('wheel', stopFling, { passive: true });
    node.addEventListener('keydown', (event) => {
      if (event.target !== node) return;
      const step = { ArrowLeft: -1, ArrowRight: 1, Home: -12, End: 12 }[event.key];
      if (!step) return;
      event.preventDefault();
      node.scrollBy({ left: step * column(), behavior: behaviour() });
    });
  }

  function thumb(custom) {
    return h('span', { class: `lok-bm-thumb lok-kind-${custom.kind}`, 'aria-hidden': 'true' }, frame(ctx, library, custom));
  }

  function entry(custom, list) {
    const [primary] = library.names(custom);
    // A two-month observance appears under both, so say which two.
    const span = custom.months.length === 2 ? custom.months.map((m) => t(MONTHS_SHORT[m - 1])).join(' – ') : null;
    const node = h('button', { type: 'button', class: 'lok-bm-entry', 'data-id': custom.id, on: { click: () => onOpen(custom, list, node) } },
      thumb(custom), h('span', { class: 'lok-bm-entry-name' }, primary, span ? h('small', {}, span) : null));
    return node;
  }

  function monthName(m) {
    return t(MONTHS[m - 1]);
  }

  function render(customs, current) {
    stopFling();
    const order = Array.from({ length: 12 }, (_, i) => ((current - 1 + i) % 12) + 1);
    const dated = customs.filter((c) => Array.isArray(c.months) && c.months.length && c.months.length < 12);
    const yearRound = customs.length - dated.length;
    const short = dated.filter((c) => c.months.length < SEASON);
    const bands = inLanes(dated.filter((c) => c.months.length >= SEASON).flatMap((c) => runs(c, order)));
    const list = [...dated].sort((a, b) => order.findIndex((m) => a.months.includes(m)) - order.findIndex((m) => b.months.includes(m)));
    const calendar = library.ui.calendar || [];
    const room = phoneQuery().matches ? 2 : 3; // entries under a month before "n more"

    layers = library.art.barahmasa(order);
    const today = h('span', { class: 'lok-bm-today' }, h('em', {}, t(library.ui.today)));
    const date = ctx.now();
    const days = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
    today.style.setProperty('--at', ((date.getDate() - 0.5) / days).toFixed(3));
    const art = h('div', { class: 'lok-bm-art', 'aria-hidden': 'true' }, layers.map(({ node, motion }) => {
      node.classList.add('lok-bm-layer', `lok-bm-${motion || 'still'}`);
      return node;
    }), today);

    const months = order.map((m, i) => {
      const about = calendar[m - 1] || {};
      const items = short.filter((c) => c.months.includes(m));
      const shown = items.length > room + 1 ? items.slice(0, room) : items;
      return h('li', { class: `lok-bm-month${i ? '' : ' is-now'}`, 'aria-current': i ? null : 'date' },
        h('div', { class: 'lok-bm-when' },
          h('h3', {}, h('button', {
            type: 'button', class: 'lok-bm-name', title: t(library.ui.monthCustoms).replace('{m}', monthName(m)),
            on: { click: () => onMonth(m) },
          }, monthName(m))),
          about.lunar ? h('p', { class: 'lok-bm-lunar' }, t(about.lunar), about.season ? h('span', {}, t(about.season)) : null) : null,
        ),
        h('div', { class: 'lok-bm-under' },
          about.line ? h('p', { class: 'lok-bm-line' }, t(about.line)) : null,
          shown.length ? h('ul', {}, shown.map((c) => h('li', {}, entry(c, list)))) : null,
          shown.length < items.length ? h('button', { type: 'button', class: 'lok-bm-rest', on: { click: () => onMonth(m) } },
            t(library.ui.moreInMonth).replace('{n}', items.length - shown.length), h('span', { 'aria-hidden': 'true' }, ' →')) : null,
        ),
      );
    });

    const bandNodes = bands.map((band) => {
      const [primary] = library.names(band.custom);
      const from = monthName(order[band.start]);
      const to = monthName(order[band.end]);
      const node = h('button', {
        type: 'button', class: `lok-bm-band lok-g-${band.custom.group}`, 'data-id': band.custom.id,
        'aria-label': `${primary}: ${from}${band.end > band.start ? ` – ${to}` : ''}`,
        on: { click: () => onOpen(band.custom, list, node) },
      }, h('span', {}, primary));
      node.style.setProperty('--start', String(band.start));
      node.style.setProperty('--len', String(band.end - band.start + 1));
      node.style.setProperty('--lane', String(band.lane));
      return node;
    });
    const lanes = Math.max(0, ...bands.map((b) => b.lane + 1));
    if (yearRound) {
      const always = h('button', { type: 'button', class: 'lok-bm-band lok-bm-always', on: { click: onAll } },
        h('span', {}, `${t(library.ui.yearRound).replace('{n}', yearRound)} ${t(library.ui.seeAll)} ↓`));
      always.style.setProperty('--start', '0');
      always.style.setProperty('--len', '12');
      always.style.setProperty('--lane', String(lanes));
      bandNodes.push(always);
    }

    strip = h('div', { class: 'lok-bm-strip' }, art, h('ol', { class: 'lok-bm-months' }, months), bandNodes);
    strip.style.setProperty('--lanes', String(lanes + (yearRound ? 1 : 0)));
    scroller = h('div', { class: 'lok-bm-scroll', tabindex: '0', role: 'region', 'aria-label': t(library.ui.year) }, strip);
    scroller.addEventListener('scroll', schedule, { passive: true });
    draggable(scroller);

    back = h('button', { type: 'button', class: 'lok-bm-arrow', 'aria-label': t(library.ui.earlier), on: { click: () => { stopFling(); scroller.scrollBy({ left: -2 * column(), behavior: behaviour() }); } } }, arrow('left'));
    forward = h('button', { type: 'button', class: 'lok-bm-arrow', 'aria-label': t(library.ui.later), on: { click: () => { stopFling(); scroller.scrollBy({ left: 2 * column(), behavior: behaviour() }); } } }, arrow('right'));
    dots = order.map((m, i) => h('button', {
      type: 'button', class: 'lok-bm-dot', 'aria-label': monthName(m),
      on: { click: () => { stopFling(); scroller.scrollTo({ left: i * column(), behavior: behaviour() }); } },
    }, h('span', { 'aria-hidden': 'true' }, t(MONTHS_SHORT[m - 1]))));

    element.replaceChildren(
      h('header', { class: 'lok-bm-head' },
        h('div', {},
          h('p', { class: 'lok-eyebrow' }, t(library.ui.barahmasaEyebrow)),
          h('h2', { id: 'lok-bm-title' }, t(library.ui.barahmasa)),
          h('p', { class: 'lok-bm-lede' }, t(library.ui.barahmasaLede)),
        ),
        h('div', { class: 'lok-bm-nav' }, h('div', { class: 'lok-bm-rail' }, dots), back, forward),
      ),
      h('div', { class: 'lok-bm-window' }, scroller, h('span', { class: 'lok-bm-rod', 'aria-hidden': 'true' })),
    );
    element.classList.toggle('is-open', opened || ctx.reducedMotion());
    observe();
    schedule();
  }

  /** Unrolls the scroll once it is well into view, and rests its motion while out of view. */
  function observe() {
    inView?.disconnect();
    if (!('IntersectionObserver' in window)) { element.classList.add('is-open'); return; }
    inView = new IntersectionObserver(([hit]) => {
      // A peek of the heading is not worth animating the painting for.
      element.classList.toggle('is-away', hit.intersectionRatio < 0.25);
      if (hit.intersectionRatio >= 0.4) {
        opened = true;
        element.classList.add('is-open');
        schedule();
      }
    }, { threshold: [0, 0.25, 0.4] });
    inView.observe(element);
  }

  return {
    element,
    render,
    stop: stopFling,
    refit: schedule,
    get offset() { return scroller?.scrollLeft || 0; },
    set offset(value) { if (scroller) scroller.scrollLeft = value; },
  };
}
