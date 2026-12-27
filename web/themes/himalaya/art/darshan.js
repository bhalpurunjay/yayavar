// The Himalaya theme's motifs for the darshan view. The view draws and plays whatever is listed here
// and falls back to plain versions (or leaves things out) when this module is absent.
import painting from './darshan-painting.js';

const OM_FONT = '190px "Tiro Devanagari Sanskrit", "Kohinoor Devanagari", "Nirmala UI", serif';

export default {
  painting,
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
  // saffron dhwaja with a few deeper sindoor ones
  pennants: {
    colours: [[0.96, 0.52, 0.08], [0.93, 0.42, 0.05], [0.98, 0.62, 0.13], [0.8, 0.2, 0.14]],
    order: [0, 2, 1, 0, 3, 2, 0, 1, 2, 3, 0],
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
