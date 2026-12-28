// Route list (left) and journey controls (bottom).
import { el } from './card.js';

const ICON = {
  prev: 'M15.5 5 8.5 12l7 7', next: 'M8.5 5l7 7-7 7', play: 'M8 5.5v13l11-6.5z', pause: 'M8 5.5v13M16 5.5v13',
  close: 'M6 6l12 12M18 6 6 18', back: 'M11 5l-7 7 7 7M4 12h16', fold: 'M14 6l-6 6 6 6',
};

export function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', ICON[name]);
  path.setAttribute('fill', name === 'play' ? 'currentColor' : 'none');
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-width', name === 'pause' ? '3' : '2');
  path.setAttribute('stroke-linecap', 'round');
  path.setAttribute('stroke-linejoin', 'round');
  svg.append(path);
  return svg;
}

export function createPaths(root, { ctx, tr, onSelect, onStop, onExit, onToggle, onStep, onPlay }) {
  const panel = el('nav', { class: 'yt-paths glass' });
  const title = el('h2');
  const subtitle = el('p');
  const fold = el('button', { class: 'yt-fold', type: 'button', 'aria-expanded': 'true', onclick: () => setCollapsed(!collapsed) }, icon('fold'));
  const body = el('div', { class: 'yt-paths-body' });
  panel.append(el('header', {}, el('div', { class: 'yt-paths-title', onclick: () => collapsed && setCollapsed(false) }, title, subtitle), fold), body);

  const info = el('div', { class: 'yt-journey-info', 'aria-live': 'polite', onclick: () => setCollapsed(false, false) });
  const prev = el('button', { type: 'button', class: 'yt-jbtn', onclick: () => onStep(-1) }, icon('prev'));
  const play = el('button', { type: 'button', class: 'yt-jbtn yt-play', onclick: () => onPlay() }, icon('play'));
  const next = el('button', { type: 'button', class: 'yt-jbtn', onclick: () => onStep(1) }, icon('next'));
  const progress = el('div', { class: 'yt-progress' });
  const leave = el('button', { type: 'button', class: 'yt-jbtn yt-exit', onclick: () => onExit() }, icon('close'));
  const bar = el('div', { class: 'yt-journey glass', role: 'group', hidden: true }, prev, play, next,
    el('div', { class: 'yt-journey-main' }, info, progress), leave);
  root.append(panel, bar);

  let routes = null, places = new Map(), journey = null;
  const compact = matchMedia('(max-width: 700px), (max-height: 500px)');
  let collapsed = compact.matches || ctx.prefs.get('yatra.collapsed', innerWidth < 1100);

  function setCollapsed(value, remember = true) {
    collapsed = value;
    if (remember && !compact.matches) ctx.prefs.set('yatra.collapsed', value);
    panel.classList.toggle('collapsed', value);
    fold.setAttribute('aria-expanded', String(!value));
    fold.setAttribute('aria-label', tr(value ? 'showPaths' : 'hidePaths'));
    fold.title = tr(value ? 'showPaths' : 'hidePaths');
    onToggle?.();
  }

  compact.addEventListener?.('change', () => setCollapsed(compact.matches || ctx.prefs.get('yatra.collapsed', false), false));

  const altitude = (p) => (p?.alt != null ? tr('altitude', { m: new Intl.NumberFormat('en-IN').format(p.alt) }) : '');

  const pick = (action) => {
    if (compact.matches) setCollapsed(true, false);
    action();
  };

  function renderList() {
    if (!routes) {
      body.replaceChildren(el('p', { class: 'yt-note', text: tr('noRoutes') }));
      return;
    }
    body.replaceChildren(el('ul', { class: 'yt-route-list' }, routes.map((r) => el('li', {},
      el('button', { type: 'button', class: 'yt-route', css: { '--c': r.color || '#f6c15b' }, onclick: () => pick(() => onSelect(r.id)) },
        el('span', { class: 'yt-route-name' }, el('b', { text: ctx.t(r.name) }), el('small', { text: tr('stops', { n: r.stops.filter((s) => places.has(s)).length }) })),
        el('span', { class: 'yt-route-intro', text: ctx.t(r.intro) }))))));
  }

  function renderJourney() {
    const { route, stops, index } = journey;
    body.replaceChildren(
      el('div', { class: 'yt-route-head', css: { '--c': route.color || '#f6c15b' } },
        el('button', { type: 'button', class: 'yt-back', onclick: () => onExit() }, icon('back'), tr('allPaths')),
        el('h3', { text: ctx.t(route.name) }),
        el('p', { text: ctx.t(route.intro) })),
      el('ol', { class: 'yt-stoplist', css: { '--c': route.color || '#f6c15b' } },
        el('li', {}, el('button', { type: 'button', 'aria-current': index < 0 ? 'step' : null, onclick: () => pick(() => onStop(-1)) },
          el('i', { text: '✦' }), el('span', {}, tr('wholePath')))),
        stops.map((p, i) => el('li', { class: i < index ? 'done' : null }, el('button', {
          type: 'button', 'aria-current': i === index ? 'step' : null, onclick: () => pick(() => onStop(i)),
        }, el('i', { text: String(i + 1) }), el('span', {}, ctx.t(p.name), el('small', { text: altitude(p) })))))),
      el('p', { class: 'yt-note', text: tr('indicative') }));
    // Scroll only the list itself (scrollIntoView could shift the whole view in Safari).
    const active = body.querySelector('[aria-current]');
    if (active) {
      const a = active.getBoundingClientRect(), b = body.getBoundingClientRect();
      if (b.height && (a.top < b.top || a.bottom > b.bottom)) body.scrollTop += a.top - b.top - b.height / 2;
    }
  }

  function renderBar() {
    bar.hidden = !journey;
    if (!journey) return;
    const { route, stops, index, playing } = journey;
    const place = stops[index];
    bar.style.setProperty('--c', route.color || '#f6c15b');
    bar.setAttribute('aria-label', ctx.t(route.name));
    info.replaceChildren(
      el('b', { text: place ? ctx.t(place.name) : ctx.t(route.name) }),
      el('small', { text: place ? `${tr('stopOf', { i: index + 1, n: stops.length })} · ${ctx.t(route.name)}` : `${tr('wholePath')} · ${tr('stops', { n: stops.length })}` }));
    prev.disabled = index < 0;
    next.disabled = index >= stops.length - 1;
    play.replaceChildren(icon(playing ? 'pause' : 'play'));
    for (const [button, key] of [[prev, 'prev'], [next, 'next'], [leave, 'exit'], [play, playing ? 'pause' : 'play']]) {
      button.setAttribute('aria-label', tr(key));
      button.title = tr(key);
    }
    progress.style.setProperty('--p', stops.length > 1 ? String(Math.max(0, index) / (stops.length - 1)) : '0');
    progress.replaceChildren(el('span', { class: 'yt-track' }, el('span')), ...stops.map((p, i) => el('button', {
      type: 'button', class: i <= index ? 'done' : null, 'aria-label': ctx.t(p.name), title: ctx.t(p.name),
      'aria-current': i === index ? 'step' : null, onclick: () => onStop(i),
    })));
  }

  function setLang() {
    title.textContent = tr('paths');
    subtitle.textContent = tr('pathsSub');
    panel.setAttribute('aria-label', tr('paths'));
    if (journey) renderJourney();
    else renderList();
    renderBar();
    setCollapsed(collapsed, false);
  }

  setLang();

  return {
    panel,
    bar,
    setData(list, byId) {
      places = byId;
      routes = list;
      if (!journey) renderList();
    },
    setJourney(state) {
      journey = state;
      if (journey) renderJourney();
      else renderList();
      renderBar();
    },
    update(state) {
      journey = state;
      if (journey) renderJourney();
      renderBar();
    },
    setLang,
    setCollapsed,
    get collapsed() { return collapsed; },
  };
}
