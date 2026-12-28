// The Himalaya theme's art for the Today view: a painted sky over snow ranges and deodars (for when the
// terrain cannot be drawn), the mountain on the place button, the customs' paintings, and for the winter
// seats a stone temple, a slate-roofed village seat and the deodar valley between them.
import { s } from './lok-brush.js';
import { paintSky } from './aaj-sky.js';
import { patternArt } from './lok-motifs.js';

/** A small stone temple (high shrine) or slate-roofed seat (village), standing on y = 36. */
function seatMark(kind) {
  const parts = kind === 'shrine' ? [
    s('path', { d: 'M20 4V1l7 2-7 2', class: 'flag' }),
    s('circle', { cx: 20, cy: 5.6, r: 1.4, class: 'stone' }),
    s('ellipse', { cx: 20, cy: 8.2, rx: 3.6, ry: 1.7, class: 'stone' }),
    s('path', { d: 'M15.4 34V23c0-6 2.4-10.4 4.6-13.2 2.2 2.8 4.6 7.2 4.6 13.2v11z', class: 'stone' }),
    s('path', { d: 'M15.4 26.5L9 30.6V34h6.4z', class: 'stone' }),
    s('path', { d: 'M24.6 26.5L31 30.6V34h-6.4z', class: 'stone' }),
    s('path', { d: 'M18 34v-4.6a2 2 0 0 1 4 0V34z', class: 'door' }),
    s('path', { d: 'M7 34h26v2.4H7z', class: 'stone' }),
  ] : [
    s('path', { d: 'M20 14V9.5M18 11.5h4', class: 'finial' }),
    s('path', { d: 'M5 24L20 13l15 11-2.6 1.4L20 16.6 7.6 25.4z', class: 'stone' }),
    s('path', { d: 'M10 23.6L20 16.6l10 7V34H10z', class: 'wall' }),
    s('path', { d: 'M10 27h20M10 30.5h6M24 30.5h6', class: 'beam' }),
    s('path', { d: 'M17 34v-5.6a3 3 0 0 1 6 0V34z', class: 'door' }),
    s('path', { d: 'M7 34h26v2.4H7z', class: 'stone' }),
  ];
  return s('svg', { viewBox: '0 0 40 40', class: `aaj-mark ${kind}`, 'aria-hidden': 'true' }, parts);
}

/** Deodars along the foot of a 1000 x 400 drawing. */
function valley(random) {
  let d = 'M0 400';
  for (let x = 0; x < 1000; x += 7 + random() * 9) {
    const h = 9 + random() ** 2 * 24;
    const base = 396 - Math.sin(x / 90) * 5 - random() * 3;
    const w = h * 0.22;
    d += `L${(x - w).toFixed(1)} ${base.toFixed(1)}L${(x - w * 0.35).toFixed(1)} ${(base - h * 0.45).toFixed(1)}L${(x - w * 0.7).toFixed(1)} ${(base - h * 0.45).toFixed(1)}`
      + `L${x.toFixed(1)} ${(base - h).toFixed(1)}L${(x + w * 0.7).toFixed(1)} ${(base - h * 0.45).toFixed(1)}L${(x + w * 0.35).toFixed(1)} ${(base - h * 0.45).toFixed(1)}L${(x + w).toFixed(1)} ${base.toFixed(1)}`;
  }
  return `${d}L1000 400Z`;
}

export default {
  paintSky,
  patternArt,
  seatMark,
  valley,
  placeIcon: 'M2 20l7-12 4 6 2-3 7 9z',
};
