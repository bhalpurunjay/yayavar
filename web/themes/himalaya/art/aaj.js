// The Himalaya theme's art for the Today view: a sky over snow ranges and deodars, the deity's way
// down from a high shrine to a village seat, the mountain on the place button and the customs' paintings.
import { s } from './lok-brush.js';
import { paintSky } from './aaj-sky.js';
import { patternArt } from './lok-motifs.js';

/** A small picture of the deity's way down from the shrine to the village seat. */
function descent(highAlt, lowAlt) {
  const ratio = highAlt && lowAlt ? Math.min(0.9, lowAlt / highAlt) : 0.45;
  const endY = 30 + (1 - ratio) * 58;
  return s('svg', { viewBox: '0 0 300 110', class: 'aaj-descent', 'aria-hidden': 'true' },
    s('path', { d: 'M0 98L40 56L52 66L74 30L100 66L112 58L150 98Z', fill: '#3b4876' }),
    s('path', { d: 'M74 30l-9 13 6-2 4 6 4-6 6 3z', fill: '#f3f2fb' }),
    s('path', { d: `M76 30C130 34 120 ${endY} 178 ${endY + 6}S216 ${endY + 2} 234 ${endY + 4}`, class: 'aaj-way' }),
    s('circle', { cx: 76, cy: 30, r: 4, class: 'aaj-way-start' }),
    s('g', { transform: `translate(234 ${endY - 16})` },
      s('path', {
        d: 'M0 14L16 2l16 12M4 12v16h24V12M13 28v-8h6v8M34 18l10-7 10 7M37 17v11h14V17',
        fill: 'none', stroke: '#f6e7c4', 'stroke-width': 1.5, 'stroke-linejoin': 'round',
      })),
    s('path', { d: 'M0 98h300', class: 'aaj-ground' }),
  );
}

export default {
  paintSky,
  descent,
  patternArt,
  placeIcon: 'M2 20l7-12 4 6 2-3 7 9z',
};
