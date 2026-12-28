// The painting of the day, hung uncropped beside the words of the view.
import { h, mediaImage, creditText, phoneQuery } from './dom.js';
import { frame } from './cards.js';
import { MONTHS } from './strings.js';

export function createHero({ ctx, library, onOpen, onYear }) {
  const t = (v) => ctx.t(v);
  const element = h('header', { class: 'lok-hero' });
  let plate = null;

  function thisMonth(list) {
    if (!list.length) return null;
    return h('div', { class: 'lok-today' },
      h('p', { class: 'lok-today-label' }, `${t(library.ui.season)} · ${t(MONTHS[ctx.now().getMonth()])}`),
      h('ul', {}, list.slice(0, 3).map((custom) => {
        const button = h('button', { type: 'button', class: 'lok-today-item', on: { click: () => onOpen(custom, button) } },
          h('span', { class: `lok-today-thumb lok-kind-${custom.kind}`, 'aria-hidden': 'true' }, frame(ctx, library, custom)),
          h('span', { class: 'lok-today-text' },
            h('b', {}, library.names(custom)[0]),
            h('small', {}, t(custom.region))),
          h('span', { class: 'lok-today-go', 'aria-hidden': 'true' }, '→'));
        return h('li', {}, button);
      })),
    );
  }

  function render(customs, arts, inSeason) {
    const { ui } = library;
    const painting = arts.length ? arts[Math.floor(ctx.now().getTime() / 864e5) % arts.length] : null;
    const story = painting && customs.find((c) => c.media === painting);
    const plain = () => library.art.heroArt(phoneQuery().matches);
    const image = painting
      ? mediaImage(ctx, painting, plain, { loading: 'eager', class: 'lok-morph', draggable: 'false' })
      : plain();
    const subject = painting && t(painting.subject);
    plate = h('figure', { class: `lok-hero-plate${painting ? '' : ' is-plain'}` },
      h('div', { class: 'lok-mat' }, image,
        Array.from({ length: 4 }, () => library.art.cornerOrnament())),
      painting ? h('figcaption', {},
        subject ? h('b', {}, subject) : null,
        painting.sourceUrl ? h('a', { href: painting.sourceUrl }, creditText(painting)) : h('span', {}, creditText(painting)),
        story ? h('button', { type: 'button', class: 'lok-story', on: { click: () => onOpen(story, plate) } },
          t(ui.readStory).replace('{n}', library.names(story)[0]), h('span', { 'aria-hidden': 'true' }, ' →')) : null,
      ) : null,
    );
    const season = customs.filter(inSeason);
    element.replaceChildren(...[
      painting ? h('div', { class: 'lok-hero-wash', 'aria-hidden': 'true' },
        mediaImage(ctx, painting, () => h('span'), { loading: 'eager' })) : null,
      h('div', { class: 'lok-hero-inner' },
        h('div', { class: 'lok-hero-copy' },
          h('p', { class: 'lok-eyebrow' }, t(ui.eyebrow)),
          h('h1', { class: 'lok-title' }, t(ui.title)),
          ctx.lang() === 'hi' ? null : h('p', { class: 'lok-title-deva', lang: 'hi' }, t(ui.titleDeva)),
          h('p', { class: 'lok-lede' }, t(ui.lede)),
          thisMonth(season),
          customs.length ? h('p', { class: 'lok-hero-meta' },
            t(ui.counts).replace('{n}', customs.length).replace('{s}', season.length)) : null,
        ),
        plate,
      ),
      customs.length ? h('button', { type: 'button', class: 'lok-cue', on: { click: onYear } },
        h('span', {}, t(ui.toBarahmasa)), h('i', { 'aria-hidden': 'true' })) : null,
    ].filter(Boolean));
  }

  /** The painting lags a little behind the page, and dims, as it scrolls away. */
  function drift(top) {
    const height = element.offsetHeight;
    if (!plate || ctx.reducedMotion() || top > height + 200) return;
    plate.style.transform = top > 0 ? `translate3d(0, ${(top * 0.14).toFixed(1)}px, 0)` : '';
    plate.style.opacity = top > 0 ? Math.max(0, 1 - top / (height * 0.8)).toFixed(3) : '';
  }

  return { element, render, drift };
}
