// A shared-element morph: only the picture flies between two boxes, so two pieces of text are never
// cross-faded over each other (which a whole-page view transition would do).

export const EASE = 'cubic-bezier(.22,.8,.18,1)';

/** The picture's own rectangle, looking past any letterbox that `object-fit: contain` leaves. */
function pictureRect(node) {
  const box = node.getBoundingClientRect();
  const { naturalWidth: nw, naturalHeight: nh } = node;
  if (!nw || !nh || getComputedStyle(node).objectFit !== 'contain') return box;
  const scale = Math.min(box.width / nw, box.height / nh);
  return new DOMRect(box.left + (box.width - nw * scale) / 2, box.top + (box.height - nh * scale) / 2, nw * scale, nh * scale);
}

/** True while some of the element is on screen, so a morph to or from it makes sense. */
export function onScreen(node) {
  if (!node?.isConnected) return false;
  const r = node.getBoundingClientRect();
  return r.width > 1 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
}

/** A clip-path that shows just `inner` of a panel occupying `outer`. */
export function clipTo(inner, outer, radius) {
  const px = (v) => `${Math.max(0, v).toFixed(1)}px`;
  return `inset(${px(inner.top - outer.top)} ${px(outer.right - inner.right)} ${px(outer.bottom - inner.bottom)} ${px(inner.left - outer.left)} round ${radius}px)`;
}

/**
 * Flies a copy of `to` from where `from` sits to where `to` sits, inside `layer` (the open dialog).
 * Returns the animation, or null when there is nothing to fly.
 */
export function fly(layer, from, to, duration = 560) {
  const a = pictureRect(from);
  const b = pictureRect(to);
  if (!a.width || !b.width) return null;
  const look = (node, r) => {
    const css = getComputedStyle(node);
    return {
      left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`,
      borderRadius: css.borderRadius !== '0px' ? css.borderRadius : getComputedStyle(node.parentElement).borderRadius,
      borderWidth: css.borderTopWidth,
    };
  };
  const ghost = copyOf(to);
  ghost.classList.add('lok-ghost');
  ghost.setAttribute('aria-hidden', 'true');
  layer.append(ghost);
  const frames = [look(from, a), look(to, b)];
  to.style.visibility = 'hidden';
  const run = ghost.animate(frames, { duration, easing: EASE, fill: 'forwards' });
  const land = () => { ghost.remove(); to.style.visibility = ''; };
  run.finished.then(land, land);
  return run;
}

/** A fresh copy that sets no style attribute, which a strict content security policy would refuse. */
function copyOf(node) {
  if (node.tagName === 'IMG') {
    const image = new Image();
    image.src = node.currentSrc || node.src;
    image.alt = '';
    image.style.objectPosition = node.style.objectPosition;
    return image;
  }
  const art = node.cloneNode(true);
  art.removeAttribute('class');
  art.setAttribute('preserveAspectRatio', 'xMidYMid slice');
  return art;
}
