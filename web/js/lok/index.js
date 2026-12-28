// Lok: an editorial gallery of customs and beliefs.
import { h, s, asList, loadOptional, loadWords, loadArt, mediaImage, creditText, phoneQuery } from './dom.js';
import { glyph, PLAIN_ART } from './art.js';
import { createSheet } from './sheet.js';
import { UI, GROUP_ORDER, MONTHS, TAGS } from './strings.js';

export async function mount(root, ctx) {
  const t = (v) => ctx.t(v);
  const month = () => ctx.now().getMonth() + 1;
  const filter = { group: 'all', season: false, place: null };
  let customs = [];
  let arts = [];
  let photos = [];
  let cardsById = new Map();
  let loaded = false;
  let pending = null;

  // The theme's words and paintings; a theme without them gets the plain ones.
  const ui = await loadWords(ctx, 'ui-lok', UI);
  const art = { ...PLAIN_ART, ...await loadArt(ctx, ui.art) };

  const library = {
    ui,
    art,
    groups: [],
    places: new Map(),
    names(custom) {
      const { en = '', hi = '' } = custom.name || {};
      const [primary, secondary] = ctx.lang() === 'hi' ? [hi || en, en] : [en || hi, hi];
      return [primary || custom.id || '', secondary && secondary !== primary ? secondary : ''];
    },
    mediaFor: (custom) => custom.media || null,
  };

  const inSeason = (custom) => Array.isArray(custom.months) && custom.months.includes(month());

  /** The paths present in the customs, in their settled order, each with the theme's name for it. */
  function groupsOf(list) {
    return [...new Set([...GROUP_ORDER, ...list.map((c) => c.group)])]
      .filter((key) => list.some((c) => c.group === key))
      .map((key) => [key, ui[`group.${key}`] || `${key[0].toUpperCase()}${key.slice(1)}`]);
  }

  /** Each painting or photograph heads at most one card, so the gallery stays varied. */
  function assignMedia() {
    const used = new Set();
    const pick = (test) => {
      const found = [...arts, ...photos].find((m) => !used.has(m.id) && test(m));
      if (found) used.add(found.id);
      return found;
    };
    const ordered = [...customs].sort((a, b) => inSeason(b) - inSeason(a));
    for (const custom of ordered) {
      custom.media = pick((m) => m.custom === custom.id) || (custom.place ? pick((m) => m.place === custom.place) : null) || null;
    }
  }

  async function load() {
    const [data, media, places] = await Promise.all(['customs', 'media', 'places'].map((name) => loadOptional(ctx, name)));
    customs = asList(data, 'customs').filter((c) => c.name && c.group && typeof c.group === 'string');
    library.groups = groupsOf(customs);
    arts = asList(media, 'art').filter((m) => m.file);
    photos = asList(media, 'photos').filter((m) => m.file);
    library.places = new Map(asList(places, 'places').map((p) => [p.id, p]));
    assignMedia();
    loaded = customs.length > 0;
  }

  /* ---------- skeleton ---------- */

  const scroller = h('div', { class: 'lok-scroll' });
  const hero = h('header', { class: 'lok-hero' });
  const bar = h('div', { class: 'lok-bar' });
  const grid = h('div', { class: 'lok-grid', role: 'list' });
  const empty = h('div', { class: 'lok-empty', hidden: true });
  const foot = h('footer', { class: 'lok-foot' });
  const sheet = createSheet(ctx, library);
  const topfade = h('div', { class: 'lok-topfade', 'aria-hidden': 'true' });
  scroller.append(hero, bar, grid, empty, foot);
  root.classList.add('lok');
  root.replaceChildren(scroller, topfade, sheet.element);
  scroller.addEventListener('scroll', () => {
    bar.classList.toggle('is-stuck', scroller.scrollTop > hero.offsetHeight - 130);
    root.classList.toggle('is-scrolled', scroller.scrollTop > 24);
  }, { passive: true });

  const observer = 'IntersectionObserver' in window
    ? new IntersectionObserver((entries) => {
      entries.filter((e) => e.isIntersecting).forEach((entry, i) => {
        /** @type {HTMLElement} */ (entry.target).style.setProperty('--delay', `${Math.min(i, 8) * 55}ms`);
        entry.target.classList.add('is-in');
        observer.unobserve(entry.target);
      });
    }, { root: scroller, rootMargin: '0px 0px -40px 0px' })
    : null;

  /* ---------- hero ---------- */

  function renderHero() {
    const painting = arts.length ? arts[Math.floor(ctx.now().getTime() / 864e5) % arts.length] : null;
    const fallback = () => art.heroArt(phoneQuery().matches);
    const picture = painting ? mediaImage(ctx, painting, fallback, { loading: 'eager' }) : fallback();
    const total = customs.length;
    const season = customs.filter(inSeason).length;
    const subject = painting && t(painting.subject);
    const parts = [
      h('div', { class: 'lok-hero-art' }, picture),
      h('div', { class: 'lok-hero-scrim', 'aria-hidden': 'true' }),
      h('div', { class: 'lok-frame', 'aria-hidden': 'true' }, art.cornerOrnament(), art.cornerOrnament(), art.cornerOrnament(), art.cornerOrnament()),
      h('div', { class: 'lok-hero-copy' },
        h('p', { class: 'lok-eyebrow' }, t(ui.eyebrow)),
        h('h1', { class: 'lok-title' }, t(ui.title)),
        ctx.lang() === 'hi' ? null : h('p', { class: 'lok-title-deva', lang: 'hi' }, t(ui.titleDeva)),
        h('p', { class: 'lok-lede' }, t(ui.lede)),
        total ? h('p', { class: 'lok-hero-meta' }, t(ui.counts).replace('{n}', total).replace('{s}', season)) : null,
      ),
      painting ? h('p', { class: 'lok-credit' }, `${t(ui.painting)}: ${subject ? `${subject} · ` : ''}`,
        painting.sourceUrl ? h('a', { href: painting.sourceUrl }, creditText(painting)) : creditText(painting)) : null,
    ];
    hero.replaceChildren(...parts.filter(Boolean));
  }

  /* ---------- filters ---------- */

  function matches(custom, group = filter.group) {
    return (group === 'all' || custom.group === group)
      && (!filter.season || inSeason(custom))
      && (!filter.place || custom.place === filter.place);
  }

  function renderBar() {
    const groups = [['all', ui.all], ...library.groups];
    const chips = groups.map(([key, label]) => {
      const count = customs.filter((c) => matches(c, key)).length;
      return h('button', {
        type: 'button',
        class: `lok-chip${count ? '' : ' is-none'}`,
        'aria-pressed': String(filter.group === key),
        'data-group': key,
        on: { click: () => setFilter({ group: key }) },
      }, glyph(key), h('span', {}, t(label)), h('small', {}, String(count)));
    });
    const toolbar = h('div', { class: 'lok-filters', role: 'toolbar', 'aria-label': t(ui.filterLabel) }, chips);
    toolbar.addEventListener('keydown', (event) => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
      if (!step) return;
      const all = [...toolbar.querySelectorAll('button')];
      const next = all[(all.indexOf(document.activeElement) + step + all.length) % all.length];
      next?.focus();
      event.preventDefault();
    });
    const season = h('button', {
      type: 'button', class: 'lok-season', 'aria-pressed': String(filter.season),
      on: { click: () => setFilter({ season: !filter.season }) },
    }, glyph('season'), h('span', {}, t(ui.season)), h('small', {}, t(MONTHS[month() - 1])));
    let placeChip = null;
    if (filter.place) {
      const place = library.places.get(filter.place);
      const name = (ctx.lang() === 'hi' ? place?.name?.hi : place?.name?.en) || filter.place;
      placeChip = h('button', { type: 'button', class: 'lok-chip lok-place-chip', on: { click: () => setFilter({ place: null }) } },
        h('span', {}, t(ui.atPlace).replace('{p}', name)), h('span', { 'aria-hidden': 'true' }, '✕'));
    }
    const scrollLeft = bar.querySelector('.lok-filters')?.scrollLeft || 0;
    const active = /** @type {HTMLElement} */ (document.activeElement);
    const focused = bar.contains(active) ? active.dataset.group || active.className : null;
    bar.replaceChildren(h('div', { class: 'lok-bar-inner' }, toolbar, placeChip, season));
    bar.hidden = !loaded;
    toolbar.scrollLeft = scrollLeft;
    if (focused) (bar.querySelector(`[data-group="${focused}"]`) || bar.querySelector(`.${focused.split(' ')[0]}`))?.focus({ preventScroll: true });
  }

  function setFilter(change) {
    Object.assign(filter, change);
    renderBar();
    renderGrid(true);
    const top = bar.offsetTop - parseFloat(getComputedStyle(root).getPropertyValue('--bar') || '76');
    if (scroller.scrollTop > top) scroller.scrollTo({ top, behavior: ctx.reducedMotion() ? 'auto' : 'smooth' });
  }

  /* ---------- cards ---------- */

  function monthTicks(custom) {
    const months = custom.months || [];
    const now = month();
    const label = months.length ? months.map((m) => t(MONTHS[m - 1])).join(', ') : t(ui.allYear);
    return h('span', { class: `lok-months${months.length ? '' : ' all'}`, title: label, 'aria-label': label, role: 'img' },
      Array.from({ length: 12 }, (_, i) => h('i', { class: `${!months.length || months.includes(i + 1) ? 'on' : ''}${i + 1 === now ? ' now' : ''}` })));
  }

  function card(custom) {
    const [primary, secondary] = library.names(custom);
    const fallback = () => art.patternArt(custom.group, custom.id);
    const picture = custom.media ? mediaImage(ctx, custom.media, fallback) : fallback();
    const group = library.groups.find(([key]) => key === custom.group)?.[1];
    const node = h('article', { class: `lok-card lok-g-${custom.group}`, role: 'listitem', 'data-id': custom.id },
      h('div', { class: 'lok-card-media' }, picture,
        h('span', { class: 'lok-pill' }, glyph(custom.group), t(group)),
        inSeason(custom) ? h('span', { class: 'lok-badge' }, t(ui.inSeason)) : null,
      ),
      h('div', { class: 'lok-card-body' },
        h('p', { class: 'lok-region' }, t(custom.region)),
        h('h3', { class: 'lok-name' }, h('button', {
          type: 'button', class: 'lok-open', 'aria-label': `${t(ui.open).replace('{n}', primary)}`,
          on: { click: () => sheet.open(custom, visible(), node) },
        }, primary)),
        secondary ? h('p', { class: 'lok-name-alt' }, secondary) : null,
        h('p', { class: 'lok-excerpt' }, t(custom.belief) || t(custom.practice)),
        h('div', { class: 'lok-card-foot' },
          TAGS[custom.tag] ? h('span', { class: `tag tag-${custom.tag}` }, t(TAGS[custom.tag])) : h('span'),
          monthTicks(custom),
        ),
      ),
    );
    return node;
  }

  /** One custom from each path in turn, so neighbouring cards never look alike. */
  function interleave(list) {
    const queues = library.groups.map(([key]) => list.filter((c) => c.group === key));
    const out = [];
    while (queues.some((q) => q.length)) for (const queue of queues) if (queue.length) out.push(queue.shift());
    return out;
  }

  const visible = () => {
    const list = customs.filter((c) => matches(c));
    return [true, false].flatMap((season) => {
      const part = list.filter((c) => inSeason(c) === season);
      return filter.group === 'all' ? interleave(part) : part;
    });
  };

  function renderGrid(animate) {
    const list = visible();
    const nodes = list.map((custom, i) => {
      let node = cardsById.get(custom.id);
      if (!node) {
        node = card(custom);
        cardsById.set(custom.id, node);
        if (observer && !ctx.reducedMotion()) observer.observe(node);
        else node.classList.add('is-in');
      }
      const feature = i === 0 && list.length >= 5;
      node.classList.toggle('is-feature', feature);
      // The tall feature shows its whole painting; other cards crop it to fill.
      node.querySelector('.lok-card-media > svg.lok-art')?.setAttribute('preserveAspectRatio', `xMidYMid ${feature ? 'meet' : 'slice'}`);
      node.classList.toggle('is-wide', list.length >= 14 && i > 4 && i < list.length - 4 && (i - 5) % 11 === 0);
      return node;
    });
    grid.replaceChildren(...nodes);
    empty.hidden = list.length > 0 || !loaded;
    if (!empty.hidden) {
      empty.replaceChildren(h('p', {}, t(ui.empty)), h('button', { type: 'button', class: 'chip', on: { click: () => setFilter({ group: 'all', season: false, place: null }) } }, t(ui.clear)));
    }
    if (animate && !ctx.reducedMotion()) {
      nodes.slice(0, 16).forEach((node, i) => {
        node.classList.add('is-in');
        node.animate([{ opacity: 0, transform: 'translateY(18px) scale(.985)' }, { opacity: 1, transform: 'none' }],
          { duration: 520, delay: i * 35, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' });
      });
    }
  }

  function renderFoot() {
    foot.replaceChildren(
      h('div', { class: 'lok-foot-rule', 'aria-hidden': 'true' }, s('svg', { viewBox: '0 0 120 16' },
        s('path', { d: 'M0 8h44M76 8h44M60 2l6 6-6 6-6-6zM48 8l4-4M72 8l-4-4M48 8l4 4M72 8l-4 4', fill: 'none', stroke: 'currentColor', 'stroke-width': 1 }))),
      h('p', {}, t(ui.note)),
      h('p', { class: 'lok-tags' }, Object.entries(TAGS).map(([key, label]) => h('span', { class: `tag tag-${key}` }, t(label)))),
    );
    if (!loaded) foot.prepend(h('p', { class: 'lok-missing' }, t(ui.missing)));
  }

  function renderAll() {
    observer?.disconnect();
    cardsById = new Map();
    renderHero();
    renderBar();
    renderGrid(false);
    renderFoot();
  }

  await load();
  renderAll();
  // Rotating a phone or resizing across the breakpoint reframes the hero painting.
  phoneQuery().addEventListener?.('change', () => renderHero());

  ctx.bus.on('visibility', (visibleNow) => root.classList.toggle('lok-paused', !visibleNow));

  function openFromParams(params) {
    if (params.place !== undefined && params.place !== filter.place) setFilter({ place: params.place || null, group: 'all', season: false });
    if (params.custom) {
      const custom = customs.find((c) => c.id === params.custom);
      if (custom) {
        if (!matches(custom)) setFilter({ group: 'all', season: false, place: null });
        const node = cardsById.get(custom.id);
        node?.classList.add('is-in');
        node?.scrollIntoView({ block: 'center', behavior: 'auto' });
        sheet.open(custom, visible(), node);
      }
    }
  }

  return {
    async show(params = {}) {
      root.classList.remove('lok-paused');
      if (!loaded) {
        pending ||= load().then(() => { pending = null; if (loaded) renderAll(); });
        await pending;
      }
      openFromParams(params);
      if (params.custom) history.replaceState(null, '', '#lok');
    },
    hide() {
      sheet.close(false);
      root.classList.add('lok-paused');
    },
    setLang() {
      const top = scroller.scrollTop;
      renderAll();
      cardsById.forEach((node) => { node.classList.add('is-in'); });
      scroller.scrollTop = top;
      sheet.refresh();
    },
  };
}
