// Route list (left) and journey controls (bottom).
import { el, devaLang } from './card.js';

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

export function createPaths(root, { ctx, tr, onSelect, onStop, onExit, onToggle, onStep, onPlay, onPreview }) {
  const panel = el('nav', { class: 'yt-paths glass' });
  const title = el('h2');
  const subtitle = el('p');
  const fold = el('button', { class: 'yt-fold', type: 'button', 'aria-expanded': 'true', onclick: () => setCollapsed(!collapsed) }, icon('fold'));
  const body = el('div', { class: 'yt-paths-body' });
  panel.append(el('header', {}, el('div', { class: 'yt-paths-title', onclick: () => collapsed && setCollapsed(false) }, title, subtitle), fold), body);
  const flyout = el('div', { class: 'yt-flyout glass', role: 'tooltip', id: 'yt-flyout', hidden: true });

  const info = el('div', { class: 'yt-journey-info', 'aria-live': 'polite', onclick: () => setCollapsed(false, false) });
  const prev = el('button', { type: 'button', class: 'yt-jbtn', onclick: () => onStep(-1) }, icon('prev'));
  const play = el('button', { type: 'button', class: 'yt-jbtn yt-play', onclick: () => onPlay() }, icon('play'));
  const next = el('button', { type: 'button', class: 'yt-jbtn', onclick: () => onStep(1) }, icon('next'));
  const progress = el('div', { class: 'yt-progress' });
  const stats = el('p', { class: 'yt-stats' });
  const leave = el('button', { type: 'button', class: 'yt-jbtn yt-exit', onclick: () => onExit() }, icon('close'));
  const main = el('div', { class: 'yt-journey-main' }, info, progress, stats);
  const bar = el('div', { class: 'yt-journey glass', role: 'group', hidden: true }, prev, play, next, main, leave);
  root.append(panel, bar, flyout);

  let routes = null, places = new Map(), journey = null;
  let profile = null, dots = [], lamp = null;
  const compact = matchMedia('(max-width: 700px), (max-height: 500px)');
  const hover = matchMedia('(hover: hover) and (pointer: fine)');
  let collapsed = compact.matches || ctx.prefs.get('yatra.collapsed', innerWidth < 1100);

  function setCollapsed(value, remember = true) {
    collapsed = value;
    if (remember && !compact.matches) ctx.prefs.set('yatra.collapsed', value);
    panel.classList.toggle('collapsed', value);
    fold.setAttribute('aria-expanded', String(!value));
    fold.setAttribute('aria-label', tr(value ? 'showPaths' : 'hidePaths'));
    fold.title = tr(value ? 'showPaths' : 'hidePaths');
    if (value) hideFlyout();
    onToggle?.();
  }

  compact.addEventListener?.('change', () => setCollapsed(compact.matches || ctx.prefs.get('yatra.collapsed', false), false));

  const format = (n) => new Intl.NumberFormat('en-IN').format(Math.round(n));
  const altitude = (p) => (p?.alt != null ? tr('altitude', { m: format(p.alt) }) : '');

  const pick = (action) => {
    hideFlyout();
    if (compact.matches) setCollapsed(true, false);
    action();
  };

  /* ---------- route flyout with a ghost of the path ---------- */

  let flyTimer = 0;
  function showFlyout(route, row) {
    if (!hover.matches || compact.matches || journey) return;
    clearTimeout(flyTimer);
    const stops = route.stops.map((id) => places.get(id)).filter(Boolean);
    flyout.style.setProperty('--c', route.color || '#f6c15b');
    flyout.replaceChildren(
      el('h3', { text: ctx.t(route.name) }),
      el('p', { text: ctx.t(route.intro) }),
      el('ol', {}, stops.map((p) => el('li', { text: ctx.t(p.name) }))));
    flyout.hidden = false;
    const at = row.getBoundingClientRect(), frame = root.getBoundingClientRect();
    flyout.style.setProperty('left', `${Math.round(panel.offsetLeft + panel.offsetWidth + 10)}px`);
    const top = Math.min(at.top - frame.top - 8, frame.height - flyout.offsetHeight - 12);
    flyout.style.setProperty('top', `${Math.round(Math.max(panel.offsetTop, top))}px`);
    onPreview?.(route.id);
  }
  function hideFlyout() {
    clearTimeout(flyTimer);
    flyTimer = setTimeout(() => {
      if (!flyout.hidden) onPreview?.(null);
      flyout.hidden = true;
    }, 90);
  }

  function renderList() {
    hideFlyout();
    if (!routes) {
      body.replaceChildren(el('p', { class: 'yt-note', text: tr('noRoutes') }));
      return;
    }
    body.replaceChildren(el('ul', { class: 'yt-route-list' }, routes.map((r) => {
      const count = tr('stops', { n: r.stops.filter((s) => places.has(s)).length });
      const row = el('button', {
        type: 'button', class: 'yt-route', css: { '--c': r.color || '#f6c15b' }, onclick: () => pick(() => onSelect(r.id)),
        'aria-describedby': 'yt-flyout',
      },
        el('span', { class: 'yt-route-name' }, el('b', { text: ctx.t(r.name) }), el('small', { text: count })),
        el('span', { class: 'yt-route-intro', text: ctx.t(r.intro) }));
      row.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') showFlyout(r, row); });
      row.addEventListener('focus', () => { if (row.matches(':focus-visible')) showFlyout(r, row); });
      row.addEventListener('pointerleave', hideFlyout);
      row.addEventListener('blur', hideFlyout);
      return el('li', {}, row);
    })));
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

  /* ---------- journey bar: elevation profile as the progress track ---------- */

  const yOf = (alt) => (profile ? 88 - ((alt - profile.min) / Math.max(400, profile.max - profile.min)) * 74 : 50);

  function altAt(d) {
    const s = profile.samples;
    let i = 1;
    while (i < s.length - 1 && s[i].d < d) i++;
    const a = s[i - 1] || s[0], b = s[i] || s[0];
    return a.alt + (b.alt - a.alt) * Math.max(0, Math.min(1, (d - a.d) / (b.d - a.d || 1)));
  }

  function profileArt() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 1000 100');
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('aria-hidden', 'true');
    const path = (d, cls) => {
      const node = document.createElementNS(ns, 'path');
      node.setAttribute('d', d);
      node.setAttribute('class', cls);
      svg.append(node);
    };
    const x = (s) => ((s.d / profile.total) * 1000).toFixed(1);
    const line = (list) => list.map((s, i) => `${i ? 'L' : 'M'}${x(s)} ${yOf(s.alt).toFixed(1)}`).join(' ');
    if (profile.samples.length) {
      path(`${line(profile.samples)} L1000 100 L0 100 Z`, 'yt-area');
      let run = [];
      const flush = () => { if (run.length > 1) path(line(run), run[0].arc ? 'yt-line arc' : 'yt-line'); };
      for (const s of profile.samples) {
        if (run.length && !!s.arc !== !!run[0].arc) {
          flush();
          run = [run[run.length - 1]];
          run[0] = { ...run[0], arc: s.arc };
        }
        run.push(s);
      }
      flush();
    }
    return svg;
  }

  function buildProgress() {
    const { stops } = journey;
    const marks = profile?.marks;
    dots = stops.map((p, i) => {
      const at = marks ? marks[i].d / profile.total : stops.length > 1 ? i / (stops.length - 1) : 0.5;
      return el('button', {
        type: 'button', title: ctx.t(p.name), 'aria-label': [ctx.t(p.name), altitude(p)].filter(Boolean).join(', '),
        css: { left: `${(at * 100).toFixed(2)}%`, top: `${marks ? yOf(marks[i].alt).toFixed(1) : 50}%` },
        onclick: () => onStop(i),
      });
    });
    lamp = el('span', { class: 'yt-lamp', 'aria-hidden': 'true', hidden: true });
    progress.classList.toggle('profiled', !!profile);
    progress.replaceChildren(...[profile ? profileArt() : el('span', { class: 'yt-track' }), ...dots, lamp].filter(Boolean));
    const heights = stops.map((p) => p.alt).filter(Number.isFinite);
    // Only the stops' own altitudes: the drawn line is not the pilgrim road, so no distances or climbs.
    stats.textContent = heights.length
      ? tr('stopAltitudes', { lo: format(Math.min(...heights)), hi: format(Math.max(...heights)) }) : '';
  }

  /** Places the travelling lamp at distance d (km) along the profile. */
  function walkTo(d) {
    if (!lamp || !profile) return;
    lamp.hidden = d == null;
    if (d == null) return;
    lamp.style.setProperty('left', `${((d / profile.total) * 100).toFixed(2)}%`);
    lamp.style.setProperty('top', `${yOf(altAt(d)).toFixed(1)}%`);
  }

  function setProfile(data) {
    profile = data;
    if (!journey) return;
    buildProgress();
    renderBar();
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
    play.replaceChildren(icon(playing ? 'pause' : 'play'), ...(ring ? [ring] : []));
    for (const [button, key] of [[prev, 'prev'], [next, 'next'], [leave, 'exit'], [play, playing ? 'pause' : 'play']]) {
      button.setAttribute('aria-label', tr(key));
      button.title = tr(key);
    }
    if (dots.length !== stops.length) buildProgress();
    dots.forEach((dot, i) => {
      dot.classList.toggle('done', i <= index);
      if (i === index) dot.setAttribute('aria-current', 'step');
      else dot.removeAttribute('aria-current');
    });
    if (profile) walkTo(index >= 0 ? profile.marks[index].d : null);
  }

  /* ---------- dwell ring around Play ---------- */

  let ring = null;
  /** Shows the time left at a stop: {ms, elapsed, held}, or null to clear. */
  function dwell(state) {
    ring?.remove();
    ring = null;
    if (!state || ctx.reducedMotion()) return;
    const ns = 'http://www.w3.org/2000/svg';
    ring = document.createElementNS(ns, 'svg');
    ring.setAttribute('class', 'yt-dwell');
    ring.setAttribute('viewBox', '0 0 40 40');
    ring.setAttribute('aria-hidden', 'true');
    const circle = document.createElementNS(ns, 'circle');
    for (const [k, v] of Object.entries({ cx: 20, cy: 20, r: 18.5, pathLength: 100 })) circle.setAttribute(k, String(v));
    ring.append(circle);
    ring.style.setProperty('--ms', `${state.ms}ms`);
    ring.style.setProperty('--delay', `${-state.elapsed}ms`);
    ring.style.setProperty('--state', state.held ? 'paused' : 'running');
    play.append(ring);
  }

  // Swipe along the journey bar to move between stops.
  let swipe = null;
  main.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') swipe = { x: e.clientX, y: e.clientY }; });
  main.addEventListener('pointerup', (e) => {
    if (!swipe) return;
    const dx = e.clientX - swipe.x, dy = e.clientY - swipe.y;
    swipe = null;
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4) onStep(dx < 0 ? 1 : -1);
  });
  main.addEventListener('pointercancel', () => { swipe = null; });

  function setLang() {
    title.textContent = tr('paths');
    subtitle.textContent = tr('pathsSub');
    subtitle.lang = devaLang(subtitle.textContent) || '';
    panel.setAttribute('aria-label', tr('paths'));
    if (journey) {
      renderJourney();
      buildProgress();
    } else renderList();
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
      const changed = journey?.route !== state?.route;
      journey = state;
      if (changed) {
        profile = null;
        dots = [];
        stats.textContent = '';
        dwell(null);
      }
      if (journey) renderJourney();
      else renderList();
      renderBar();
    },
    update(state) {
      journey = state;
      if (journey) renderJourney();
      renderBar();
    },
    setProfile,
    walkTo,
    dwell,
    setLang,
    setCollapsed,
    get collapsed() { return collapsed; },
  };
}
