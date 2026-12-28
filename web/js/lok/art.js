// The app's own icons for the paths of the gallery, and plain pictures for a theme that brings no art.
import { s, hash, rng } from './dom.js';

const GLYPHS = {
  all: 'M12 3l2.2 6.8H21l-5.6 4 2.2 6.8-5.6-4.2-5.6 4.2 2.2-6.8-5.6-4h6.8z',
  devta: 'M12 2v2M4 11c.4-4.4 3.8-7 8-7s7.6 2.6 8 7zM12 11v10M9 21h6M6 11v2M10 11v2M14 11v2M18 11v2',
  parv: 'M12 3c2 2.4 3 4 3 5.6a3 3 0 0 1-6 0C9 7 10 5.4 12 3zM3 13h18c-1 4.4-4.6 7-9 7s-8-2.6-9-7z',
  jagar: 'M6 4h12M6 20h12M6 4c4 3 4 13 0 16M18 4c-4 3-4 13 0 16M6 4l12 16M18 4L6 20',
  jeevan: 'M3 11l9-7 9 7M5 10v10h14V10M10 20v-5h4v5M2 12l2-1M22 12l-2-1',
  tapas: 'M12 3c3 3 5 6 5 9a5 5 0 0 1-10 0c0-1.6.6-3 1.6-4C9 10 10 11 11 11c-.4-3 0-5.6 1-8zM4 21l16-3M4 18l16 3',
  yatra: 'M2 20l7-12 4 6 2-3 7 9zM15 11V3l5 2-5 2',
  katha: 'M12 6c-2.6-2-6-2-9-1v13c3-1 6.4-1 9 1 2.6-2 6-2 9-1V5c-3-1-6.4-1-9 1zM12 6v13',
  season: 'M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6L5.6 18.4M9.5 4.5L12 7l2.5-2.5M9.5 19.5L12 17l2.5 2.5',
};

export function glyph(name) {
  return s('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true', class: 'lok-glyph' },
    s('path', { d: GLYPHS[name] || GLYPHS.all, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
}

let uid = 0;

/** A soft night sky with a low light, for the top of the gallery. */
function heroArt(portrait = false) {
  const random = rng(7);
  const id = `lok-plain-${++uid}`;
  return s('svg', { viewBox: portrait ? '420 0 760 760' : '0 0 1600 760', preserveAspectRatio: 'xMidYMid slice', 'aria-hidden': 'true', class: 'lok-art' },
    s('defs', {},
      s('linearGradient', { id: `${id}-sky`, x1: 0, y1: 0, x2: 0, y2: 1 },
        [[0, '#141a3c'], [0.6, '#3b2d5c'], [1, '#9a5a5c']].map(([offset, color]) => s('stop', { offset, 'stop-color': color }))),
      s('radialGradient', { id: `${id}-sun` },
        s('stop', { offset: 0, 'stop-color': '#ffd58a', 'stop-opacity': 0.8 }), s('stop', { offset: 1, 'stop-color': '#ffd58a', 'stop-opacity': 0 }))),
    s('rect', { width: 1600, height: 760, fill: `url(#${id}-sky)` }),
    Array.from({ length: 140 }, () => s('circle', { cx: random() * 1600, cy: random() ** 1.5 * 420, r: 0.5 + random() ** 3 * 1.6, fill: '#fff4d6', opacity: 0.3 + random() * 0.6 })),
    s('circle', { cx: 1000, cy: 520, r: 260, fill: `url(#${id}-sun)` }),
    [90, 150, 230].map((r, i) => s('circle', { cx: 1000, cy: 520, r, fill: 'none', stroke: '#f6c15b', 'stroke-opacity': 0.34 - i * 0.09 })),
    s('circle', { cx: 1000, cy: 520, r: 44, fill: '#ffe2a6' }));
}

/** Concentric rings in a colour of its own, so each custom still looks distinct. */
function patternArt(groupKey, id = groupKey, fit = 'slice') {
  const random = rng(hash(id));
  const hue = Math.floor(random() * 360);
  const gradient = `lok-plain-${++uid}`;
  const rings = 3 + Math.floor(random() * 3);
  return s('svg', { viewBox: '0 0 400 300', preserveAspectRatio: `xMidYMid ${fit}`, 'aria-hidden': 'true', class: 'lok-art' },
    s('defs', {}, s('linearGradient', { id: gradient, x1: 0, y1: 0, x2: 1, y2: 1 },
      s('stop', { offset: 0, 'stop-color': `hsl(${hue} 38% 30%)` }), s('stop', { offset: 1, 'stop-color': `hsl(${(hue + 40) % 360} 42% 14%)` }))),
    s('rect', { x: -800, y: -800, width: 2000, height: 1900, fill: `url(#${gradient})` }),
    Array.from({ length: rings }, (_, i) => s('circle', {
      cx: 200, cy: 150, r: 34 + i * 26, fill: 'none', stroke: '#f6ead7', 'stroke-opacity': 0.55 - i * 0.09,
      'stroke-width': 1.4, 'stroke-dasharray': i % 2 ? '2 8' : null,
    })),
    s('circle', { cx: 200, cy: 150, r: 12, fill: '#f6c15b' }));
}

/** Plain corner lines for the frame. */
function cornerOrnament() {
  return s('svg', { viewBox: '0 0 48 48', 'aria-hidden': 'true', class: 'lok-corner' },
    s('path', { d: 'M2 46V14C2 7 7 2 14 2h32', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.4 }));
}

/** A year of plain skies over one far ridge; a theme paints a richer one. */
function barahmasa(order) {
  const width = order.length * 360;
  const hues = order.map((m) => (230 + m * 30) % 360);
  const id = `lok-plain-${++uid}`;
  const random = rng(12);
  let ridge = 'M0 220';
  for (let x = 90; x <= width; x += 90) ridge += `L${x} ${(x / 90) % 2 ? 130 + random() * 50 : 200 + random() * 20}`;
  const node = s('svg', { viewBox: `0 0 ${width} 300`, preserveAspectRatio: 'none', 'aria-hidden': 'true' },
    s('defs', {}, s('linearGradient', { id, x1: 0, y1: 0, x2: 1, y2: 0 },
      hues.map((hue, i) => s('stop', { offset: (i + 0.5) / order.length, 'stop-color': `hsl(${hue} 32% 34%)` })))),
    s('rect', { width, height: 300, fill: `url(#${id})` }),
    s('path', { d: `${ridge}V300H0Z`, fill: '#141a36' }));
  return [{ node, depth: 0 }];
}

export const PLAIN_ART = { heroArt, patternArt, cornerOrnament, barahmasa };
