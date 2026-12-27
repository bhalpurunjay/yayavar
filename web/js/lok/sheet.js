// The detail sheet of one custom: a painting on the left, the reading on the right.
import { h, s, asList, mediaImage, creditText, swipeDown } from './dom.js';
import { glyph } from './art.js';
import { TAGS, MONTHS, MONTHS_SHORT } from './strings.js';

const HEADINGS = {
  belief: 'मान्यता', practice: 'प्रथा', etiquette: 'मर्यादा', food: 'प्रसाद', when: 'कब', where: 'कहाँ', links: 'और पढ़ें',
};

/** A 12-part wheel of the year, lit for the months of the custom, with the current month marked. */
export function monthWheel(months, current, label, centre) {
  const all = !months?.length;
  const svg = s('svg', { viewBox: '-50 -50 100 100', class: 'lok-wheel', role: 'img', 'aria-label': label });
  for (let m = 1; m <= 12; m++) {
    const a0 = ((m - 1) / 12) * Math.PI * 2 - Math.PI / 2 + 0.035;
    const a1 = (m / 12) * Math.PI * 2 - Math.PI / 2 - 0.035;
    const pt = (a, r) => `${(Math.cos(a) * r).toFixed(2)} ${(Math.sin(a) * r).toFixed(2)}`;
    const on = all || months.includes(m);
    svg.append(s('path', {
      d: `M${pt(a0, 42)}A42 42 0 0 1 ${pt(a1, 42)}L${pt(a1, 30)}A30 30 0 0 0 ${pt(a0, 30)}Z`,
      class: `${on ? (all ? 'all' : 'on') : 'off'}${m === current ? ' now' : ''}`,
    }));
    if (m === current) {
      const mid = (a0 + a1) / 2;
      svg.append(s('circle', { cx: (Math.cos(mid) * 47).toFixed(2), cy: (Math.sin(mid) * 47).toFixed(2), r: 2, class: 'dot' }));
    }
  }
  svg.append(s('text', { x: 0, y: 1, class: 'lok-wheel-text', 'text-anchor': 'middle', 'dominant-baseline': 'middle' }, all ? '∞' : centre));
  return svg;
}

export function createSheet(ctx, library) {
  const { ui, art: pictures } = library;
  const dialog = h('dialog', { class: 'lok-sheet', 'aria-labelledby': 'lok-sheet-title' });
  const grab = h('div', { class: 'lok-grab', 'aria-hidden': 'true' });
  let items = [];
  let index = -1;
  let origin = null;

  const t = (v) => ctx.t(v);
  const current = () => items[index] || null;

  function heading(key) {
    const local = t(ui[key]);
    return h('h3', { class: 'lok-h' }, h('span', { class: 'lok-h-deva', lang: 'hi' }, HEADINGS[key]),
      ctx.lang() === 'hi' ? null : h('span', { class: 'lok-h-sub' }, local));
  }

  function section(key, value, extra) {
    const text = t(value);
    if (!text) return null;
    return h('section', { class: `lok-sec lok-sec-${key}` }, heading(key), extra, h('p', {}, text));
  }

  function art(custom) {
    const entry = library.mediaFor(custom);
    const fallback = () => pictures.patternArt(custom.group, custom.id, 'meet');
    const node = entry ? mediaImage(ctx, entry, fallback, { loading: 'eager' }) : fallback();
    const [primary, secondary] = library.names(custom);
    const group = library.groups.find(([key]) => key === custom.group)?.[1];
    return h('div', { class: `lok-sheet-art lok-g-${custom.group}` },
      node,
      h('div', { class: 'lok-frame', 'aria-hidden': 'true' }, Array.from({ length: 4 }, () => pictures.cornerOrnament())),
      h('div', { class: 'lok-sheet-name' },
        h('p', { class: 'lok-pill' }, glyph(custom.group), t(group)),
        h('h2', { id: 'lok-sheet-title' }, primary),
        secondary ? h('p', { class: 'lok-name-alt' }, secondary) : null,
      ),
      entry ? h('p', { class: 'lok-credit' }, entry.sourceUrl ? h('a', { href: entry.sourceUrl }, creditText(entry)) : creditText(entry)) : null,
    );
  }

  function body(custom) {
    const months = Array.isArray(custom.months) ? custom.months : [];
    const month = ctx.now().getMonth() + 1;
    const monthNames = months.length ? months.map((m) => t(MONTHS[m - 1])).join(', ') : t(ui.allYear);
    const place = custom.place && library.places.get(custom.place);
    const placeName = place ? (ctx.lang() === 'hi' ? place.name?.hi : place.name?.en) || custom.place : custom.place;
    const tag = TAGS[custom.tag] ? h('span', { class: `tag tag-${custom.tag}` }, t(TAGS[custom.tag])) : null;
    const links = asList(custom, 'links').filter((l) => /^https:\/\//.test(l.url || ''));

    return h('div', { class: 'lok-sheet-body', tabindex: '-1' },
      h('div', { class: 'lok-sheet-when' },
        monthWheel(months, month, monthNames, t(MONTHS_SHORT[month - 1])),
        h('div', {},
          h('p', { class: 'lok-region' }, t(custom.region)),
          h('p', { class: 'lok-when-text' }, t(custom.when) || monthNames),
          h('p', { class: 'lok-when-months' }, monthNames),
        ),
      ),
      section('belief', custom.belief, tag),
      section('practice', custom.practice),
      section('etiquette', custom.etiquette),
      section('food', custom.food),
      custom.place ? h('div', { class: 'lok-sheet-place' },
        h('button', {
          type: 'button', class: 'lok-map',
          on: { click: () => { close(false); ctx.navigate('yatra', { place: custom.place }); } },
        }, glyph('yatra'), h('span', {}, t(ui.seeOnMap).replace('{p}', placeName)), h('span', { class: 'lok-arrow', 'aria-hidden': 'true' }, '→')),
      ) : null,
      links.length ? h('section', { class: 'lok-sec lok-sec-links' }, heading('links'),
        h('ul', {}, links.map((l) => h('li', {}, h('a', { href: l.url }, l.label || l.url, h('span', { 'aria-hidden': 'true' }, ' ↗')))))) : null,
    );
  }

  function pager() {
    if (items.length < 2) return null;
    const step = (delta, key) => {
      const other = items[(index + delta + items.length) % items.length];
      return h('button', { type: 'button', class: `lok-step lok-step-${key}`, on: { click: () => go(delta) } },
        h('span', { class: 'lok-step-label' }, delta < 0 ? `← ${t(ui.prev)}` : `${t(ui.next)} →`),
        h('span', { class: 'lok-step-name' }, library.names(other)[0]));
    };
    return h('nav', { class: 'lok-pager' }, step(-1, 'prev'), h('span', { class: 'lok-count' }, `${index + 1} / ${items.length}`), step(1, 'next'));
  }

  function render() {
    const custom = current();
    if (!custom) return;
    const closeButton = h('button', { type: 'button', class: 'lok-close', 'aria-label': t(ui.close), title: t(ui.close), on: { click: () => close(true) } },
      s('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, s('path', { d: 'M6 6l12 12M18 6L6 18', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round' })));
    dialog.replaceChildren(grab, h('div', { class: 'lok-sheet-inner' }, art(custom), h('div', { class: 'lok-sheet-read' }, body(custom), pager())), closeButton);
    const inner = dialog.querySelector('.lok-sheet-inner');
    // On phones the whole sheet scrolls; fade what slides under the handle and the close button.
    inner.addEventListener('scroll', () => dialog.classList.toggle('is-scrolled', inner.scrollTop > 200), { passive: true });
    dialog.classList.remove('is-scrolled');
    dialog.querySelector('.lok-sheet-body').scrollTop = 0;
    inner.scrollTop = 0;
  }

  function go(delta) {
    index = (index + delta + items.length) % items.length;
    origin = null;
    const focusSelector = delta < 0 ? '.lok-step-prev' : '.lok-step-next';
    render();
    const reading = dialog.querySelector('.lok-sheet-read');
    if (!ctx.reducedMotion()) {
      reading.animate([{ opacity: 0, transform: `translateX(${delta * 18}px)` }, { opacity: 1, transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.2,.8,.2,1)' });
    }
    dialog.querySelector(focusSelector)?.focus({ preventScroll: true });
  }

  /** Runs `update` inside a view transition that morphs the card picture into the sheet art (or back). */
  function transition(from, update, to) {
    if (!from || !document.startViewTransition || ctx.reducedMotion()) { update(); return; }
    from.style.viewTransitionName = 'lok-art';
    let target = null;
    const vt = document.startViewTransition(() => {
      from.style.viewTransitionName = '';
      update();
      target = to();
      if (target) target.style.viewTransitionName = 'lok-art';
    });
    vt.finished.finally(() => { if (target) target.style.viewTransitionName = ''; });
  }

  function open(custom, list, card) {
    items = list.includes(custom) ? list : [custom];
    index = items.indexOf(custom);
    origin = card || null;
    const show = () => {
      render();
      if (!dialog.open) dialog.showModal();
      dialog.querySelector('.lok-sheet-body').focus({ preventScroll: true });
    };
    const media = card?.querySelector('.lok-card-media');
    const morph = Boolean(media && document.startViewTransition && !ctx.reducedMotion());
    dialog.classList.toggle('is-morph', morph);
    if (morph) transition(media, show, () => dialog.querySelector('.lok-sheet-art'));
    else show();
  }

  function close(animate) {
    if (!dialog.open) return;
    const card = origin && origin.isConnected ? origin : null;
    const finish = () => {
      dialog.close();
      dialog.replaceChildren();
      dialog.style.transform = '';
      card?.querySelector('.lok-open')?.focus({ preventScroll: true });
    };
    if (!animate || ctx.reducedMotion()) { finish(); return; }
    const art = dialog.querySelector('.lok-sheet-art');
    const media = card?.querySelector('.lok-card-media');
    if (art && media) transition(art, finish, () => media);
    else {
      dialog.classList.add('is-closing');
      setTimeout(() => { dialog.classList.remove('is-closing'); finish(); }, 220);
    }
  }

  // Touch: swipe sideways for the next or previous custom, pull the handle down to close.
  let swipe = null;
  dialog.addEventListener('pointerdown', (event) => {
    swipe = event.pointerType === 'mouse' ? null : { x: event.clientX, y: event.clientY };
  });
  dialog.addEventListener('pointerup', (event) => {
    if (!swipe || items.length < 2) return;
    const dx = event.clientX - swipe.x;
    const dy = event.clientY - swipe.y;
    swipe = null;
    if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.8) go(dx < 0 ? 1 : -1);
  });
  dialog.addEventListener('pointercancel', () => { swipe = null; });
  swipeDown(grab, dialog, () => close(true));

  dialog.addEventListener('cancel', (event) => { event.preventDefault(); close(true); });
  dialog.addEventListener('click', (event) => { if (event.target === dialog) close(true); });
  dialog.addEventListener('keydown', (event) => {
    if (items.length < 2 || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'ArrowRight') { event.preventDefault(); go(1); }
    else if (event.key === 'ArrowLeft') { event.preventDefault(); go(-1); }
  });

  return {
    element: dialog,
    open,
    close,
    refresh() { if (dialog.open) render(); },
  };
}
