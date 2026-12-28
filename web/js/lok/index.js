// Lok: a picture book of customs and beliefs: the painting of the day, the year month by month, and
// then every path as its own chapter.
import { h, s, asList, loadOptional, loadWords, loadArt, phoneQuery } from './dom.js';
import { glyph, PLAIN_ART } from './art.js';
import { createCard } from './cards.js';
import { createHero } from './hero.js';
import { createBarahmasa } from './barahmasa.js';
import { createSheet } from './sheet.js';
import { UI, GROUP_ORDER, MONTHS, TAGS } from './strings.js';

export async function mount(root, ctx) {
  const t = (v) => ctx.t(v);
  const month = () => ctx.now().getMonth() + 1;
  const filter = { group: 'all', month: null, place: null };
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
  };

  const inMonth = (custom, m) => Array.isArray(custom.months) && custom.months.includes(m);
  const inSeason = (custom) => inMonth(custom, month());

  /** The paths present in the customs, in their settled order, each with the theme's name for it. */
  function groupsOf(list) {
    return [...new Set([...GROUP_ORDER, ...list.map((c) => c.group)])]
      .filter((key) => list.some((c) => c.group === key))
      .map((key) => [key, ui[`group.${key}`] || `${key[0].toUpperCase()}${key.slice(1)}`]);
  }

  /**
   * A painting or photograph heads at most one card. Those that media.json gives to a custom go
   * there first; the rest go to customs of the same place, this month's first.
   */
  function assignMedia() {
    const used = new Set();
    const pool = [...arts.map((media) => ({ media, kind: 'painting' })), ...photos.map((media) => ({ media, kind: 'photo' }))];
    const give = (custom, test) => {
      const found = pool.find(({ media }) => !used.has(media) && test(media));
      if (!found) return;
      used.add(found.media);
      custom.media = found.media;
      custom.kind = found.kind;
    };
    for (const custom of customs) {
      custom.media = null;
      custom.kind = 'motif';
      give(custom, (media) => media.custom === custom.id);
    }
    for (const custom of [...customs].sort((a, b) => inSeason(b) - inSeason(a))) {
      if (!custom.media && custom.place) give(custom, (media) => !media.custom && media.place === custom.place);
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
  const bar = h('div', { class: 'lok-bar' });
  const chapters = h('div', { class: 'lok-chapters' });
  const foot = h('footer', { class: 'lok-foot' });
  const sheet = createSheet(ctx, library, (custom) => cardsById.get(custom.id));
  const hero = createHero({ ctx, library, onOpen: (custom, from) => sheet.open(custom, visible(), from), onYear: () => toSection(year.element) });
  const year = createBarahmasa({
    ctx,
    library,
    onOpen: (custom, list, from) => sheet.open(custom, list, from),
    onMonth: (m) => setFilter({ month: m, group: 'all', place: null }),
    onAll: () => setFilter({ month: null, group: 'all', place: null }),
  });
  const topfade = h('div', { class: 'lok-topfade', 'aria-hidden': 'true' });
  scroller.append(hero.element, year.element, bar, chapters, foot);
  root.classList.add('lok');
  root.replaceChildren(scroller, topfade, sheet.element);

  /** Where a section must scroll to sit just under the top bar (and the filters, if it follows them). */
  function toSection(section, below = 0) {
    const stickyTop = parseFloat(getComputedStyle(bar).top) || 0;
    scroller.scrollTo({ top: section.offsetTop - below - stickyTop, behavior: ctx.reducedMotion() ? 'auto' : 'smooth' });
  }

  let scrollFrame = 0;
  scroller.addEventListener('scroll', () => {
    scrollFrame ||= requestAnimationFrame(() => {
      scrollFrame = 0;
      const top = scroller.scrollTop;
      const stickyTop = parseFloat(getComputedStyle(bar).top) || 0;
      bar.classList.toggle('is-stuck', top >= chapters.offsetTop - bar.offsetHeight - stickyTop - 2);
      root.classList.toggle('is-scrolled', top > 24);
      hero.drift(top);
    });
  }, { passive: true });

  const observer = 'IntersectionObserver' in window
    ? new IntersectionObserver((entries) => {
      entries.filter((e) => e.isIntersecting).forEach((entry, i) => {
        /** @type {HTMLElement} */ (entry.target).style.setProperty('--delay', `${Math.min(i, 8) * 60}ms`);
        entry.target.classList.add('is-in');
        observer.unobserve(entry.target);
      });
    }, { root: scroller, rootMargin: '0px 0px -40px 0px' })
    : null;

  const reveal = (node) => {
    if (observer && !ctx.reducedMotion()) observer.observe(node);
    else node.classList.add('is-in');
  };

  /* ---------- filters ---------- */

  function matches(custom, group = filter.group) {
    return (group === 'all' || custom.group === group)
      && (!filter.month || inMonth(custom, filter.month))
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
      }, h('span', {}, t(label)), h('small', {}, String(count)));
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
    const picked = filter.month && filter.month !== month();
    const season = h('button', {
      type: 'button', class: 'lok-season', 'aria-pressed': String(Boolean(filter.month)),
      on: { click: () => setFilter({ month: filter.month ? null : month() }) },
    }, glyph('season'),
    h('span', {}, t(picked ? MONTHS[filter.month - 1] : ui.season)),
    picked ? h('small', { 'aria-hidden': 'true' }, '✕') : h('small', {}, t(MONTHS[month() - 1])));
    let placeChip = null;
    if (filter.place) {
      const place = library.places.get(filter.place);
      const name = (ctx.lang() === 'hi' ? place?.name?.hi : place?.name?.en) || filter.place;
      placeChip = h('button', { type: 'button', class: 'lok-chip lok-place-chip', on: { click: () => setFilter({ place: null }) } },
        h('span', {}, t(ui.atPlace).replace('{p}', name)), h('span', { 'aria-hidden': 'true' }, '✕'));
    }
    const scrollLeft = bar.querySelector('.lok-bar-inner')?.scrollLeft || 0;
    const active = /** @type {HTMLElement} */ (document.activeElement);
    const focused = bar.contains(active) ? active.dataset.group || active.className : null;
    bar.replaceChildren(h('div', { class: 'lok-bar-inner' }, toolbar, placeChip, season));
    bar.hidden = !loaded;
    bar.firstElementChild.scrollLeft = scrollLeft;
    if (focused) (bar.querySelector(`[data-group="${focused}"]`) || bar.querySelector(`.${focused.split(' ')[0]}`))?.focus({ preventScroll: true });
  }

  function setFilter(change) {
    Object.assign(filter, change);
    renderBar();
    renderChapters(true);
    toSection(chapters, bar.offsetHeight);
  }

  /* ---------- chapters ---------- */

  const seasonFirst = (list) => [...list.filter(inSeason), ...list.filter((c) => !inSeason(c))];

  /** The customs on show, in the order the chapters show them. */
  const visible = () => {
    const list = customs.filter((c) => matches(c));
    return library.groups.flatMap(([key]) => seasonFirst(list.filter((c) => c.group === key)));
  };

  function card(custom) {
    let node = cardsById.get(custom.id);
    if (!node) {
      node = createCard(ctx, library, custom, { inSeason: inSeason(custom), onOpen: (c, from) => sheet.open(c, visible(), from) });
      cardsById.set(custom.id, node);
      reveal(node);
    }
    return node;
  }

  function chapter(key, label, items) {
    if (!items.length) return null;
    const title = t(label);
    const deva = ctx.lang() !== 'hi' && label.hi && label.hi !== title ? label.hi : null;
    const head = h('header', { class: 'lok-chapter-head' },
      h('span', { class: 'lok-chapter-mark', 'aria-hidden': 'true' }, glyph(key)),
      h('div', {},
        h('h2', { id: `lok-ch-${key}` }, title, deva ? h('span', { lang: 'hi' }, deva) : null),
        ui[`chapter.${key}`] ? h('p', {}, t(ui[`chapter.${key}`])) : null,
      ),
      h('span', { class: 'lok-chapter-count', 'aria-hidden': 'true' }, String(items.length)),
    );
    reveal(head);
    return h('section', { class: `lok-chapter lok-g-${key}`, 'aria-labelledby': `lok-ch-${key}` },
      head, h('div', { class: 'lok-grid', role: 'list' }, items.map(card)));
  }

  function renderChapters(animate) {
    const list = visible();
    const sections = library.groups.map(([key, label]) => chapter(key, label, list.filter((c) => c.group === key))).filter(Boolean);
    if (loaded && !list.length) {
      sections.push(h('div', { class: 'lok-empty' }, h('p', {}, t(ui.empty)),
        h('button', { type: 'button', class: 'chip', on: { click: () => setFilter({ group: 'all', month: null, place: null }) } }, t(ui.clear))));
    }
    chapters.querySelectorAll('.lok-chapter-head:not(.is-in)').forEach((node) => { observer?.unobserve(node); });
    chapters.replaceChildren(...sections);
    layout();
    if (animate && !ctx.reducedMotion()) {
      [...chapters.querySelectorAll('.lok-card')].slice(0, 12).forEach((node, i) => {
        node.classList.add('is-in');
        node.animate([{ opacity: 0, transform: 'translateY(18px)' }, { opacity: 1, transform: 'none' }],
          { duration: 560, delay: 80 + i * 40, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' });
      });
    }
  }

  /** Each chapter leads with a wider card, sized so that its rows close without a gap. */
  function layout() {
    for (const grid of chapters.querySelectorAll('.lok-grid')) {
      if (!grid.offsetWidth) continue;
      const columns = getComputedStyle(grid).gridTemplateColumns.split(' ').length;
      const count = grid.children.length;
      const span = columns > 1 ? [2, 1, 3, 4].find((k) => k <= columns && (count + k - 1) % columns === 0) || 2 : 1;
      [...grid.children].forEach((node, i) => {
        node.classList.toggle('is-lead', i === 0 && span > 1);
        node.classList.toggle('is-banner', i === 0 && span > 2);
        node.style.setProperty('--span', String(i === 0 ? span : 1));
        node.querySelector('.lok-card-media > svg')?.setAttribute('preserveAspectRatio', 'xMidYMid slice');
      });
      // A lead motif far from 4:3 is shown whole, its painted sky and ground running on around it.
      const motif = grid.querySelector('.is-lead .lok-card-media > svg');
      if (motif) {
        const { width, height } = motif.parentElement.getBoundingClientRect();
        if (width < height * 1.2 || width > height * 1.5) motif.setAttribute('preserveAspectRatio', 'xMidYMid meet');
      }
    }
  }

  let width = 0;
  if ('ResizeObserver' in window) {
    new ResizeObserver(([entry]) => {
      const next = Math.round(entry.contentRect.width);
      if (next === width) return;
      width = next;
      layout();
      year.refit();
    }).observe(chapters);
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
    hero.render(customs, arts, inSeason);
    year.element.hidden = !loaded;
    if (loaded) year.render(customs, month());
    renderBar();
    renderChapters(false);
    renderFoot();
  }

  await load();
  renderAll();
  // Rotating a phone or resizing across the breakpoint reframes the hero and the scroll.
  phoneQuery().addEventListener?.('change', () => {
    hero.render(customs, arts, inSeason);
    if (loaded) year.render(customs, month());
  });

  ctx.bus.on('visibility', (visibleNow) => {
    root.classList.toggle('lok-paused', !visibleNow);
    if (!visibleNow) year.stop();
  });

  function openFromParams(params) {
    if (params.place !== undefined && params.place !== filter.place) setFilter({ place: params.place || null, group: 'all', month: null });
    if (params.custom) {
      const custom = customs.find((c) => c.id === params.custom);
      if (custom) {
        if (!matches(custom)) setFilter({ group: 'all', month: null, place: null });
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
      year.stop();
      root.classList.add('lok-paused');
    },
    setLang() {
      const top = scroller.scrollTop;
      const left = year.offset;
      renderAll();
      cardsById.forEach((node) => { node.classList.add('is-in'); });
      scroller.scrollTop = top;
      year.offset = left;
      sheet.refresh();
    },
  };
}
