// The Himalaya theme's motifs for the darshan view. The view draws and plays whatever is listed here
// and falls back to plain versions (or leaves things out) when this module is absent.
import painting from './darshan-painting.js';
import dhuni from './darshan-dhuni.js';
import lintel from './darshan-lintel.js';

const OM_FONT = '190px "Tiro Devanagari Sanskrit", "Kohinoor Devanagari", "Nirmala UI", serif';

// the pointer over the water or ghat: a little diya
const DIYA_CURSOR = '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">'
  + '<path d="M18 4c2.7 3.4 3.9 6 3.9 8.3a3.7 3.7 0 0 1-7.4 0c0-2.4 1.3-4.9 3.5-8.3z" fill="#ffb646" stroke="#5a2a0a" stroke-width=".8"/>'
  + '<path d="M17.9 9.2c1 1.4 1.5 2.5 1.5 3.4a1.5 1.5 0 0 1-3 0c0-.9.5-2 1.5-3.4z" fill="#fff1c4"/>'
  + '<path d="M4 18.6h21.4l4.4-2.6c-.8 6-6.3 10.6-14 10.6-6.8 0-11.2-3.4-11.8-8z" fill="#a4501f" stroke="#ffd29a" stroke-width="1.2" stroke-linejoin="round"/>'
  + '</svg>';

export default {
  painting,
  hearth: dhuni,
  lintel,
  cursor: DIYA_CURSOR,
  // engraved on the temple bell: drawn white on black into a size x size canvas
  emblem: {
    ready: () => document.fonts?.load(OM_FONT, 'ॐ'),
    draw(context, size) {
      context.font = OM_FONT;
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText('ॐ', size / 2, size * 0.547);
    },
  },
  // moli: red mannat threads with turmeric-yellow twists
  threads: { main: [0.8, 0.09, 0.1], accent: [0.96, 0.68, 0.18] },
  // marigold petals around each floating lamp
  petals: [[0.98, 0.72, 0.08], [0.95, 0.42, 0.03]],
  // tanpura strings in the order they are plucked: Pa, Sa, Sa, low Sa (Hz)
  drone: [103.83, 138.59, 138.59, 69.3],
  // how much of the theme's snowfall comes in each month, January first
  snowByMonth: [1.0, 0.9, 0.6, 0.45, 0.25, 0.18, 0.12, 0.12, 0.18, 0.4, 0.6, 0.95],
};
