// The hero painting (a Pahari-miniature landscape used until a real painting is available),
// margin ornaments and the small glyphs of the seven paths.
import { s, rng } from './dom.js';
import {
  range, f, circle, path, group, gradient, radial, nextId, cloud, deodar, jagged, polyline, snowRange,
} from './brush.js';

export { patternArt } from './motifs.js';

export function heroArt(portrait = false) {
  const random = rng(108);
  const sky = nextId('sky');
  const sun = nextId('sun');
  const snow = nextId('snow');
  const hill = nextId('hill');
  // Tall screens frame the temple and the low sun, placed above and right of the title.
  const viewBox = portrait ? '720 190 660 760' : '0 0 1600 760';
  const svg = s('svg', { viewBox, preserveAspectRatio: 'xMidYMid slice', 'aria-hidden': 'true', class: 'lok-art lok-hero-painting' });
  svg.append(s('defs', {},
    gradient(sky, [[0, '#141a3c'], [0.42, '#3b2d5c'], [0.66, '#9a4a5c'], [0.86, '#e6935a'], [1, '#f4c27a']], { y2: 760 }),
    radial(sun, '#ffd58a', 0.8),
    gradient(snow, [[0, '#fff6ea'], [1, '#9aa6c9']], { y1: 200, y2: 520 }),
    gradient(hill, [[0, '#35664f'], [1, '#183728']], { y1: 500, y2: 700 }),
  ));
  svg.append(s('rect', { x: 0, y: 0, width: 1600, height: 760, fill: `url(#${sky})` }));
  svg.append(group({}, range(200, () => circle(random() * 1600, random() ** 1.6 * 280, 0.4 + random() ** 3 * 1.6, { fill: '#fff4d6', opacity: f(0.25 + random() * 0.65) }))));
  svg.append(circle(1170, 318, 170, { fill: `url(#${sun})` }), circle(1170, 318, 58, { fill: '#ffe2a6' }));
  svg.append(cloud(120, 110, 2.1, '#f9d9bf', 0.85), cloud(560, 70, 1.4, '#f4c2c0', 0.7), cloud(1270, 130, 2.3, '#f9d9bf', 0.75), cloud(900, 200, 1.2, '#fbe2c8', 0.6));
  for (const [x, y] of [[760, 170], [792, 188], [730, 196], [818, 160]]) svg.append(path(`M${x} ${y}q9-9 18 0q9-9 18 0`, { fill: 'none', stroke: '#f9e8d0', 'stroke-width': 2.2 }));

  // Far and near snow ranges, warmed by the low sun.
  svg.append(snowRange(random, [[0, 452], [120, 384], [214, 420], [330, 330], [420, 412], [520, 372], [610, 424], [700, 352], [840, 430], [960, 360], [1080, 440], [1190, 392], [1320, 430], [1430, 350], [1520, 408], [1600, 380]],
    { base: 760, fill: '#b9a6c4', shade: '#7b6c9b', sunX: 1170 }));
  svg.append(snowRange(random, [[0, 500], [150, 372], [240, 432], [372, 262], [478, 408], [566, 340], [650, 420], [800, 206], [912, 366], [1004, 308], [1096, 450], [1268, 268], [1372, 396], [1462, 342], [1600, 440]],
    { base: 760, fill: `url(#${snow})`, shade: '#7478a8', sunX: 1170 }));
  svg.append(path(`${polyline(jagged(random, [[0, 520], [180, 462], [370, 520], [690, 478], [880, 556], [1010, 510], [1250, 464], [1460, 540], [1600, 480]], 4, 0.14).points)}V760H0Z`, { fill: '#4c4a74' }));

  // Middle hills with a Nagara-style temple (seen from outside) and its saffron dhwaja.
  svg.append(path('M0 560C120 500 250 520 350 565C470 620 590 540 720 556C860 574 920 640 1050 600C1190 556 1300 530 1420 566C1500 590 1570 560 1600 548V760H0Z', { fill: `url(#${hill})` }));
  svg.append(group({ transform: 'translate(1180 556)' },
    path('M-52 0h104v-10h-104zM-40-10h80v-30h-80z', { fill: '#2a1b22' }),
    path('M-30-40C-30-96-14-138 0-150C14-138 30-96 30-40Z', { fill: '#2a1b22' }),
    path('M-24-58h48M-21-78h42M-17-98h34M-12-116h24', { stroke: '#c98a5a', 'stroke-width': 2, fill: 'none', opacity: 0.8 }),
    s('ellipse', { cx: 0, cy: -154, rx: 16, ry: 6, fill: '#2a1b22' }),
    path('M0-160c-7-6-4-14 0-18c4 4 7 12 0 18zM0-178v-34', { fill: '#e9b257', stroke: '#e9b257', 'stroke-width': 2 }),
    path('M2-212l48 11-48 13z', { fill: '#f28a1f' }),
    path('M-9 0v-20a9 9 0 0 1 18 0v20z', { fill: '#f6b35c' }),
  ));
  for (let i = 0; i < 60; i++) {
    const x = random() * 1600;
    if (x > 1090 && x < 1270) continue;
    const base = 580 + Math.sin(x / 170) * 26 + random() * 40;
    if (random() < 0.62) {
      svg.append(deodar(x, base, 34 + random() * 46, random() < 0.5 ? '#12291f' : '#1c3b2c'));
    } else {
      const r = 12 + random() * 12;
      svg.append(path(`M${f(x - 2)} ${f(base)}v${f(-r)}h4v${f(r)}z`, { fill: '#3b261f' }),
        circle(x, base - r - 8, r, { fill: '#2b5440' }), circle(x - r * 0.7, base - r, r * 0.66, { fill: '#2f5d46' }),
        circle(x + r * 0.7, base - r - 2, r * 0.6, { fill: '#376b50' }));
      if (random() < 0.45) {
        for (let k = 0; k < 5; k++) svg.append(circle(x - r + random() * r * 2, base - r - 18 + random() * 18, 2, { fill: '#c9454c', opacity: 0.85 }));
      }
    }
  }
  // River and near bank.
  svg.append(path('M0 690C160 652 300 700 470 686C650 670 700 630 880 646C1070 664 1190 720 1380 694C1480 680 1540 690 1600 676V760H0Z', { fill: '#2b5a70' }));
  for (let i = 0; i < 46; i++) {
    const x = random() * 1560;
    const y = 684 + random() * 60;
    svg.append(path(`M${f(x)} ${f(y)}q10-7 20 0t20 0`, { fill: 'none', stroke: '#bfe1e6', 'stroke-width': 1.4, opacity: f(0.25 + random() * 0.4) }));
  }
  svg.append(path('M0 728C200 700 330 760 560 742C780 726 900 760 1100 752C1330 744 1450 712 1600 724V760H0Z', { fill: '#101a2a' }));
  return svg;
}

/** Corner flourish of a painting's margin; rotated into each corner by CSS. */
export function cornerOrnament() {
  return s('svg', { viewBox: '0 0 48 48', 'aria-hidden': 'true', class: 'lok-corner' },
    path('M2 46V14C2 7 7 2 14 2h32', { fill: 'none', stroke: 'currentColor', 'stroke-width': 1.4 }),
    path('M8 46V18c0-6 4-10 10-10h28', { fill: 'none', stroke: 'currentColor', 'stroke-width': 0.8, opacity: 0.6 }),
    path('M10 10c9 0 13 4 13 13c-9 0-13-4-13-13zM10 10c0 9 4 13 4 13M10 10c9 0 13 4 13 4', { fill: 'none', stroke: 'currentColor', 'stroke-width': 1 }),
    circle(10, 10, 2.4, { fill: 'currentColor' }), circle(27, 5, 1.3, { fill: 'currentColor' }), circle(5, 27, 1.3, { fill: 'currentColor' }),
  );
}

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
    path(GLYPHS[name] || GLYPHS.all, { fill: 'none', stroke: 'currentColor', 'stroke-width': 1.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
}
