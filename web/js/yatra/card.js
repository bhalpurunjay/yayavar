// The place card: names, stories with sources tagged, practice, season, live weather and a credited image.
import { season, sunTimes, timeBand } from './geo.js';
import { weatherFor, weatherKind } from './weather.js';

export function el(tag, props, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value == null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    // Set through the CSSOM: the desktop CSP blocks inline style attributes.
    else if (key === 'css') {
      for (const [property, v] of Object.entries(value)) node.style.setProperty(property, v);
    } else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...children.flat().filter((c) => c != null && c !== false));
  return node;
}

const TAG_HI = { shastra: 'शास्त्र', katha: 'कथा', lok: 'लोक-मान्यता', itihas: 'इतिहास' };

/** 'hi' for Devanagari text, so fonts, screen readers and letter-spacing treat it as Hindi. */
export const devaLang = (text) => (/[\u0900-\u097F]/.test(text || '') ? 'hi' : null);

/** The source chip every belief carries: the Hindi word, then the reader's own. */
export function tagChip(tr, lang, name) {
  if (!TAG_HI[name]) return null;
  const label = tr(`tag${name[0].toUpperCase()}${name.slice(1)}`);
  // One inner span keeps the chip a single flex item with natural spacing.
  return el('span', { class: `tag tag-${name}` },
    lang === 'hi' ? label : el('span', {}, el('span', { lang: 'hi', text: TAG_HI[name] }), ` · ${label}`));
}

export function createCard(root, { ctx, tr, data, onClose, onRoute, onGoto, onFly, onResize, onDoli }) {
  const panel = el('aside', { class: 'yt-card glass', 'aria-label': 'Place', hidden: true, 'data-sheet': 'peek' });
  const closeButton = el('button', { class: 'yt-card-close', type: 'button', onclick: () => onClose() }, '×');
  const handle = el('button', { class: 'yt-sheet-handle', type: 'button' }, el('span', { 'aria-hidden': 'true' }));
  const scroll = el('div', { class: 'yt-card-scroll' });
  panel.append(handle, closeButton, scroll);
  root.append(panel);
  let current = null, journey = null, token = 0;
  const compact = matchMedia('(max-width: 700px)');

  /* ---------- bottom sheet (phones) ---------- */

  function setSheet(state) {
    panel.style.height = '';
    panel.dataset.sheet = state;
    handle.setAttribute('aria-expanded', String(state === 'full'));
    handle.setAttribute('aria-label', tr(state === 'full' ? 'sheetLess' : 'sheetMore'));
    onResize?.();
  }

  let drag = null;
  function dragStart(e) {
    if (!compact.matches || e.button > 0 || e.target.closest('a, .yt-card-close, .yt-hero-dots')) return;
    drag = { id: e.pointerId, y: e.clientY, h: panel.offsetHeight, moved: false, last: e.clientY, t: performance.now(), v: 0 };
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* released */ }
  }
  function dragMove(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const dy = e.clientY - drag.y;
    if (Math.abs(dy) > 8) drag.moved = true;
    if (!drag.moved) return;
    const now = performance.now();
    drag.v = (e.clientY - drag.last) / Math.max(1, now - drag.t);
    drag.last = e.clientY;
    drag.t = now;
    panel.classList.add('dragging');
    panel.style.height = `${Math.max(90, Math.min(panel.parentElement.clientHeight - 70, drag.h - dy))}px`;
    onResize?.();
  }
  function dragEnd(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const { moved, v, h } = drag;
    drag = null;
    panel.classList.remove('dragging');
    if (!moved) {
      if (e.currentTarget === handle && e.type === 'pointerup') setSheet(panel.dataset.sheet === 'full' ? 'peek' : 'full');
      return;
    }
    const height = panel.offsetHeight, tall = panel.parentElement.clientHeight;
    if (height < tall * 0.24 || (v > 0.6 && panel.dataset.sheet === 'peek')) {
      setSheet('peek');
      onClose();
    } else if (v < -0.45 || (v <= 0.45 && height > (h > tall * 0.6 ? tall * 0.7 : tall * 0.58))) setSheet('full');
    else setSheet('peek');
  }
  // Keyboard and assistive-technology activation; pointer taps are handled in dragEnd.
  handle.addEventListener('click', (e) => { if (e.detail === 0) setSheet(panel.dataset.sheet === 'full' ? 'peek' : 'full'); });
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) {
    const fn = type === 'pointerdown' ? dragStart : type === 'pointermove' ? dragMove : dragEnd;
    handle.addEventListener(type, fn);
  }
  panel.addEventListener('transitionend', (e) => { if (e.target === panel) onResize?.(); });

  const t = (v) => ctx.t(v);
  const format = (n) => new Intl.NumberFormat('en-IN').format(Math.round(n));
  const clock = (d) => (d ? d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false }) : '—');

  const tag = (name) => tagChip(tr, ctx.lang(), name);

  const section = (title, ...body) => (body.flat().filter(Boolean).length
    ? el('section', { class: 'yt-sec' }, el('h3', { text: title }), ...body)
    : null);

  const bullets = (items) => (items?.length ? el('ul', {}, items.map((i) => el('li', { text: t(i) }))) : null);

  function credit(item, kind) {
    const link = (href, text) => (href ? el('a', { href, text }) : text);
    const subject = item.subject ? t(item.subject) : null;
    return el('figcaption', { class: `yt-credit${subject ? ' painting' : ''}` }, subject ? el('span', { text: `${subject} · ` }) : null,
      `${tr(kind)}: `, link(item.sourceUrl, item.author || item.title || item.id),
      item.license ? ' · ' : '', item.license ? link(item.licenseUrl, item.license) : '');
  }

  /** Photos of this place (best light first), then paintings that depict it. */
  function images(place) {
    const media = data.media || {};
    const band = timeBand(ctx.now());
    const score = (p) => (p.times?.includes(band) ? 0 : p.times?.includes('day') ? 1 : 2);
    const mine = (list, kind) => (list || []).filter((p) => p.place === place.id).sort((a, b) => score(a) - score(b)).map((p) => ({ ...p, kind }));
    return [...mine(media.photos, 'photo'), ...mine(media.art, 'painting')];
  }

  function hero(place) {
    const list = images(place);
    const figure = el('figure', { class: 'yt-hero' });
    // The photo doubles as a drag surface for the bottom sheet.
    figure.addEventListener('pointerdown', dragStart);
    figure.addEventListener('pointermove', dragMove);
    figure.addEventListener('pointerup', dragEnd);
    figure.addEventListener('pointercancel', dragEnd);
    const drawSkyline = () => {
      const terrain = data.terrain;
      // Without theme art the frame keeps its plain gradient.
      if (!terrain || !data.art?.skyline) {
        figure.replaceChildren();
        return;
      }
      const [x, z] = terrain.proj.world(place.lat, place.lon);
      let yaw = 0, best = -1e9;
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2;
        let top = 0;
        for (let r = 3; r < 30; r += 1.5) top = Math.max(top, (terrain.heightAt(x + Math.sin(a) * r, z - Math.cos(a) * r)) / (r + 4));
        if (top > best) { best = top; yaw = a; }
      }
      const snowline = season(ctx.now(), data.climate).snowline;
      figure.replaceChildren(data.art.skyline(terrain, x, z, yaw, timeBand(ctx.now()), snowline),
        el('figcaption', { class: 'yt-credit', text: tr('skyline') }));
    };
    if (!list.length) {
      figure.classList.add('generated');
      requestAnimationFrame(drawSkyline);
      return figure;
    }
    let index = 0;
    const paint = () => {
      const item = list[index];
      const [fx = 0.5, fy = 0.5] = item.focal || [];
      const img = el('img', {
        src: ctx.asset(item.file), alt: item.title || t(place.name), decoding: 'async',
        css: { 'object-position': `${fx * 100}% ${fy * 100}%` },
      });
      img.addEventListener('load', () => img.classList.add('ready'), { once: true });
      img.addEventListener('error', () => { figure.classList.add('generated'); drawSkyline(); }, { once: true });
      const dots = list.length > 1
        ? el('div', { class: 'yt-hero-dots' }, list.map((_, i) => el('button', {
          type: 'button', 'aria-label': `${i + 1} / ${list.length}`, 'aria-current': i === index ? 'true' : null,
          onclick: () => { index = i; paint(); },
        })))
        : null;
      figure.replaceChildren(...[img, credit(item, item.kind), dots].filter(Boolean));
    };
    paint();
    return figure;
  }

  function winter(place) {
    const month = ctx.now().getMonth() + 1;
    const seats = data.seasons?.winterSeats || [];
    const places = data.places || [];
    const boxes = [];
    for (const seat of seats) {
      const active = seat.months?.includes(month);
      const isShrine = seat.shrine === place.id;
      const isSeat = seat.seatPlace === place.id && active;
      if (!isShrine && !isSeat) continue;
      const otherId = isShrine ? seat.seatPlace : seat.shrine;
      const other = places.find((p) => p.id === otherId);
      boxes.push(el('div', { class: `yt-winter${active ? ' active' : ''}` },
        el('p', { class: 'yt-winter-title' }, el('span', { 'aria-hidden': 'true', text: '❄ ' }), tr(active ? 'winterSeat' : 'winterSeatOther')),
        el('p', { class: 'yt-winter-seat', text: t(seat.seat) }),
        active ? el('p', {}, tag(seat.tag), ' ', t(seat.text)) : null,
        other && seat.seatPlace && places.some((p) => p.id === seat.shrine)
          ? el('button', { type: 'button', class: 'chip yt-doli-btn', onclick: () => onDoli(seat.shrine) }, tr(active ? 'descent' : 'ascent'))
          : null,
        other ? el('button', { type: 'button', class: 'chip yt-goto', onclick: () => onGoto(other) }, '→ ', t(other.name)) : null));
    }
    return boxes;
  }

  function nowRow(place) {
    const { rise, set } = sunTimes(ctx.now(), place.lat, place.lon);
    const row = el('div', { class: 'yt-now' });
    const wx = el('a', { class: 'yt-wx', href: 'https://open-meteo.com/', hidden: true });
    row.append(wx, el('span', { class: 'yt-sun' },
      el('span', {}, el('small', { text: tr('sunrise') }), clock(rise)),
      el('span', {}, el('small', { text: tr('sunset') }), clock(set))));
    if (ctx.online()) {
      const mine = token;
      weatherFor(place).then((w) => {
        if (mine !== token || w.temperature == null) return;
        const kind = weatherKind(w.code);
        const icon = { clear: '☀', cloud: '☁', fog: '≋', snow: '❄', storm: '⚡', rain: '☂' }[kind];
        const depth = w.snowDepth > 0.004 ? tr('snowDepth', { cm: Math.round(w.snowDepth * 100) }) : null;
        wx.replaceChildren(el('b', { text: `${icon} ${Math.round(w.temperature)}°C` }),
          el('span', { text: [tr(`w${kind[0].toUpperCase()}${kind.slice(1)}`), depth].filter(Boolean).join(' · ') }),
          el('small', { text: 'Open-Meteo' }));
        wx.hidden = false;
        if (kind === 'snow') data.onSnowing?.(place.id);
      }).catch(() => {});
    }
    return row;
  }

  function render() {
    token++;
    const place = current;
    const name = place.name || {};
    const primary = ctx.lang() === 'en' ? name.en : name.hi || name.en;
    const secondary = ctx.lang() === 'en' ? name.hi : name.en;
    const routes = (data.routes || []).filter((r) => r.stops?.includes(place.id));
    const customs = (data.customs || []).filter((c) => c.place === place.id);
    closeButton.setAttribute('aria-label', tr('close'));
    panel.setAttribute('aria-label', primary || place.id);

    const story = (place.story || []).map((s) => el('p', { class: 'yt-story' }, tag(s.tag), el('span', { text: t(s.text) })));
    const traditions = (place.traditions || []).map((x) => el('div', { class: 'yt-tradition' }, el('b', { text: t(x.who) }), el('span', { text: t(x.belief) })));
    const altitude = place.alt != null ? tr('altitude', { m: format(place.alt) }) : null;
    const kind = place.kind || 'temple';
    const kindName = tr.find(`kind.${kind}`) ?? kind.charAt(0).toUpperCase() + kind.slice(1);
    // The full-screen view only when there is a photograph of this very place.
    const darshan = images(place).some((i) => i.kind === 'photo')
      ? el('button', { type: 'button', class: 'yt-darshan', onclick: () => ctx.navigate('darshan', { place: place.id }) },
        el('span', { 'aria-hidden': 'true', text: data.art?.darshanGlyph || '✦' }), tr('darshan'))
      : null;

    scroll.replaceChildren(...[
      hero(place),
      journey ? el('p', { class: 'yt-journey-tag' }, el('i', { css: { background: journey.color } }), `${t(journey.name)} · ${tr('stopOf', { i: journey.index + 1, n: journey.total })}`) : null,
      el('header', { class: 'yt-title' },
        el('p', { class: 'yt-kind', text: [kindName, altitude].filter(Boolean).join(' · ') }),
        el('h2', { lang: devaLang(primary), text: primary || place.id }),
        el('p', { class: 'yt-latin' }, secondary ? el('span', { lang: devaLang(secondary), text: secondary }) : null,
          secondary && place.region ? ' · ' : null, t(place.region)),
        place.tagline ? el('p', { class: 'yt-tagline', text: t(place.tagline) }) : null,
        place.altNote ? el('p', { class: 'yt-altnote', text: t(place.altNote) }) : null),
      darshan ? el('div', { class: 'yt-actions' }, darshan) : null,
      nowRow(place),
      ...winter(place),
      section(tr('story'), story),
      section(tr('traditions'), traditions),
      section(tr('practice'), bullets(place.practice)),
      section(tr('etiquette'), bullets(place.etiquette)),
      section(tr('season'), place.season ? el('p', { text: t(place.season) }) : null),
      section(tr('calendar'), place.calendar ? el('p', { text: t(place.calendar) }) : null),
      section(tr('customs'), customs.map((c) => el('button', { type: 'button', class: 'yt-custom', onclick: () => ctx.navigate('lok', { place: place.id }) },
        el('b', { text: t(c.name) }), c.when ? el('span', { text: t(c.when) }) : null, tag(c.tag)))),
      section(tr('onPaths'), routes.length ? el('div', { class: 'yt-paths-chips' }, routes.map((r) => el('button', {
        type: 'button', class: 'chip', onclick: () => onRoute(r.id, place.id),
      }, el('i', { css: { background: r.color || '#f6c15b' } }), t(r.name)))) : null),
      section(tr('links'), place.links?.length ? el('ul', { class: 'yt-links' }, place.links.map((l) => el('li', {}, el('a', { href: l.url, text: `${l.label} ↗` })))) : null),
      el('button', { type: 'button', class: 'chip yt-fly', onclick: () => onFly(place) }, tr('flyHere')),
    ].filter(Boolean));
  }

  return {
    element: panel,
    get place() { return current; },
    get open() { return !panel.hidden; },
    show(place, info = null) {
      const changed = current?.id !== place.id;
      current = place;
      journey = info;
      render();
      if (panel.hidden) {
        panel.hidden = false;
        setSheet('peek');
        panel.getBoundingClientRect();
      }
      // Reset after un-hiding: scroll positions cannot be set on hidden elements.
      if (changed) scroll.scrollTop = 0;
      panel.classList.add('open');
    },
    refresh() {
      if (panel.hidden || !current) return;
      handle.setAttribute('aria-label', tr(panel.dataset.sheet === 'full' ? 'sheetLess' : 'sheetMore'));
      render();
    },
    hide() {
      if (panel.hidden) return;
      panel.classList.remove('open');
      panel.hidden = true;
      current = null;
      token++;
    },
  };
}
