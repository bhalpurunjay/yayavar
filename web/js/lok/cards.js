// The picture of a custom (its painting, photograph or generated motif) and the gallery card around it.
import { h, mediaImage } from './dom.js';
import { TAGS } from './strings.js';

/**
 * The custom's picture, marked `.lok-morph` so it can fly into the sheet. `custom.kind` is
 * 'painting', 'photo' or 'motif'; a missing image quietly gives way to the motif.
 */
export function picture(ctx, library, custom, { fit = 'slice', eager = false } = {}) {
  const motif = () => {
    const node = library.art.patternArt(custom.group, custom.id, fit);
    node.classList.add('lok-morph');
    return node;
  };
  if (!custom.media) return motif();
  return mediaImage(ctx, custom.media, motif, { class: 'lok-morph', loading: eager ? 'eager' : 'lazy', draggable: 'false' });
}

/** A painting hangs uncropped on its own wall; a photograph or motif fills the frame. */
export function frame(ctx, library, custom, options) {
  const image = picture(ctx, library, custom, options);
  return custom.kind === 'painting' ? h('span', { class: 'lok-slot' }, image) : image;
}

export function createCard(ctx, library, custom, { inSeason, onOpen }) {
  const t = (v) => ctx.t(v);
  const [primary, secondary] = library.names(custom);
  const node = h('article', { class: `lok-card lok-kind-${custom.kind}`, role: 'listitem', 'data-id': custom.id },
    h('div', { class: 'lok-card-media' },
      frame(ctx, library, custom),
      inSeason ? h('span', { class: 'lok-badge' }, t(library.ui.inSeason)) : null,
    ),
    h('div', { class: 'lok-card-body' },
      h('h3', { class: 'lok-name' }, h('button', {
        type: 'button', class: 'lok-open', 'aria-describedby': `lok-r-${custom.id}`,
        on: { click: () => onOpen(custom, node) },
      }, primary)),
      secondary ? h('p', { class: 'lok-name-alt', lang: ctx.lang() === 'hi' ? null : 'hi' }, secondary) : null,
      h('p', { class: 'lok-excerpt' }, t(custom.belief) || t(custom.practice)),
      h('p', { class: 'lok-meta' },
        TAGS[custom.tag] ? h('span', { class: `tag tag-${custom.tag}` }, t(TAGS[custom.tag])) : null,
        h('span', { class: 'lok-region', id: `lok-r-${custom.id}` }, t(custom.region)),
      ),
    ),
  );
  return node;
}
