// The detail sheet of one custom: its picture, uncropped, on a gallery wall and the reading beside it.
import { h, s, asList, mediaImage, creditText, scriptLang, swipeDown, phoneQuery } from './dom.js';
import { glyph } from './art.js';
import { picture } from './cards.js';
import { EASE, clipTo, fly, onScreen } from './morph.js';
import { TAGS, MONTHS, MONTHS_SHORT } from './strings.js';

/** The twelve months in a labelled row: the custom's months lit, this month ringed. */
function yearLine(months, current, t, label) {
  return h('div', { class: 'lok-year', role: 'img', 'aria-label': label },
    MONTHS_SHORT.map((name, i) => h('span', {
      class: `${months.includes(i + 1) ? 'is-on' : ''}${i + 1 === current ? ' is-now' : ''}`, 'aria-hidden': 'true',
    }, t(name))));
}

/** `locate(custom)` finds the gallery card of a custom, so the picture can fly back to it. */
export function createSheet(ctx, library, locate) {
  const { ui } = library;
  const dialog = h('dialog', { class: 'lok-sheet', 'aria-labelledby': 'lok-sheet-title' });
  const grab = h('div', { class: 'lok-grab', 'aria-hidden': 'true' });
  let items = [];
  let index = -1;
  let origin = null; // where the picture flies from and back to
  let trigger = null; // what focus returns to
  let closing = false;
  let session = 0; // so a finished close animation never shuts a newer sheet

  const t = (v) => ctx.t(v);
  const current = () => items[index] || null;
  const motion = () => !ctx.reducedMotion();
  const originPicture = () => origin?.querySelector('.lok-morph') || null;
  const originBox = () => (origin.closest('.lok-card') || origin).getBoundingClientRect();

  function heading(key) {
    const deva = ui[`heading.${key}`]?.hi || ui[key]?.hi;
    const local = t(ui[key]);
    return h('h3', { class: 'lok-h' },
      deva ? h('span', { class: 'lok-h-deva', lang: 'hi' }, deva) : null,
      deva && ctx.lang() === 'hi' ? null : h('span', { class: 'lok-h-sub' }, local));
  }

  function section(key, value, extra) {
    const text = t(value);
    if (!text) return null;
    return h('section', { class: `lok-sec lok-sec-${key}` }, h('div', { class: 'lok-sec-head' }, heading(key), extra), h('p', {}, text));
  }

  /**
   * The picture hangs whole on a wall washed with its own colours: a painting or photograph with its
   * caption, or the custom's motif framed the same way.
   */
  function wall(custom) {
    const entry = custom.media;
    const image = picture(ctx, library, custom, { fit: 'meet', eager: true });
    const ambient = entry
      ? mediaImage(ctx, entry, () => h('span'), { class: 'lok-ambient', loading: 'eager' })
      : library.art.patternArt(custom.group, custom.id, 'slice');
    ambient.classList.add('lok-ambient');
    const subject = entry && t(entry.subject);
    return h('div', { class: `lok-wall is-${custom.kind}` },
      ambient,
      h('figure', { class: 'lok-plate' },
        h('span', { class: 'lok-slot' }, image),
        entry ? h('figcaption', {},
          subject ? h('b', {}, subject) : null,
          entry.sourceUrl ? h('a', { href: entry.sourceUrl }, creditText(entry)) : h('span', {}, creditText(entry))) : null,
      ),
    );
  }

  function head(custom) {
    const months = (Array.isArray(custom.months) ? custom.months : []).filter((m) => m >= 1 && m <= 12);
    const seasonal = months.length > 0 && months.length < 12;
    const now = ctx.now().getMonth() + 1;
    const monthNames = months.map((m) => t(MONTHS[m - 1])).join(', ');
    const next = seasonal && !months.includes(now)
      ? Array.from({ length: 11 }, (_, i) => ((now + i) % 12) + 1).find((m) => months.includes(m))
      : null;
    const [primary, secondary] = library.names(custom);
    const group = library.groups.find(([key]) => key === custom.group)?.[1];
    return h('header', { class: 'lok-sheet-head' },
      h('p', { class: 'lok-kicker' }, glyph(custom.group), h('span', {}, t(group)), h('span', { class: 'lok-region' }, t(custom.region))),
      h('h2', { id: 'lok-sheet-title' }, primary),
      secondary ? h('p', { class: 'lok-name-alt', lang: scriptLang(secondary) }, secondary) : null,
      h('p', { class: 'lok-when' }, t(custom.when) || (seasonal ? monthNames : t(ui.allYear))),
      seasonal ? h('div', { class: 'lok-year-wrap' },
        yearLine(months, now, t, monthNames),
        h('p', { class: `lok-year-note${next ? '' : ' is-now'}` }, next ? t(ui.nextIn).replace('{m}', t(MONTHS[next - 1])) : t(ui.inSeason)),
      ) : null,
    );
  }

  function body(custom) {
    const place = custom.place && library.places.get(custom.place);
    const placeName = place ? (ctx.lang() === 'hi' ? place.name?.hi : place.name?.en) || custom.place : custom.place;
    const tag = TAGS[custom.tag] ? h('span', { class: `tag tag-${custom.tag}` }, t(TAGS[custom.tag])) : null;
    const links = asList(custom, 'links').filter((l) => /^https:\/\//.test(l.url || ''));

    return h('div', { class: 'lok-sheet-body', tabindex: '-1' },
      head(custom),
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
        h('ul', {}, links.map((l) => h('li', {}, h('a', { href: l.url, lang: scriptLang(l.label || l.url) }, l.label || l.url, h('span', { 'aria-hidden': 'true' }, '↗')))))) : null,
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
    dialog.replaceChildren(grab, h('div', { class: 'lok-sheet-inner' }, wall(custom), h('div', { class: 'lok-sheet-read' }, body(custom), pager())), closeButton);
    const inner = dialog.querySelector('.lok-sheet-inner');
    // On phones the whole sheet scrolls; fade what slides under the handle and the close button.
    inner.addEventListener('scroll', () => dialog.classList.toggle('is-scrolled', inner.scrollTop > 200), { passive: true });
    dialog.classList.remove('is-scrolled');
    dialog.querySelector('.lok-sheet-body').scrollTop = 0;
    inner.scrollTop = 0;
    hang();
  }

  /** Gives the wall the width that suits the picture's shape. */
  function hang() {
    const image = dialog.querySelector('.lok-wall .lok-morph');
    const size = () => {
      const portrait = image.naturalHeight > image.naturalWidth;
      dialog.classList.toggle('is-portrait', portrait);
      dialog.classList.toggle('is-landscape', !portrait && image.naturalWidth > 0);
    };
    dialog.classList.remove('is-portrait', 'is-landscape');
    if (!image) return;
    if (image.tagName !== 'IMG') dialog.classList.add('is-landscape');
    else if (image.complete) size();
    else image.addEventListener('load', size, { once: true });
  }

  function go(delta) {
    index = (index + delta + items.length) % items.length;
    origin = locate?.(current()) || null;
    const focusSelector = delta < 0 ? '.lok-step-prev' : '.lok-step-next';
    render();
    if (motion()) {
      dialog.querySelector('.lok-sheet-read').animate([{ opacity: 0, transform: `translateX(${delta * 22}px)` }, { opacity: 1, transform: 'none' }], { duration: 460, easing: EASE });
      dialog.querySelector('.lok-wall').animate([{ opacity: 0.2 }, { opacity: 1 }], { duration: 560, easing: EASE });
    }
    dialog.querySelector(focusSelector)?.focus({ preventScroll: true });
  }

  /** The picture flies out of whatever was tapped while the panel unfolds around it. */
  async function arrive() {
    const panel = dialog.querySelector('.lok-sheet-inner');
    const target = dialog.querySelector('.lok-wall .lok-morph');
    const source = onScreen(originPicture()) ? originPicture() : null;
    const sheetUp = phoneQuery().matches;
    if (!source) {
      panel.animate([{ opacity: 0, transform: sheetUp ? 'translateY(100%)' : 'translateY(26px) scale(.98)' }, { opacity: 1, transform: 'none' }], { duration: 460, easing: EASE });
      return;
    }
    if (target.decode) {
      panel.style.opacity = '0';
      await Promise.race([target.decode().catch(() => {}), new Promise((done) => setTimeout(done, 160))]);
      panel.style.opacity = '';
      if (!dialog.open || closing || !target.isConnected) return;
    }
    hang();
    fly(dialog, source, target);
    if (sheetUp) panel.animate([{ transform: 'translateY(100%)' }, { transform: 'none' }], { duration: 520, easing: EASE });
    else {
      panel.animate([
        { clipPath: clipTo(originBox(), panel.getBoundingClientRect(), 16), opacity: 0.2 },
        { opacity: 1, offset: 0.25 },
        { clipPath: 'inset(0px 0px 0px 0px round 22px)', opacity: 1 },
      ], { duration: 580, easing: EASE });
    }
    panel.querySelectorAll('.lok-sheet-body > *, .lok-pager').forEach((node, i) => {
      node.animate([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }],
        { duration: 460, delay: 220 + Math.min(i, 7) * 45, easing: EASE, fill: 'backwards' });
    });
    for (const [selector, delay] of [['.lok-plate figcaption', 420], ['.lok-close', 380]]) {
      dialog.querySelector(selector)?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 360, delay, fill: 'backwards' });
    }
  }

  function open(custom, list, from) {
    if (closing) finish();
    session++;
    items = list.includes(custom) ? list : [custom];
    index = items.indexOf(custom);
    origin = from || null;
    trigger = origin?.querySelector('.lok-open, .lok-story') || origin;
    render();
    if (!dialog.open) dialog.showModal();
    dialog.querySelector('.lok-sheet-body').focus({ preventScroll: true });
    if (motion()) arrive();
  }

  function finish() {
    closing = false;
    dialog.classList.remove('is-closing');
    if (dialog.open) dialog.close();
    dialog.replaceChildren();
    dialog.style.transform = '';
    if (trigger?.isConnected) trigger.focus({ preventScroll: true });
  }

  function close(animate) {
    if (!dialog.open || (closing && animate)) return;
    if (!animate || !motion()) { finish(); return; }
    closing = true;
    dialog.classList.add('is-closing');
    const panel = dialog.querySelector('.lok-sheet-inner');
    const big = dialog.querySelector('.lok-wall .lok-morph');
    const small = onScreen(originPicture()) && !phoneQuery().matches ? originPicture() : null;
    let run;
    if (small && big) {
      dialog.querySelectorAll('.lok-sheet-read, .lok-plate figcaption, .lok-close').forEach((node) => {
        node.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, fill: 'forwards' });
      });
      fly(dialog, big, small, 440);
      big.style.visibility = 'hidden';
      run = panel.animate([
        { clipPath: 'inset(0px 0px 0px 0px round 22px)', opacity: 1 },
        { opacity: 0.9, offset: 0.6 },
        { clipPath: clipTo(originBox(), panel.getBoundingClientRect(), 16), opacity: 0 },
      ], { duration: 440, easing: EASE, fill: 'forwards' });
    } else {
      run = panel.animate([{ opacity: 1, transform: 'none' }, { opacity: phoneQuery().matches ? 1 : 0, transform: phoneQuery().matches ? 'translateY(100%)' : 'translateY(18px) scale(.98)' }],
        { duration: 260, easing: 'ease-in', fill: 'forwards' });
    }
    const mine = session;
    const done = () => { if (closing && mine === session) finish(); };
    run.finished.then(done, done);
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
  // The browser may close the dialog on its own (a second Esc); clean up after it.
  dialog.addEventListener('close', () => { if (!dialog.open && dialog.childElementCount) finish(); });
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
