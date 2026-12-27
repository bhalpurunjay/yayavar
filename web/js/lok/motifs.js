// One small painting per custom (400 x 300, slice on cards, meet on the sheet): aipan thresholds,
// devta parasols, pasture flocks, village roofs and the like. Never a deity's face or a sanctum.
import { s, hash, rng } from './dom.js';
import {
  range, f, circle, ellipse, path, group, stroke, backdrop, halo, stars, crescent, cloud, deodar, snowRange, ground,
} from './brush.js';

const GOLD = '#f1c56a';
const CREAM = '#f6ead7';
const SAFFRON = '#f28a1f';
const RED = '#c8323a';
const rect = (x, y, width, height, attrs) => s('rect', { x, y, width, height, ...attrs });
const many = (n, fn) => group({}, range(n, fn));

/* ---------- small shared pieces ---------- */

function flower(x, y, r, petal, heart, turn = 0) {
  return group({ transform: `translate(${f(x)} ${f(y)}) rotate(${turn})` },
    range(5, (i) => {
      const a = (i * 2 * Math.PI) / 5;
      return circle(Math.cos(a) * r * 0.62, Math.sin(a) * r * 0.62, r * 0.48, { fill: petal });
    }),
    circle(0, 0, r * 0.32, { fill: heart }));
}

function diya(x, y, k = 1) {
  return group({ transform: `translate(${f(x)} ${f(y)}) scale(${f(k)})` },
    circle(0.5, -10, 17, { fill: '#ffb13b', opacity: 0.16 }),
    path('M-16 0C-14 8-7 11 0 11S14 8 16 0C10 3-10 3-16 0Z', { fill: '#a9532b' }),
    ellipse(0, 0, 16, 2.6, { fill: '#e39b5a' }),
    path('M0-2C-5-7-3-14 1-20C2-13 6-10 4-6C3-3 1-2 0-2Z', { fill: '#ffd36b' }));
}

function parasol(x, y, k, canopy = '#8d2432', trim = GOLD) {
  return group({ transform: `translate(${f(x)} ${f(y)}) scale(${f(k)})` },
    path('M0 0V64', stroke(trim, 3)),
    path('M-34 6C-30-18-14-28 0-28S30-18 34 6Z', { fill: canopy, stroke: trim, 'stroke-width': 2 }),
    path('M-34 6q8-7 17 0q8-7 17 0q8-7 17 0q8-7 17 0', stroke(trim, 1.6)),
    range(7, (i) => path(`M${-30 + i * 10} 8v${6 + (i % 2) * 5}`, stroke(trim, 1.2))),
    circle(0, -34, 3.4, { fill: trim }));
}

function pennants(g, x1, y1, x2, y2, sag, n = 14) {
  const colors = [SAFFRON, RED, GOLD, SAFFRON, RED];
  g.append(path(`M${x1} ${y1}Q${(x1 + x2) / 2} ${Math.max(y1, y2) + sag} ${x2} ${y2}`, stroke(CREAM, 1, { opacity: 0.6 })));
  for (let i = 1; i < n; i++) {
    const t = i / n;
    const x = (1 - t) ** 2 * x1 + 2 * (1 - t) * t * ((x1 + x2) / 2) + t ** 2 * x2;
    const y = (1 - t) ** 2 * y1 + 2 * (1 - t) * t * (Math.max(y1, y2) + sag) + t ** 2 * y2;
    g.append(path(`M${f(x - 6)} ${f(y)}h12l-6 14z`, { fill: colors[i % colors.length], opacity: 0.92 }));
  }
}

const flame = (x, y, k) => group({ transform: `translate(${f(x)} ${f(y)}) scale(${f(k)})` },
  path('M0 0C-38-10-32-48-12-66C-14-46-2-40-2-40C-8-70 14-92 18-112C24-84 46-64 40-36C47-42 48-52 48-52C62-24 36-4 0 0Z', { fill: '#d9481f' }),
  path('M2-2C-24-8-18-34-2-48C-3-32 7-30 7-30C5-50 17-62 20-74C24-52 38-42 32-22C38-24 40-30 40-30C44-12 26 0 2-2Z', { fill: SAFFRON }),
  path('M4-3C-10-8-6-22 4-30C4-21 12-21 12-21C10-32 18-37 20-45C24-31 32-24 28-12C25-6 16-1 4-3Z', { fill: '#ffd37a' }));

const logs = (x, y) => group({ transform: `translate(${x} ${y})` },
  path('M-60 6L58-10L62 2L-56 18ZM-62-8L56 8L52 20L-66 4Z', { fill: '#4a2a1c', stroke: '#8a5a38', 'stroke-width': 1 }),
  ellipse(0, 20, 96, 12, { fill: '#24150f', stroke: '#6b4a33' }));

/* ---------- aipan: white rice paste on geru, for festival thresholds ---------- */

const GERU = { red: [[0, '#9a3526'], [1, '#6f2119']], maroon: [[0, '#7a2140'], [1, '#48102a']], ochre: [[0, '#a4581f'], [1, '#73350f']], night: [[0, '#2a3470'], [1, '#151a3e']] };

function aipanFrame(g, palette) {
  backdrop(g, palette);
  for (const inset of [14, 22]) g.append(rect(inset, inset, 400 - 2 * inset, 300 - 2 * inset, stroke(CREAM, 1.3, { opacity: 0.8 })));
  for (let x = 30; x < 376; x += 12) g.append(circle(x, 18, 1.4, { fill: CREAM }), circle(x, 282, 1.4, { fill: CREAM }));
  for (let y = 30; y < 276; y += 12) g.append(circle(18, y, 1.4, { fill: CREAM }), circle(382, y, 1.4, { fill: CREAM }));
}

function vasudhara(g) {
  for (const x of [46, 58, 70, 330, 342, 354]) {
    const end = 150 + ((x % 3) * 22);
    g.append(path(`M${x} 30V${end}`, stroke(CREAM, 1.2, { opacity: 0.55 })));
    for (let y = 40; y < end; y += 16) g.append(circle(x + 4, y, 1.7, { fill: CREAM, opacity: 0.75 }));
  }
}

function lotus(x, y, petals, scale = 1) {
  const line = stroke(CREAM, 2 / scale);
  const w = petals > 8 ? 12 : 17;
  return group({ transform: `translate(${x} ${y}) scale(${scale})` },
    circle(0, 0, 70, line),
    circle(0, 0, 76, stroke(CREAM, 3, { 'stroke-dasharray': '1 7' })),
    range(petals, (i) => {
      const a = (i * 360) / petals;
      return group({ transform: `rotate(${a})` },
        path(`M0-18C${-w} -34 ${-w * 0.7}-56 0-66C${w * 0.7}-56 ${w}-34 0-18Z`, line),
        circle(0, -44, 3, { fill: CREAM }),
        circle(Math.sin(Math.PI / petals) * 58, -Math.cos(Math.PI / petals) * 58, 1.6, { fill: CREAM }));
    }),
    circle(0, 0, 16, line),
    circle(0, 0, 8, { fill: CREAM }));
}

function aipanLotus(g, random) {
  const palette = [GERU.red, GERU.maroon, GERU.ochre][Math.floor(random() * 3)];
  aipanFrame(g, palette);
  const chowk = group({ transform: 'translate(200 150)' },
    rect(-92, -92, 184, 184, { ...stroke(CREAM, 2), transform: 'rotate(45)', opacity: 0.72 }),
    rect(-78, -78, 156, 156, { ...stroke(CREAM, 1.4), opacity: 0.55 }),
    lotus(0, 0, random() < 0.5 ? 8 : 12),
    [[-116, 0], [116, 0], [0, -116], [0, 116]].map(([x, y]) => group({}, circle(x, y, 9, stroke(CREAM, 2)), circle(x, y, 3, { fill: CREAM }))));
  g.append(chowk);
  vasudhara(g);
}

function aipanStar(g, random) {
  aipanFrame(g, [GERU.maroon, GERU.red, GERU.night][Math.floor(random() * 3)]);
  const star = group({ transform: 'translate(200 150)' });
  for (const r of [118, 104]) {
    for (const turn of [0, 45]) star.append(rect(-r / 1.414, -r / 1.414, r * 1.414, r * 1.414, { ...stroke(CREAM, r === 118 ? 2 : 1), transform: `rotate(${turn})` }));
  }
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    star.append(circle(Math.cos(a) * 128, Math.sin(a) * 128, 4, { fill: CREAM }),
      circle(Math.cos(a) * 102, Math.sin(a) * 102, 2, { fill: CREAM }));
    const b = a + Math.PI / 8;
    star.append(path(`M${f(Math.cos(b) * 80)} ${f(Math.sin(b) * 80)}l${f(Math.cos(b) * 14)} ${f(Math.sin(b) * 14)}`, stroke(CREAM, 2)));
  }
  star.append(lotus(0, 0, 8, 0.82));
  g.append(star);
  for (let x = 40; x <= 360; x += 320) for (let y = 48; y <= 252; y += 34) g.append(flower(x, y, 7, 'none', CREAM), circle(x, y, 7, stroke(CREAM, 1)));
}

function paduka(g, random) {
  // Little footprints walking in from the threshold, as drawn to welcome Lakshmi and good fortune.
  aipanFrame(g, random() < 0.5 ? GERU.red : GERU.ochre);
  g.append(lotus(200, 84, 8, 0.6));
  const foot = (x, y, turn) => group({ transform: `translate(${x} ${y}) rotate(${turn})` },
    path('M0-4C10-6 13 4 10 14C8 22 9 30 1 32S-9 24-8 16C-7 6-10-2 0-4Z', { fill: CREAM }),
    range(5, (i) => circle(-8 + i * 4.4, -10 - [1, 2.6, 3, 2.2, 0.4][i], 2.4 - i * 0.2, { fill: CREAM })));
  [[176, 244, -6], [222, 222, 8], [178, 184, -4], [222, 162, 6]].forEach(([x, y, a]) => g.append(foot(x, y, a)));
  for (const x of [72, 328]) {
    for (let y = 70; y <= 240; y += 42) g.append(diya(x, y + 8, 0.85));
  }
  vasudhara(g);
}

/* ---------- festivals ---------- */

function threshold(g, random) {
  // Phool Dei: blossoms strewn on a carved wooden doorway.
  backdrop(g, [[0, '#3b2b55'], [0.7, '#a95a6c'], [1, '#e2996e']]);
  g.append(ground(random, [230, 214, 236, 220], '#2a3d36'));
  g.append(path('M116 270V104C116 66 160 44 200 40C240 44 284 66 284 104V270Z', { fill: '#4a2a1c' }),
    path('M134 270V110C134 82 168 62 200 58C232 62 266 82 266 110V270Z', { fill: '#2a1710' }),
    path('M116 104C116 66 160 44 200 40C240 44 284 66 284 104M126 106C128 76 164 54 200 50C236 54 272 76 274 106', stroke(GOLD, 2)),
    path('M200 62V266M156 100V250M244 100V250', stroke('#6b3c24', 3)),
    circle(188, 180, 4, { fill: GOLD }), circle(212, 180, 4, { fill: GOLD }),
    many(9, (i) => flower(125, 118 + i * 17, 4.5, '#e7b45a', '#8a4a20')),
    many(9, (i) => flower(275, 118 + i * 17, 4.5, '#e7b45a', '#8a4a20')),
    rect(92, 262, 216, 14, { fill: '#6b4029' }), rect(80, 276, 240, 12, { fill: '#553022' }));
  const hues = [['#f6d33c', '#c4721a'], ['#e2383f', '#7b1620'], ['#f5a6bd', '#c4486a'], ['#fbe9e0', '#e8a23a']];
  for (let i = 0; i < 46; i++) {
    const [petal, heart] = hues[i % hues.length];
    const x = 90 + random() * 220;
    const y = 250 + random() * 32;
    g.append(flower(x, y, 4 + random() * 5, petal, heart, random() * 72));
  }
  for (let i = 0; i < 16; i++) {
    g.append(path(`M${f(40 + random() * 320)} ${f(20 + random() * 200)}q5-8 10 0q-5 8-10 0z`, { fill: hues[i % 4][0], opacity: 0.7 }));
  }
}

function gulal(g, random) {
  // Baithki Holi: song first, colour later.
  backdrop(g, [[0, '#211a44'], [1, '#4a1f4d']]);
  const clouds = [['#ff5d8f', 112, 96, 96], ['#ffcf4a', 286, 84, 86], ['#4cc38a', 96, 206, 80], ['#56a8ff', 308, 196, 92], ['#f2793a', 200, 66, 70]];
  for (const [color, x, y, r] of clouds) {
    halo(g, x, y, r, color, 0.55);
    for (let i = 0; i < 46; i++) {
      const a = random() * Math.PI * 2;
      const d = random() ** 0.7 * r * 0.9;
      g.append(circle(x + Math.cos(a) * d, y + Math.sin(a) * d, 0.6 + random() * 2.4, { fill: color, opacity: f(0.35 + random() * 0.55) }));
    }
  }
  g.append(path('M128 168Q200 146 272 168Q288 200 272 232Q200 254 128 232Q112 200 128 168Z', { fill: '#7a3b21', stroke: GOLD, 'stroke-width': 2 }),
    ellipse(128, 200, 14, 34, { fill: '#e9d6ae', stroke: GOLD, 'stroke-width': 2 }),
    ellipse(272, 200, 14, 34, { fill: '#e9d6ae', stroke: GOLD, 'stroke-width': 2 }),
    path('M134 172L190 236L230 164L266 232M134 228L170 164L230 236L266 170', stroke('#f3dfb3', 1.2, { opacity: 0.8 })),
    path('M96 128C118 104 140 150 168 128S214 104 240 126S292 142 318 112', stroke(CREAM, 1.6, { opacity: 0.55 })),
    [[96, 128], [168, 128], [240, 126], [318, 112]].map(([x, y]) => circle(x, y, 3.2, { fill: CREAM, opacity: 0.85 })));
}

function bhailo(g, random) {
  // Igas and Budhi Diwali: the whirled torch of Garhwal under a cold, late-autumn sky.
  backdrop(g, [[0, '#070b22'], [1, '#2a1a3c']]);
  stars(g, random, 90, 200);
  halo(g, 200, 132, 120, SAFFRON, 0.35);
  for (let k = 0; k < 9; k++) {
    const r = 44 + random() * 34;
    const start = random() * Math.PI * 2;
    const end = start + 1.8 + random() * 3;
    const pt = (a) => `${f(200 + Math.cos(a) * r * 1.25)} ${f(132 + Math.sin(a) * r)}`;
    g.append(path(`M${pt(start)}A${f(r * 1.25)} ${f(r)} 0 ${end - start > Math.PI ? 1 : 0} 1 ${pt(end)}`,
      stroke(['#ffd36b', SAFFRON, '#e4572e'][k % 3], f(1 + random() * 3), { opacity: f(0.5 + random() * 0.5) })));
    g.append(circle(200 + Math.cos(end) * r * 1.25, 132 + Math.sin(end) * r, 4, { fill: '#ffe9a8' }));
  }
  for (let i = 0; i < 30; i++) g.append(circle(120 + random() * 160, 60 + random() * 150, 0.8 + random() * 1.6, { fill: '#ffc078', opacity: f(random()) }));
  g.append(path('M200 132v110', stroke('#6b4a33', 5)), ground(random, [240, 232, 250, 236, 246], '#10102a'));
  for (let x = 36; x <= 364; x += 41) g.append(diya(x, 262 + (x % 3) * 5, 0.8));
}

function sprouts(g, random) {
  // Harela: nine days of green shoots in little baskets.
  backdrop(g, [[0, '#1b4534'], [1, '#0f2a21']]);
  halo(g, 200, 90, 150, '#c7f29a', 0.22);
  for (const [cx, k] of [[96, 0.82], [304, 0.82], [200, 1]]) {
    for (let i = 0; i < 70 * k; i++) {
      const x = cx - 46 * k + random() * 92 * k;
      const h = (60 + random() * 72) * k;
      const lean = (random() - 0.5) * 36 + (x - cx) * 0.5;
      const top = 218 - h;
      const color = ['#b9df6b', '#8ccf5f', '#e2e86f', '#6fb24c'][Math.floor(random() * 4)];
      g.append(path(`M${f(x)} 218Q${f(x + lean * 0.1)} ${f(218 - h * 0.6)} ${f(x + lean)} ${f(top)}`, stroke(color, 1.6)));
    }
    const w = 60 * k;
    g.append(path(`M${cx - w} 214Q${cx} 204 ${cx + w} 214L${cx + w * 0.72} 262Q${cx} 270 ${cx - w * 0.72} 262Z`, { fill: '#9b6a32', stroke: GOLD, 'stroke-width': 1.4 }),
      path(`M${cx - w * 0.9} 226Q${cx} 236 ${cx + w * 0.9} 226M${cx - w * 0.82} 242Q${cx} 252 ${cx + w * 0.82} 242`, stroke('#f4d48d', 1.2, { 'stroke-dasharray': '6 4' })));
  }
  for (let x = 24; x < 390; x += 14) g.append(circle(x, 282, 1.8, { fill: CREAM, opacity: 0.7 }));
}

function ghee(g, random) {
  // Ghee Sankranti: the thanksgiving for cattle, crop and milk.
  backdrop(g, [[0, '#8c571c'], [1, '#3e220d']]);
  halo(g, 200, 140, 150, '#ffd777', 0.4);
  for (const side of [-1, 1]) {
    for (let k = 0; k < 4; k++) {
      const x = 200 + side * (104 + k * 18);
      g.append(path(`M${f(x - side * 30)} 260Q${f(x)} 170 ${f(x + side * 10)} ${80 + k * 12}`, stroke('#e6b75a', 2)));
      for (let i = 0; i < 6; i++) {
        const y = 86 + k * 12 + i * 12;
        const gx = x + side * (10 - i * 1.6);
        g.append(ellipse(gx - 5, y, 3.4, 8, { fill: '#f3ce73', transform: `rotate(-30 ${f(gx - 5)} ${y})` }),
          ellipse(gx + 5, y, 3.4, 8, { fill: '#f3ce73', transform: `rotate(30 ${f(gx + 5)} ${y})` }));
      }
    }
  }
  g.append(path('M164 120h72l-6 18c34 14 46 40 46 66c0 40-34 58-76 58s-76-18-76-58c0-26 12-52 46-66z', { fill: '#c58b2f', stroke: '#ffe2a2', 'stroke-width': 2 }),
    ellipse(200, 120, 40, 9, { fill: '#f7d57b', stroke: '#ffe9b9', 'stroke-width': 2 }),
    path('M128 206Q200 222 272 206', stroke('#8a5a14', 2)),
    many(13, (i) => circle(140 + i * 10, 214 + Math.sin((i / 12) * Math.PI) * 8, 2.4, { fill: CREAM })),
    path('M168 160q12 8 28 6', stroke('#ffe9b9', 4, { opacity: 0.6 })),
    diya(120, 262, 0.9), diya(280, 262, 0.9));
  for (let i = 0; i < 14; i++) g.append(flower(36 + random() * 328, 24 + random() * 40, 3 + random() * 3, '#f6d33c', '#c4721a'));
}

function ghughute(g, random) {
  // Uttarayani: the crows are called with garlands of sweet ghughute.
  backdrop(g, [[0, '#26305c'], [0.72, '#9a6378'], [1, '#f0ae72']]);
  g.append(snowRange(random, [[-60, 250], [70, 180], [140, 226], [236, 156], [330, 232], [460, 190]], { fill: '#e9e3ee', shade: '#8f88ad', sunX: 420 }));
  g.append(ground(random, [262, 250, 268, 252], '#1e2340'));
  g.append(path('M24 46Q200 176 376 46', stroke('#f2dcae', 2)));
  const sweet = '#e3a047';
  const edge = '#8a4f1e';
  const shapes = [
    (x, y) => path(`M${x} ${y}c-14 0-14-18 0-18s14 18 0 18s-14 18 0 18s14-18 0-18z`, stroke(sweet, 7)),
    (x, y) => group({}, circle(x, y + 6, 12, { fill: sweet, stroke: edge }), path(`M${x - 4} ${y - 7}l4 5 4-5`, stroke(edge, 2))),
    (x, y) => group({}, path(`M${x - 13} ${y - 4}h26l-6 22h-14z`, { fill: sweet, stroke: edge }), path(`M${x - 9} ${y + 2}l18 10M${x + 9} ${y + 2}l-18 10`, stroke(edge, 1))),
    (x, y) => group({}, path(`M${x} ${y - 6}q18 6 0 28q-18-22 0-28z`, { fill: sweet, stroke: edge })),
  ];
  for (let i = 1; i < 10; i++) {
    const t = i / 10;
    const x = (1 - t) ** 2 * 24 + 2 * (1 - t) * t * 200 + t ** 2 * 376;
    const y = (1 - t) ** 2 * 46 + 2 * (1 - t) * t * 176 + t ** 2 * 46;
    g.append(path(`M${f(x)} ${f(y)}v10`, stroke('#f2dcae', 1.4)), shapes[i % shapes.length](f(x), f(y + 18)));
  }
  g.append(group({ transform: 'translate(292 56) scale(1.1)', fill: '#0f0f1d' },
    path('M0 0C14-4 24 0 30 8L48 6L36 16C34 24 24 28 12 26L-6 34L-2 22C-14 18-18 10-14 4Z'),
    path('M6 8C-2-16-24-22-44-18C-30-12-26 0-10 8Z'),
    circle(36, 9, 1.6, { fill: CREAM })));
}

function brahmaKamal(g, random) {
  // Nandashtami: the brahma kamal offered to Nanda, beneath the twin peaks.
  backdrop(g, [[0, '#0f2440'], [0.75, '#2c5a72'], [1, '#6d97a1']]);
  stars(g, random, 40, 90);
  g.append(snowRange(random, [[-60, 236], [62, 186], [128, 214], [170, 96], [206, 150], [236, 112], [300, 208], [360, 182], [460, 240]], { fill: '#eef2f6', shade: '#86a0bd', sunX: 420 }));
  g.append(ground(random, [236, 222, 250, 226, 240], '#173a33'));
  const bract = (turn, len, w, color) => path(`M0 0C${-w}-${len * 0.35} ${-w * 0.9}-${len * 0.8} 0-${len}C${w * 0.9}-${len * 0.8} ${w}-${len * 0.35} 0 0Z`,
    { fill: color, stroke: '#c9c79a', 'stroke-width': 1, transform: `rotate(${turn})` });
  const bloom = group({ transform: 'translate(200 248)' });
  for (const [a, len] of [[-92, 70], [92, 70], [-66, 92], [66, 92]]) bloom.append(bract(a, len, 26, '#d6d9a8'));
  for (const [a, len] of [[-40, 104], [40, 104], [-14, 116], [14, 116]]) bloom.append(bract(a, len, 30, '#eeeccd'));
  bloom.append(ellipse(0, -44, 30, 22, { fill: '#5b2a57' }));
  for (let i = 0; i < 70; i++) {
    const a = random() * Math.PI * 2;
    const r = Math.sqrt(random());
    bloom.append(circle(Math.cos(a) * r * 28, -46 + Math.sin(a) * r * 19, 1.6, { fill: random() < 0.5 ? '#b9568f' : '#f0d9e6' }));
  }
  for (const [a, len] of [[-58, 60], [58, 60], [-24, 54], [24, 54], [0, 40]]) bloom.append(bract(a, len, 22, '#f6f3dc'));
  g.append(bloom, path('M200 248v40M200 270q-30-6-46 14M200 266q30-4 44 16', stroke('#6f8a4a', 4)));
}

function rajJat(g, random) {
  // Nanda Devi Raj Jat: ringal parasols and the four-horned ram on the high path.
  backdrop(g, [[0, '#1d2a52'], [0.6, '#8d5a78'], [1, '#e79c6a']]);
  g.append(snowRange(random, [[-60, 210], [60, 150], [140, 190], [236, 62], [268, 108], [300, 84], [360, 160], [460, 200]], { fill: '#f7ece6', shade: '#8c84ab', sunX: 0 }));
  g.append(ground(random, [214, 196, 232, 210, 196], '#3c3a63'), ground(random, [262, 250, 240, 258, 274], '#19182f'));
  g.append(path('M20 290C90 250 130 270 180 246S248 232 262 204S286 168 270 150', stroke(CREAM, 3, { 'stroke-dasharray': '2 9', opacity: 0.8 })));
  const people = [[52, 262, 1], [92, 254, 0.94], [128, 256, 0.88], [166, 244, 0.8], [200, 230, 0.7], [230, 216, 0.6]];
  people.forEach(([x, y, k], i) => {
    g.append(group({ transform: `translate(${x} ${y}) scale(${k})` },
      path('M-6 0L0-26L6 0Z', { fill: '#10101f' }), circle(0, -30, 5, { fill: '#10101f' }),
      path('M5-20L12-50', stroke('#caa45a', 2)),
      path('M-4-52C0-68 24-68 28-52Z', { fill: [SAFFRON, GOLD, RED][i % 3] }),
      path('M-4-52h32', stroke(CREAM, 1.2))));
  });
  g.append(group({ transform: 'translate(272 200)' },
    ellipse(-4, -10, 17, 11, { fill: CREAM }), path('M-16-2v12M-8 0v12M2 0v12M9-2v12', stroke('#17131f', 2.4)),
    circle(14, -16, 7.5, { fill: CREAM }), path('M11-22c-10-6-16 0-13 6M18-22c10-6 16 0 13 6M13-24c-3-10 4-14 8-10M17-23c3-10 11-8 10-2', stroke('#e7c77e', 2)),
    circle(16, -17, 1.4, { fill: '#17131f' })));
}

function rath(g, random) {
  // Kullu Dussehra: Raghunath's rath, drawn across Dhalpur maidan.
  backdrop(g, [[0, '#29204c'], [0.7, '#7a3b63'], [1, '#c8654a']]);
  g.append(snowRange(random, [[-60, 200], [50, 130], [120, 182], [210, 120], [300, 188], [360, 138], [460, 200]], { fill: '#eadfe8', shade: '#8e7ba3', sunX: 0 }));
  g.append(ground(random, [222, 214, 228, 216], '#3a2a3f'));
  const car = group({ transform: 'translate(200 0)' });
  car.append(path('M-72 232H72L62 190H-62Z', { fill: '#7a3b21', stroke: GOLD, 'stroke-width': 2 }),
    path('M-62 204H62M-66 218H66', stroke(GOLD, 1.4)),
    rect(-46, 142, 92, 48, { fill: '#8d2432', stroke: GOLD, 'stroke-width': 2 }),
    many(5, (i) => path(`M${-40 + i * 20} 144v44`, stroke(GOLD, 1.6))),
    path('M-62 142C-52 108-26 92 0 66C26 92 52 108 62 142Z', { fill: RED, stroke: GOLD, 'stroke-width': 2 }),
    path('M-32 142C-26 112-12 92 0 66C12 92 26 112 32 142Z', { fill: GOLD }),
    path('M-12 142C-8 114-4 92 0 66C4 92 8 114 12 142Z', { fill: '#2f6b53' }),
    path('M-62 142q8 10 16 0q8 10 15 0q8 10 15 0q8 10 16 0q8 10 16 0q8 10 15 0q8 10 15 0q8 10 16 0', stroke(CREAM, 1.6)),
    path('M0 66V30', stroke(GOLD, 3)), path('M2 30l30 9-30 10z', { fill: SAFFRON }));
  for (const x of [-52, 52]) {
    car.append(circle(x, 246, 22, { fill: '#2a1710', stroke: GOLD, 'stroke-width': 3 }),
      many(8, (i) => path(`M${x} 246l${f(Math.cos((i * Math.PI) / 4) * 20)} ${f(Math.sin((i * Math.PI) / 4) * 20)}`, stroke(GOLD, 1.4))), circle(x, 246, 5, { fill: GOLD }));
  }
  g.append(path('M128 222C86 230 62 244 20 250M272 222C314 230 338 244 380 250', stroke('#d9b06a', 2.4)), car);
  [[30, 206, 0.55, GOLD], [70, 214, 0.5, '#2f6b53'], [330, 210, 0.55, SAFFRON], [368, 204, 0.5, GOLD], [106, 224, 0.42, RED], [296, 226, 0.42, '#3f8397']]
    .forEach(([x, y, k, c]) => g.append(parasol(x, y, k, c)));
  g.append(ground(random, [270, 262, 278, 268], '#17122a'));
}

function devtaGathering(g, random) {
  // Mandi Shivratri: the valley's devtas come to Raja Madho Rai.
  backdrop(g, [[0, '#0a0f2c'], [1, '#3c1f45']]);
  stars(g, random, 80, 170);
  g.append(crescent(318, 54, 26));
  g.append(path('M200 62V222', stroke(GOLD, 5)),
    path('M200 62C200 88 168 86 172 58C176 74 188 78 196 76M200 62C200 88 232 86 228 58C224 74 212 78 204 76M200 40v30', stroke(GOLD, 4)),
    path('M183 120q17 12 34 0l-4 14q-13-8-26 0z', { fill: RED, stroke: GOLD }),
    circle(182, 144, 4, { fill: GOLD }), path('M200 128q-10 6-18 16', stroke(GOLD, 1.2)));
  g.append(ground(random, [228, 216, 232, 218, 230], '#2a1a3a'));
  [[36, 190, 0.8], [88, 204, 0.7], [134, 214, 0.6], [266, 214, 0.6], [312, 204, 0.7], [364, 190, 0.8]]
    .forEach(([x, y, k], i) => g.append(parasol(x, y, k, ['#8d2432', '#2f6b53', '#3f5a8c'][i % 3])));
  g.append(ground(random, [266, 258, 272, 262], '#130f26'));
  for (let x = 40; x <= 360; x += 40) g.append(diya(x, 276, 0.6));
}

function bagwal(g, random) {
  // Devidhura: ringal shields, and fruit and flowers in the air.
  backdrop(g, [[0, '#24406b'], [1, '#c77e54']]);
  g.append(ground(random, [222, 206, 226, 214, 230], '#2b3f37'));
  g.append(path('M156 214v-56l44-30 44 30v56z', { fill: '#241a22' }), path('M150 160l50-36 50 36', stroke('#caa45a', 4)), path('M200 124v-22', stroke('#caa45a', 2)), path('M202 102l24 8-24 8z', { fill: SAFFRON }));
  g.append(ground(random, [260, 252, 268, 254], '#1a1a2c'));
  const shield = (x, y, r, color) => group({ transform: `translate(${x} ${y})` },
    circle(0, 0, r, { fill: '#a8752f', stroke: GOLD, 'stroke-width': 2 }),
    range(3, (i) => circle(0, 0, r * (0.75 - i * 0.22), stroke(i % 2 ? CREAM : '#6b4418', 1.6))),
    range(12, (i) => path(`M0 0L${f(Math.cos((i * Math.PI) / 6) * r)} ${f(Math.sin((i * Math.PI) / 6) * r)}`, stroke('#6b4418', 1))),
    circle(0, 0, r * 0.16, { fill: color }));
  g.append(shield(74, 224, 44, RED), shield(326, 224, 44, '#2f6b53'), shield(132, 250, 30, SAFFRON), shield(268, 250, 30, RED));
  for (let i = 0; i < 26; i++) {
    const t = random();
    const x = 40 + t * 320;
    const y = 150 - Math.sin(t * Math.PI) * (60 + random() * 60) + random() * 30;
    if (i % 2) g.append(flower(x, y, 6 + random() * 3, ['#f6d33c', '#e2383f', '#f5a6bd'][i % 3], '#8a4a20', random() * 72));
    else g.append(circle(x, y, 6.5, { fill: ['#c8323a', '#e0a526', '#8fbf4a'][i % 3] }), path(`M${f(x)} ${f(y - 6)}q2-5 6-6`, stroke('#6f8a4a', 1.6)));
  }
}

/* ---------- jagar ---------- */

function hurka(g, random) {
  // The hurka's beat spreading in rings around the fire of a night vigil.
  backdrop(g, [[0, '#0b1030'], [1, '#231b3c']]);
  stars(g, random, 70, 170);
  g.append(crescent(330, 52, 22));
  halo(g, 200, 196, 150, SAFFRON, 0.5);
  for (let i = 1; i <= 7; i++) {
    g.append(circle(200, 160, 30 + i * 22, stroke(i % 2 ? '#f6c15b' : '#c9d3e3', 1.3, { opacity: f(0.75 - i * 0.09), 'stroke-dasharray': i % 3 === 0 ? '2 6' : null })));
  }
  g.append(group({ transform: 'translate(200 160)' },
    path('M-40-38C-22-30-12-14-12 0C-12 14-22 30-40 38H40C22 30 12 14 12 0C12-14 22-30 40-38Z', { fill: '#7b3a22', stroke: '#f6c15b', 'stroke-width': 2 }),
    ellipse(0, -38, 40, 9, { fill: '#e9d9b8', stroke: '#f6c15b', 'stroke-width': 2 }),
    ellipse(0, 38, 40, 9, { fill: '#c9b48c', stroke: '#f6c15b', 'stroke-width': 2 }),
    path('M-38-34L-6 34L10-34L38 34M-38 34L-10-34L6 34L38-34', stroke('#f3dfb3', 1.3))));
  g.append(flame(196, 268, 0.55));
  for (let i = 0; i < 24; i++) g.append(circle(130 + random() * 140, 60 + random() * 200, 0.8 + random() * 1.8, { fill: '#ffb35c', opacity: f(0.3 + random() * 0.7) }));
  g.append(ground(random, [272, 262, 280, 264, 276], '#0a0b1c'));
}

function dholDamau(g, random) {
  // Dhol and damau, the pair that calls the devta.
  backdrop(g, [[0, '#3a1420'], [1, '#14101f']]);
  halo(g, 180, 150, 170, '#f28a1f', 0.3);
  for (let i = 1; i <= 5; i++) {
    g.append(path(`M${40 - i * 9} ${150 - i * 20}q-${i * 7} ${i * 20} 0 ${i * 40}M${360 + i * 9} ${150 - i * 20}q${i * 7} ${i * 20} 0 ${i * 40}`, stroke(GOLD, 1.4, { opacity: f(0.7 - i * 0.12) })));
  }
  g.append(group({ transform: 'translate(158 146) rotate(-8)' },
    path('M-72-58Q0-72 72-58Q86 0 72 58Q0 72-72 58Q-86 0-72-58Z', { fill: '#9a3f22', stroke: GOLD, 'stroke-width': 2 }),
    ellipse(-74, 0, 17, 58, { fill: '#ead8b2', stroke: GOLD, 'stroke-width': 2.4 }),
    ellipse(74, 0, 17, 58, { fill: '#d8c197', stroke: GOLD, 'stroke-width': 2.4 }),
    path('M-66-54L-24 62L18-64L62 56M-66 54L-24-62L18 64L62-56', stroke('#f3dfb3', 1.4)),
    path('M-40-66Q-34 0-40 66M40-66Q34 0 40 66', stroke('#3b1b10', 6))));
  g.append(group({ transform: 'translate(286 196)' },
    path('M-52-24C-48 30-26 48 0 48S48 30 52-24Z', { fill: '#b87333', stroke: GOLD, 'stroke-width': 2 }),
    ellipse(0, -24, 52, 14, { fill: '#e8d5ad', stroke: GOLD, 'stroke-width': 2.4 }),
    path('M-46-14L-14 40L0-10L14 40L46-14', stroke('#f3dfb3', 1.2))));
  g.append(path('M214 74L286 150M246 62L316 140', stroke('#c99a5a', 5)), circle(214, 74, 6, { fill: CREAM }), circle(246, 62, 6, { fill: CREAM }));
  g.append(ground(random, [268, 260, 272, 262], '#0d0a16'));
}

function pandavArms(g, random) {
  // Pandav Lila: the bow and the mace of the brothers, in the glow of the winter fire.
  backdrop(g, [[0, '#141030'], [1, '#3a1a1c']]);
  stars(g, random, 50, 120);
  halo(g, 200, 220, 170, SAFFRON, 0.55);
  g.append(group({ transform: 'translate(200 140)' },
    group({ transform: 'rotate(-32)' },
      path('M0-118C44-92 62-52 40-22C58-4 58 4 40 22C62 52 44 92 0 118', stroke(GOLD, 6)),
      path('M0-118L-8 0L0 118', stroke(CREAM, 1.2)),
      path('M-92 0H86', stroke('#e8d1a0', 3)), path('M86 0l-16-8v16z', { fill: '#c9d3e3' }),
      path('M-92 0l-12-10M-92 0l-12 10M-82 0l-12-10M-82 0l-12 10', stroke(RED, 2.4))),
    group({ transform: 'rotate(34)' },
      path('M0-60V104', stroke('#caa45a', 9)),
      circle(0, -84, 30, { fill: '#a9772f', stroke: GOLD, 'stroke-width': 3 }),
      path('M-28-84Q0-68 28-84M-28-84Q0-100 28-84M0-114V-54', stroke(GOLD, 1.4)),
      circle(0, -118, 6, { fill: GOLD }), circle(0, 110, 8, { fill: GOLD }))));
  g.append(flame(188, 282, 0.7), logs(200, 270));
}

function mayur(g, random) {
  // Ramman: drum, dance and colour before the village temple.
  backdrop(g, [[0, '#122a46'], [1, '#2a1434']]);
  halo(g, 200, 150, 170, '#2fb3a1', 0.25);
  for (let i = 0; i < 11; i++) {
    const a = -Math.PI + (i + 0.5) * (Math.PI / 11);
    const x = 200 + Math.cos(a) * 128;
    const y = 190 + Math.sin(a) * 128;
    g.append(path(`M200 190Q${f(200 + Math.cos(a) * 60)} ${f(190 + Math.sin(a) * 90)} ${f(x)} ${f(y)}`, stroke('#6fae6a', 2)),
      group({ transform: `translate(${f(x)} ${f(y)}) rotate(${f((a * 180) / Math.PI + 90)})` },
        ellipse(0, 0, 16, 26, { fill: '#1f7a6e', opacity: 0.9 }), ellipse(0, 4, 10, 14, { fill: '#e0a526' }),
        ellipse(0, 7, 6, 8, { fill: '#1d3f8f' }), circle(0, 9, 3, { fill: '#0d1030' })));
  }
  g.append(path('M150 196Q200 180 250 196Q262 224 250 252Q200 268 150 252Q138 224 150 196Z', { fill: '#8d2432', stroke: GOLD, 'stroke-width': 2 }),
    ellipse(200, 196, 50, 11, { fill: '#e9d9b8', stroke: GOLD, 'stroke-width': 2 }),
    path('M154 202L176 256L200 208L224 256L246 202', stroke('#f3dfb3', 1.3)));
  for (let i = 0; i < 30; i++) g.append(circle(30 + random() * 340, 210 + random() * 80, 2.4, { fill: [SAFFRON, RED, GOLD, '#4cc38a'][i % 4], opacity: 0.8 }));
}

/* ---------- devta ---------- */

function chhatra(g, random) {
  // The devta's parasol (chhatra) with its fringe, against a gold halo.
  backdrop(g, [[0, '#3a1731'], [1, '#160d24']]);
  halo(g, 200, 130, 150, '#f6c15b', 0.42);
  g.append(many(48, (i) => {
    const a = (i / 48) * Math.PI * 2;
    const r2 = i % 2 ? 108 : 124;
    return path(`M${f(200 + Math.cos(a) * 92)} ${f(130 + Math.sin(a) * 92)}L${f(200 + Math.cos(a) * r2)} ${f(130 + Math.sin(a) * r2)}`, stroke(GOLD, 1.2, { opacity: 0.5 }));
  }), circle(200, 130, 86, stroke(GOLD, 1, { opacity: 0.35 })));
  g.append(parasol(200, 124, 2.1), path('M172 256h56l8 14h-72z', { fill: '#8d2432', stroke: GOLD, 'stroke-width': 1.6 }));
  g.append(cloud(30 + random() * 20, 196, 0.85, GOLD, 0.55), cloud(262 - random() * 20, 214, 0.75, GOLD, 0.5));
}

function doli(g, random) {
  // The devta rides out in a doli on the shoulders of the village.
  backdrop(g, [[0, '#1e2350'], [0.65, '#7b3f66'], [1, '#e08a5a']]);
  g.append(snowRange(random, [[-60, 214], [46, 150], [124, 198], [214, 116], [296, 190], [356, 150], [460, 208]], { fill: '#f3e6e4', shade: '#8a7aa6', sunX: 0 }));
  g.append(ground(random, [236, 228, 244, 230], '#2b2444'));
  g.append(path('M24 214Q200 196 376 214', stroke('#c99a5a', 7)),
    path('M130 208L140 142H260L270 208Z', { fill: '#8d2432', stroke: GOLD, 'stroke-width': 2 }),
    path('M140 162H260M135 186H265', stroke(GOLD, 1.4)),
    many(6, (i) => circle(150 + i * 20, 174, 6.5, { fill: '#d9dde6', stroke: GOLD, 'stroke-width': 1.4 })),
    many(5, (i) => path(`M${146 + i * 27} 208v18`, stroke([SAFFRON, GOLD, '#4cc38a', RED, '#5aa6ff'][i], 5))),
    path('M134 142Q200 96 266 142Z', { fill: '#c8323a', stroke: GOLD, 'stroke-width': 2 }),
    path('M134 142q11 9 22 0q11 9 22 0q11 9 22 0q11 9 22 0q11 9 22 0q11 9 22 0', stroke(CREAM, 1.6)));
  g.append(parasol(156, 112, 0.75), parasol(244, 112, 0.75), parasol(200, 90, 1, '#2f6b53'));
  for (const [x, y] of [[44, 214], [92, 210], [308, 210], [356, 214]]) {
    g.append(circle(x, y - 6, 9, { fill: '#141027' }), path(`M${x - 13} ${y + 56}Q${x - 14} ${y + 4} ${x} ${y + 4}T${x + 13} ${y + 56}Z`, { fill: '#141027' }),
      path(`M${x - 10} ${y - 9}q10-10 20 0`, stroke(RED, 4)));
  }
  g.append(ground(random, [276, 270, 280, 272], '#130f22'));
}

function bells(g, random) {
  // Golu Devta: petitions on paper and bells hung in thanks.
  backdrop(g, [[0, '#4a1c14'], [1, '#1b0f18']]);
  halo(g, 200, 130, 180, '#f2a23a', 0.32);
  g.append(rect(-200, 22, 800, 9, { fill: '#5c3820' }), rect(-200, 31, 800, 3, { fill: GOLD, opacity: 0.6 }));
  const bell = (x, y, k) => group({ transform: `translate(${f(x)} ${f(y)}) scale(${f(k)})` },
    path('M-14 26C-12 6-10-8 0-8S12 6 14 26L18 32H-18Z', { fill: '#c58b2f', stroke: '#ffdf9b', 'stroke-width': 1.4 }),
    path('M-12 18H12M-16 30H16', stroke('#8a5a14', 1.6)), circle(0, -11, 3.4, stroke('#ffdf9b', 1.6)), circle(0, 37, 4, { fill: '#c58b2f' }),
    path('M-6 2C-9 10-9 18-10 24', stroke('#fff0c4', 2, { opacity: 0.5 })));
  const slip = (x, y, turn) => group({ transform: `translate(${f(x)} ${f(y)}) rotate(${f(turn)})` },
    path('M-14 0H14V38L7 33L0 38L-7 33L-14 38Z', { fill: '#efe2c4' }),
    path('M-9 8H9M-9 14H9M-9 20H5M-9 26H7', stroke('#8a6a4a', 1)));
  let x = 26;
  while (x < 380) {
    const len = 30 + random() * 130;
    g.append(path(`M${f(x)} 34v${f(len)}`, stroke('#c9a35e', 1.2)));
    if (random() < 0.34) {
      g.append(slip(x, 34 + len, (random() - 0.5) * 18), path(`M${f(x - 5)} ${f(34 + len + 2)}h10`, stroke(RED, 3)));
    } else {
      g.append(bell(x, 34 + len + 10, 0.55 + random() * 0.7));
    }
    x += 17 + random() * 15;
  }
  g.append(bell(200, 150, 1.9));
}

function pagoda(g, random) {
  // A tiered wooden temple of the Jaunsar and Bawar hills, seen from outside.
  backdrop(g, [[0, '#1a2a4e'], [0.7, '#566f8f'], [1, '#d99a70']]);
  g.append(snowRange(random, [[-60, 190], [40, 128], [110, 170], [200, 98], [284, 172], [350, 130], [460, 190]], { fill: '#eef0f6', shade: '#8a97b8', sunX: 0 }));
  g.append(ground(random, [200, 188, 214, 196, 208], '#2c4d44'));
  const roof = (y, w, h) => path(`M${200 - w} ${y}L${200 - w * 0.55} ${y - h}H${200 + w * 0.55}L${200 + w} ${y}Q200 ${y - 8} ${200 - w} ${y}Z`, { fill: '#3a3f4e', stroke: '#aab3c6', 'stroke-width': 1.4 });
  g.append(rect(140, 196, 120, 62, { fill: '#7a4a2a', stroke: '#3b2012' }),
    many(7, (i) => path(`M${150 + i * 17} 200v54`, stroke('#4a2a17', 3))),
    path('M184 258v-36a16 16 0 0 1 32 0v36z', { fill: '#2a140c', stroke: GOLD, 'stroke-width': 1.6 }),
    roof(198, 92, 30), rect(162, 148, 76, 20, { fill: '#8a5630' }), roof(150, 68, 28), rect(178, 108, 44, 14, { fill: '#8a5630' }), roof(110, 44, 30),
    path('M200 80V56', stroke(GOLD, 3)), path('M201 56l26 8-26 9z', { fill: SAFFRON }));
  for (let x = 148; x <= 252; x += 13) g.append(path(`M${x} 198v10`, stroke('#c99a5a', 2.4)));
  g.append(ground(random, [262, 250, 266, 254], '#12261f'));
  for (const [x, y, h] of [[36, 266, 130], [78, 268, 92], [330, 266, 140], [368, 270, 100], [110, 272, 60], [296, 272, 68]]) g.append(deodar(x, y, h, '#0f2219'));
}

function village(g, random) {
  // Stone and timber houses under slate roofs, lamps lit at dusk.
  backdrop(g, [[0, '#151c3e'], [0.7, '#5a3f66'], [1, '#c87a5a']]);
  stars(g, random, 40, 90);
  g.append(snowRange(random, [[-60, 180], [56, 104], [128, 160], [232, 70], [318, 158], [366, 120], [460, 176]], { fill: '#e8ddea', shade: '#7e739f', sunX: 0 }));
  g.append(ground(random, [182, 168, 190, 176, 196], '#2b2a4a'), ground(random, [240, 214, 226, 236, 250], '#1a1b33'));
  const house = (x, y, w, h) => {
    const windows = Math.max(1, Math.floor(w / 22));
    return group({},
      rect(x, y, w, h, { fill: '#4b332c' }),
      path(`M${x - 8} ${y}L${x + w / 2} ${y - h * 0.55}L${x + w + 8} ${y}Z`, { fill: '#3b4054', stroke: '#8c95ad', 'stroke-width': 1.2 }),
      path(`M${x} ${y + h * 0.42}h${w}`, stroke('#a7764c', 4)),
      range(windows, (i) => rect(x + 8 + i * ((w - 16) / windows), y + h * 0.55, 9, 11, { fill: '#ffc86b' })),
      range(windows, (i) => path(`M${x + 6 + i * ((w - 16) / windows)} ${y + h * 0.16}h13`, stroke('#2a1c1a', 6))));
  };
  g.append(house(62, 204, 56, 40), house(122, 190, 70, 56), house(196, 208, 54, 38), house(256, 192, 66, 52), house(160, 238, 76, 40), house(96, 244, 58, 34), house(240, 246, 62, 32));
  for (const [x, y, h] of [[36, 270, 80], [346, 262, 96], [372, 268, 70], [60, 274, 48]]) g.append(deodar(x, y, h, '#0e1326'));
  g.append(ground(random, [282, 276, 286, 278], '#0d0f22'));
}

/* ---------- village life ---------- */

function weave(g, random) {
  // Bands from Kinnauri and Kullu shawls.
  const palette = ['#e9a13b', '#c8323a', '#2f6b53', '#f2e6cd', '#3f8397', '#9b2d4f'];
  const offset = Math.floor(random() * palette.length);
  const pick = (i) => palette[(i + offset) % palette.length];
  g.append(rect(-800, -800, 2000, 1900, { fill: '#241417' }));
  const bands = [[-70, 40, 'step'], [-18, 22, 'dots'], [18, 26, 'teeth'], [50, 58, 'diamond'], [114, 14, 'dots'], [134, 70, 'step'],
    [210, 14, 'dots'], [230, 34, 'zigzag'], [270, 16, 'teeth'], [300, 50, 'diamond'], [360, 26, 'zigzag']];
  bands.forEach(([y, h, kind], b) => {
    g.append(rect(-300, y - 3, 1000, 1.5, { fill: '#f2e6cd', opacity: 0.5 }), rect(-300, y + h + 1.5, 1000, 1.5, { fill: '#f2e6cd', opacity: 0.5 }));
    if (kind === 'teeth') {
      for (let x = -200, i = 0; x < 600; x += h, i++) g.append(path(`M${x} ${y + h}L${f(x + h / 2)} ${y}L${x + h} ${y + h}Z`, { fill: pick(b + (i % 2)) }));
    } else if (kind === 'dots') {
      for (let x = -200, i = 0; x < 600; x += 16, i++) g.append(path(`M${x + 8} ${f(y + h / 2 - 4)}l4 4-4 4-4-4z`, { fill: pick(b + (i % 3)) }));
    } else if (kind === 'zigzag') {
      for (let row = 0; row < 3; row++) {
        let d = '';
        for (let x = -200, i = 0; x <= 600; x += 20, i++) d += `${i ? 'L' : 'M'}${x} ${f(y + row * (h / 3) + (i % 2 ? 10 : 0))}`;
        g.append(path(d, stroke(pick(b + row), 5, { 'stroke-linecap': 'butt' })));
      }
    } else {
      for (let c = 200 - h * Math.ceil(400 / h), i = 0; c < 600; c += h, i++) {
        const m = y + h / 2;
        if (kind === 'diamond') {
          for (let k = 3; k >= 1; k--) {
            const r = (h / 2) * (k / 3);
            g.append(path(`M${f(c)} ${f(m - r)}L${f(c + r)} ${f(m)}L${f(c)} ${f(m + r)}L${f(c - r)} ${f(m)}Z`, { fill: pick(b + k + (i % 2)) }));
          }
        } else {
          const u = h / 10;
          g.append(path(`M${f(c - u)} ${f(m - 5 * u)}h${f(2 * u)}v${f(2 * u)}h${f(2 * u)}v${f(2 * u)}h${f(2 * u)}v${f(2 * u)}h${f(-2 * u)}v${f(2 * u)}h${f(-2 * u)}v${f(2 * u)}h${f(-2 * u)}v${f(-2 * u)}h${f(-2 * u)}v${f(-2 * u)}h${f(-2 * u)}v${f(-2 * u)}h${f(2 * u)}v${f(-2 * u)}h${f(2 * u)}z`, { fill: pick(b + (i % 3)) }),
            rect(f(c - u), f(m - u), f(2 * u), f(2 * u), { fill: '#f2e6cd' }));
        }
      }
    }
  });
}

function hearth(g, random) {
  // The pahadi kitchen: a clay chulha, maize drying in the rafters.
  backdrop(g, [[0, '#2a1710'], [1, '#4a2a18']]);
  halo(g, 200, 200, 190, '#ff8c2a', 0.45);
  g.append(rect(-200, 34, 800, 10, { fill: '#5c3820' }));
  for (let x = 40; x < 380; x += 34 + random() * 14) {
    if (x > 150 && x < 250) continue;
    g.append(path(`M${f(x)} 44v14`, stroke('#c9a35e', 1.4)),
      group({ transform: `translate(${f(x)} 58) rotate(${f((random() - 0.5) * 16)})` },
        path('M-9 0C-12 26-8 46 0 54C8 46 12 26 9 0Z', { fill: '#e6a836' }),
        range(5, (i) => path(`M-7 ${8 + i * 8}h14`, stroke('#b4761c', 1))),
        path('M-9 0C-20 10-22 28-16 34C-12 20-8 10-4 4zM9 0C20 10 22 28 16 34C12 20 8 10 4 4z', { fill: '#9a9a4a' })));
  }
  g.append(path('M108 262V202C108 186 122 176 140 176H260C278 176 292 186 292 202V262Z', { fill: '#8a4f32', stroke: '#c98a5a', 'stroke-width': 2 }),
    path('M164 262v-32a36 36 0 0 1 72 0v32z', { fill: '#1b0c07' }), flame(196, 262, 0.55),
    path('M150 176C136 156 140 130 170 122H230C260 130 264 156 250 176Z', { fill: '#3a2a24', stroke: '#a97c57', 'stroke-width': 1.6 }),
    ellipse(200, 122, 32, 7, { fill: '#59443a', stroke: '#c9a27e' }),
    path('M186 108c-12-14 12-22 0-38M214 108c12-14-12-22 0-38', stroke(CREAM, 2, { opacity: 0.4 })),
    ellipse(70, 262, 46, 13, { fill: '#c58b2f', stroke: '#ffdf9b' }), ellipse(60, 258, 20, 7, { fill: '#e8c382' }), ellipse(86, 260, 16, 6, { fill: '#5f7d35' }),
    path('M318 262c-6-20 4-38 22-38s28 18 22 38z', { fill: '#b87333', stroke: '#ffdf9b' }), ellipse(340, 224, 13, 4, { fill: '#3a2012' }),
    rect(-200, 262, 800, 600, { fill: '#2c180f' }));
}

function flock(g, random) {
  // Gaddi shepherds moving their flock between the pastures.
  backdrop(g, [[0, '#2b4f7e'], [0.7, '#86a9c4'], [1, '#e8c9a0']]);
  g.append(cloud(30, 26, 0.9, CREAM, 0.6), cloud(280, 44, 0.7, CREAM, 0.5));
  g.append(snowRange(random, [[-60, 170], [60, 90], [130, 150], [230, 76], [320, 154], [372, 112], [460, 176]], { fill: '#f6f4f7', shade: '#90a1c2', sunX: 0 }));
  g.append(ground(random, [168, 156, 182, 164, 178], '#4e7357'), ground(random, [214, 232, 210, 224, 206], '#3d5f45'), ground(random, [276, 262, 272, 260, 280], '#2d4a35'));
  const sheep = (x, y, k) => group({ transform: `translate(${f(x)} ${f(y)}) scale(${f(k)})` },
    path('M-7 6v9M-2 7v9M5 7v9M9 6v9', stroke('#2a1f22', 2)),
    path('M-12 0c-4-8 4-12 8-9c2-5 10-5 12 0c6-2 10 4 6 9c3 6-4 10-9 7c-3 4-10 4-12 0c-6 2-9-3-5-7z', { fill: '#f2eee6' }),
    circle(13, -3, 5, { fill: random() < 0.25 ? '#6b4a33' : '#2a1f22' }));
  const rows = [[186, 0.62, 9], [214, 0.82, 8], [248, 1.04, 7]];
  for (const [y, k, n] of rows) {
    for (let i = 0; i < n; i++) g.append(sheep(40 + (i + random() * 0.7) * (330 / n), y + (random() - 0.5) * 14, k));
  }
  g.append(circle(338, 176, 7, { fill: '#241a1c' }), path('M326 232l6-46q6-8 12 0l8 46z', { fill: '#efe3cc' }), path('M330 188q8 6 16 0', stroke('#7a3b21', 5)), path('M356 172l-4 62', stroke('#6b4a33', 3)));
}

function grove(g, random) {
  // Dev van: the forest given to the deity, where no axe goes.
  backdrop(g, [[0, '#0d2420'], [1, '#1c4034']]);
  halo(g, 236, 60, 180, '#e8f7b8', 0.35);
  g.append(path('M214-20L168 300H288L258-20Z', { fill: '#eaf7c0', opacity: 0.08 }), path('M232-20L232 300H268L248-20Z', { fill: '#eaf7c0', opacity: 0.08 }));
  for (const [y, color, h] of [[190, '#2e5a48', 130], [232, '#1f4436', 170], [300, '#0f2b22', 230]]) {
    for (let x = -20; x < 430; x += 26 + random() * 18) {
      if (y === 300 && x > 130 && x < 270) continue;
      g.append(deodar(x, y + random() * 16, h * (0.6 + random() * 0.45), color));
    }
    g.append(ground(random, [y, y - 8, y + 6, y - 4, y + 4], color));
  }
  g.append(ellipse(200, 270, 62, 12, { fill: '#071812' }),
    path('M178 268C174 236 186 216 202 214S228 236 224 268Z', { fill: '#6d6f78', stroke: '#9ea1ab' }),
    path('M196 232h12', stroke(RED, 4)), path('M202 236v10', stroke(SAFFRON, 3)),
    path('M236 268V196', stroke('#b08a5a', 2)), path('M236 196l28 8-28 10z', { fill: RED }), diya(166, 270, 0.7));
  for (let i = 0; i < 30; i++) g.append(circle(150 + random() * 150, 60 + random() * 190, 0.6 + random() * 1.4, { fill: '#f2ffd0', opacity: f(random() * 0.8) }));
}

function naula(g, random) {
  // Naula and dhara: the stone springs that keep a village alive.
  backdrop(g, [[0, '#14303c'], [1, '#22505a']]);
  halo(g, 200, 110, 160, '#9fe0e6', 0.25);
  g.append(rect(96, 92, 208, 150, { fill: '#59606c', stroke: '#8d95a3' }));
  for (let y = 100; y < 240; y += 20) {
    for (let x = 96 + ((y / 20) % 2) * 14; x < 300; x += 32) g.append(rect(x, y, 28, 16, { fill: random() < 0.5 ? '#656c79' : '#515764', opacity: 0.9 }));
  }
  g.append(path('M76 96L200 38L324 96Z', { fill: '#3f4453', stroke: '#9aa2b4', 'stroke-width': 2 }),
    path('M118 100v142M150 100v142M250 100v142M282 100v142', stroke('#3b404c', 8)),
    path('M164 242v-78a36 36 0 0 1 72 0v78z', { fill: '#1a232e' }),
    path('M164 164a36 36 0 0 1 72 0', stroke('#c9d3e3', 2)),
    path('M192 180h16l-3 14h-10z', { fill: '#a9b0bf' }),
    path('M200 194C200 208 197 228 196 248', stroke('#bfeaf0', 5)), path('M203 196C204 214 206 232 208 250', stroke('#e8fbff', 1.6)));
  g.append(rect(120, 244, 160, 14, { fill: '#6d7481' }), rect(104, 258, 192, 14, { fill: '#5a616d' }),
    ellipse(200, 250, 66, 9, { fill: '#2e7d93' }));
  for (let i = 1; i <= 3; i++) g.append(ellipse(200, 250, i * 18, i * 2.4, stroke('#c6eef4', 1, { opacity: f(0.8 - i * 0.2) })));
  g.append(ground(random, [278, 270, 282, 272], '#0f2a26'));
  const fern = (x, y, flip) => many(9, (i) => path(`M${x} ${y}q${flip * (8 + i * 4)} ${-30 - i * 3} ${flip * (22 + i * 8)} ${-24 + i * 6}`, stroke(i % 2 ? '#5f9a5a' : '#3f7a4a', 2)));
  g.append(fern(62, 270, -1), fern(62, 272, 1), fern(340, 270, -1), fern(340, 272, 1));
}

function caravan(g, random) {
  // Shauka traders once crossed the high passes with yak and sheep.
  backdrop(g, [[0, '#1d2450'], [0.7, '#86506e'], [1, '#eaa56a']]);
  g.append(snowRange(random, [[-60, 196], [30, 84], [118, 172], [200, 186], [292, 66], [356, 150], [460, 190]], { fill: '#f4e8ee', shade: '#85769f', sunX: 200 }));
  g.append(ground(random, [198, 218, 230, 220, 200], '#4a3a58'), ground(random, [262, 250, 246, 252, 266], '#221b36'));
  const yak = (x, y, k) => group({ transform: `translate(${x} ${y}) scale(${k})`, fill: '#120e1f' },
    path('M-30 4C-32-18-10-24 4-20C16-30 30-22 30-10L40-12C50-10 50 6 40 8L32 4V22H26L22 8H-14L-18 22H-24V6Z'),
    path('M36-10c2-12 12-14 16-8M42-12c-6-8-14-6-14 0', stroke('#120e1f', 2.4)),
    path('M-30 2c-8 4-8 16-4 20c0-8 4-12 8-14z'),
    path('M-18-22H12V-8H-18Z', { fill: '#b0503a' }), path('M-18-16H12', stroke(GOLD, 2)));
  g.append(yak(98, 236, 1.1), yak(196, 238, 0.95), yak(282, 236, 0.82));
  g.append(path('M344 232l4-34q5-7 10 0l6 34z', { fill: '#120e1f' }), circle(353, 192, 6, { fill: '#120e1f' }), path('M366 184l-4 50', stroke('#8a6a4a', 2.4)));
  pennants(g, -10, 70, 180, 108, 34);
  pennants(g, 214, 110, 420, 60, 28);
}

/* ---------- tapas ---------- */

function dhuni(g, random) {
  // The dhuni and a quiet yantra: the sadhu's hearth.
  backdrop(g, [[0, '#151019'], [1, '#2b1512']]);
  const yantra = group({ transform: 'translate(200 138)', opacity: 0.32 },
    circle(0, 0, 118, stroke('#d9a45a', 1)), circle(0, 0, 106, stroke('#d9a45a', 1)),
    path('M0-100L87 50H-87ZM0 100L-87-50H87ZM0-66L57 33H-57ZM0 66L-57-33H57Z', stroke('#d9a45a', 1)),
    range(16, (i) => path('M0-106C10-114 8-126 0-132C-8-126-10-114 0-106Z', { ...stroke('#d9a45a', 1), transform: `rotate(${i * 22.5})` })));
  g.append(yantra);
  halo(g, 200, 212, 140, '#f7931e', 0.62);
  g.append(flame(194, 236, 1.2), logs(200, 240));
  for (let i = 0; i < 3; i++) {
    const x = 196 + i * 8 + random() * 6;
    g.append(path(`M${f(x)} 96C${f(x - 24)} 74 ${f(x + 24)} 60 ${f(x)} 38C${f(x - 18)} 22 ${f(x + 6)} 12 ${f(x + 2)} 0`, stroke('#c9d3e3', 1.6, { opacity: f(0.34 - i * 0.08) })));
  }
  for (let i = 0; i < 20; i++) g.append(circle(150 + random() * 100, 60 + random() * 150, 0.6 + random() * 1.5, { fill: '#ffc078', opacity: f(random()) }));
}

function stillness(g, random) {
  // Maun: a seated figure, a still lake, the moon twice.
  backdrop(g, [[0, '#080d24'], [0.62, '#243259'], [0.63, '#162446'], [1, '#0a1026']]);
  stars(g, random, 90, 170);
  halo(g, 272, 76, 86, '#dfe6ff', 0.4);
  g.append(circle(272, 76, 30, { fill: '#f4efdc' }));
  g.append(snowRange(random, [[-60, 188], [50, 130], [120, 176], [200, 112], [292, 182], [352, 146], [460, 188]], { base: 189, fill: '#aeb9da', shade: '#56628c', sunX: 420 }));
  for (let i = 0; i < 9; i++) g.append(rect(248 + random() * 12, 200 + i * 9, 48 - i * 3.4, 2, { fill: '#f4efdc', opacity: f(0.55 - i * 0.05) }));
  for (let i = 0; i < 16; i++) g.append(path(`M${f(random() * 400)} ${f(196 + random() * 90)}h${f(16 + random() * 30)}`, stroke('#9fb3dd', 1, { opacity: f(0.2 + random() * 0.3) })));
  g.append(path('M46 300C60 250 96 234 132 236S204 252 214 300Z', { fill: '#05081a' }),
    circle(132, 176, 11, { fill: '#05081a' }), path('M126 166q6-10 12 0', { fill: '#05081a' }),
    path('M132 186C116 188 112 204 110 216C106 228 92 230 92 238C106 246 158 246 172 238C172 230 158 228 154 216C152 204 148 188 132 186Z', { fill: '#05081a' }));
}

function parikrama(g, random) {
  // Walking a full circle around what is held sacred.
  backdrop(g, [[0, '#172048'], [1, '#6a4a6a']]);
  stars(g, random, 50, 110);
  g.append(ground(random, [196, 186, 204, 190], '#2c2a4e'));
  g.append(snowRange(random, [[60, 240], [130, 150], [164, 128], [200, 58], [236, 124], [270, 150], [340, 240]], { base: 240, fill: '#f2eef4', shade: '#8b86ad', sunX: 420 }));
  g.append(ground(random, [228, 214, 222, 212, 230], '#2c2a4e'));
  g.append(ellipse(200, 216, 160, 46, stroke(GOLD, 1, { opacity: 0.35 })));
  for (let i = 0; i < 30; i++) {
    const a = (i / 30) * Math.PI * 2;
    const x = 200 + Math.cos(a) * 160;
    const y = 216 + Math.sin(a) * 46;
    const near = 0.55 + (Math.sin(a) + 1) * 0.35;
    const heading = (Math.atan2(Math.cos(a) * 46, -Math.sin(a) * 160) * 180) / Math.PI;
    g.append(group({ transform: `translate(${f(x)} ${f(y + (i % 2 ? 5 : -5) * near)}) rotate(${f(heading + 90)}) scale(${f(near)})` },
      ellipse(0, 1, 3.6, 7, { fill: CREAM, opacity: 0.85 }), circle(0, -9, 2.2, { fill: CREAM, opacity: 0.85 })));
  }
  g.append(ground(random, [282, 274, 286, 276], '#15132c'));
  g.append(path('M56 214v-44', stroke('#b08a5a', 2)), path('M56 170l24 7-24 8z', { fill: SAFFRON }), diya(344, 224, 0.8));
}

function footsteps(g, random) {
  // Padyatra: the yatra on foot, with staff and water pot.
  backdrop(g, [[0, '#22325c'], [0.6, '#b3707a'], [1, '#f2b176']]);
  g.append(circle(286, 112, 28, { fill: '#ffe2a6' }));
  g.append(snowRange(random, [[-60, 178], [40, 112], [108, 158], [176, 96], [250, 166], [330, 132], [460, 180]], { fill: '#f7ecee', shade: '#8f83ad', sunX: 290 }));
  g.append(ground(random, [172, 188, 166, 184, 170], '#57557a'), ground(random, [206, 214, 224, 204, 214], '#37385a'), ground(random, [258, 270, 262, 250, 246], '#1d1f38'));
  const trail = 'M170 306C190 268 260 262 250 236S168 220 186 200S262 188 254 172';
  g.append(path(trail, stroke('#d9c7a3', 12, { opacity: 0.3 })), path(trail, stroke(CREAM, 4, { 'stroke-dasharray': '1 13' })));
  g.append(path('M92 290L120 138', stroke('#a87b4f', 6)), path('M120 138q2-16 16-10', stroke('#a87b4f', 6)),
    path('M118 166h8', stroke(SAFFRON, 14)),
    path('M58 288c-8-18-4-38 10-46c-2-6 2-10 10-10s12 4 10 10c14 8 18 28 10 46z', { fill: '#b87333', stroke: '#ffdf9b', 'stroke-width': 1.4 }),
    path('M68 240c-14-24 34-24 20 0', stroke('#ffdf9b', 3)), path('M60 266h36', stroke('#8a5a14', 2)));
}

function sadhuStillLife(g, random) {
  // In the company of sadhus: kamandal, rudraksha mala and chimta by the fire.
  backdrop(g, [[0, '#120f22'], [1, '#3a1d18']]);
  stars(g, random, 40, 90);
  halo(g, 250, 210, 170, SAFFRON, 0.55);
  g.append(rect(-200, 252, 800, 600, { fill: '#2a1712' }), path('M20 252h360l24 30H-4z', { fill: '#b5561f' }), path('M30 262h340', stroke(GOLD, 1.4, { 'stroke-dasharray': '6 5' })));
  g.append(path('M80 252c-22-22-24-62 6-78l-4-14h56l-4 14c30 16 28 56 6 78z', { fill: '#5a3a26', stroke: '#c99a5a', 'stroke-width': 2 }),
    ellipse(110, 160, 28, 6, { fill: '#2a1710', stroke: '#c99a5a' }), path('M84 160C80 118 140 118 136 160', stroke('#c99a5a', 4)),
    path('M142 200c18-6 28-18 32-34', stroke('#5a3a26', 9)), path('M66 214h88', stroke('#c99a5a', 2)));
  const beads = group({ transform: 'translate(236 228)' });
  for (let i = 0; i < 46; i++) {
    const a = (i / 46) * Math.PI * 2;
    beads.append(circle(Math.cos(a) * 58 + Math.sin(a * 3) * 4, Math.sin(a) * 17, 4.6, { fill: '#7a3b21', stroke: '#c47a4a', 'stroke-width': 0.8 }));
  }
  beads.append(circle(0, 21, 7.5, { fill: '#8a4426', stroke: GOLD }), path('M0 28v16M0 30l-6 14M0 30l6 14', stroke(RED, 2.4)));
  g.append(beads, flame(316, 252, 0.8), logs(322, 254));
  g.append(path('M184 90L150 244M196 92L176 246', stroke('#a9b0bf', 4)), circle(192, 80, 12, stroke('#a9b0bf', 4)));
}

/* ---------- yatra ---------- */

function contours(g, random) {
  // Contour lines of a mountain and the path up to its dhwaja.
  backdrop(g, [[0, '#123646'], [1, '#0d1b2c']]);
  const sx = 240 + random() * 20;
  const sy = 96 + random() * 14;
  const wobble = range(12, () => 0.75 + random() * 0.5);
  for (let k = 1; k <= 14; k++) {
    let d = '';
    for (let i = 0; i <= 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const r = k * 19 * (wobble[i % 12] * 0.6 + 0.4 + Math.sin(a * 3 + k) * 0.04);
      const x = sx + Math.cos(a) * r * 1.35;
      const y = sy + Math.sin(a) * r;
      if (i === 0) d = `M${f(x)} ${f(y)}`;
      else {
        const mid = ((i - 0.5) / 12) * Math.PI * 2;
        const mr = k * 19 * (wobble[(i - 1) % 12] * 0.3 + wobble[i % 12] * 0.3 + 0.4);
        d += `Q${f(sx + Math.cos(mid) * mr * 1.42)} ${f(sy + Math.sin(mid) * mr * 1.05)} ${f(x)} ${f(y)}`;
      }
    }
    g.append(path(`${d}Z`, stroke('#8fd3d8', k % 4 === 0 ? 1.6 : 0.9, { opacity: f(Math.max(0.08, 0.52 - k * 0.033)) })));
  }
  g.append(path(`M34 290C80 250 60 226 108 214S150 190 140 168S188 150 196 132S${f(sx - 26)} ${f(sy + 30)} ${f(sx)} ${f(sy + 4)}`, stroke('#f6e7c4', 3, { 'stroke-dasharray': '2 10' })));
  g.append(path(`M${f(sx)} ${f(sy + 4)}v-44`, stroke('#f6e7c4', 2.4)), path(`M${f(sx + 1)} ${f(sy - 40)}l32 9-32 10z`, { fill: SAFFRON }), circle(sx, sy + 4, 5, { fill: '#f6c15b' }));
  for (const [x, y] of [[34, 290], [108, 214], [196, 132]]) g.append(circle(x, y, 4.5, { fill: '#f6e7c4' }), circle(x, y, 9, stroke('#f6e7c4', 1, { opacity: 0.4 })));
}

function doorway(g, random) {
  // The way of darshan: a threshold, a bell, a lamp. The sanctum is never pictured.
  backdrop(g, [[0, '#2a1c3c'], [1, '#3d1e24']]);
  halo(g, 200, 170, 180, '#f6b14a', 0.3);
  g.append(rect(92, 56, 216, 232, { fill: '#59483f', stroke: '#a78a70', 'stroke-width': 2 }),
    path('M118 288V126C118 92 156 70 200 66C244 70 282 92 282 126V288Z', { fill: '#3a2419', stroke: GOLD, 'stroke-width': 2 }),
    path('M200 68V288', stroke(GOLD, 2)));
  for (const x of [129, 209]) {
    for (let y = 130; y < 270; y += 46) g.append(rect(x, y, 62, 38, stroke('#c99a5a', 1.4)), flower(x + 31, y + 19, 7, '#8a5a34', GOLD));
  }
  g.append(circle(190, 210, 6, stroke(GOLD, 2.4)), circle(210, 210, 6, stroke(GOLD, 2.4)));
  for (let i = 0; i <= 18; i++) {
    const t = i / 18;
    const x = (1 - t) ** 2 * 98 + 2 * (1 - t) * t * 200 + t ** 2 * 302;
    const y = (1 - t) ** 2 * 62 + 2 * (1 - t) * t * 128 + t ** 2 * 62;
    g.append(flower(x, y, 7.4, i % 2 ? '#f59a23' : '#f6cf3c', '#a5521a', random() * 72));
    if (i % 3 === 0) g.append(path(`M${f(x)} ${f(y + 6)}q-6 12 0 20q6-8 0-20`, { fill: '#4f8a4a' }));
  }
  g.append(path('M200 26v38', stroke('#c9a35e', 2)), group({ transform: 'translate(200 72)' },
    path('M-18 30C-16 8-12-6 0-6S16 8 18 30L23 38H-23Z', { fill: '#c58b2f', stroke: '#ffdf9b', 'stroke-width': 1.4 }), path('M-15 22H15', stroke('#8a5a14', 1.6)), circle(0, 44, 5, { fill: '#c58b2f' })));
  g.append(rect(74, 288, 252, 14, { fill: '#6b594d' }), diya(100, 288, 1), diya(300, 288, 1), rect(-200, 302, 800, 500, { fill: '#2a1a20' }));
}

function cairn(g, random) {
  // What pilgrims keep and leave: stacked stones, pennants, and the mountain left clean.
  backdrop(g, [[0, '#1f3a66'], [0.75, '#7fa0c2'], [1, '#dcc9b4']]);
  g.append(cloud(34, 40, 0.8, CREAM, 0.55));
  g.append(snowRange(random, [[-60, 224], [40, 150], [110, 206], [214, 74], [290, 172], [348, 134], [460, 214]], { fill: '#f8f6fa', shade: '#8d9dc0', sunX: 0 }));
  g.append(ground(random, [236, 226, 244, 230], '#56616b'), ground(random, [274, 266, 278, 270], '#333b45'));
  let y = 274;
  for (const [w, h] of [[84, 24], [68, 20], [54, 20], [42, 16], [30, 15], [20, 13]]) {
    const x = 290 + (random() - 0.5) * 9;
    y -= h;
    g.append(path(`M${f(x - w / 2)} ${f(y + h * 0.6)}C${f(x - w / 2)} ${f(y - h * 0.1)} ${f(x - w / 4)} ${f(y)} ${f(x)} ${f(y)}S${f(x + w / 2)} ${f(y)} ${f(x + w / 2)} ${f(y + h * 0.5)}S${f(x + w / 4)} ${f(y + h)} ${f(x)} ${f(y + h)}S${f(x - w / 2)} ${f(y + h)} ${f(x - w / 2)} ${f(y + h * 0.6)}Z`,
      { fill: random() < 0.5 ? '#8b8f9a' : '#777b87', stroke: '#b9bdc8', 'stroke-width': 1 }));
  }
  g.append(path('M290 166V112', stroke('#a87b4f', 3)), path('M291 112l30 9-30 10z', { fill: SAFFRON }));
  pennants(g, 30, 130, 288, 128, 46, 16);
  g.append(path('M66 292L98 170', stroke('#a87b4f', 6)));
}

function sangam(g, random) {
  // Two rivers of different colour become one.
  backdrop(g, [[0, '#1c2c4c'], [1, '#2c3f4a']]);
  g.append(snowRange(random, [[-60, 128], [50, 58], [120, 104], [200, 44], [284, 108], [356, 66], [460, 130]], { fill: '#e8eaf2', shade: '#8793b4', sunX: 0 }));
  g.append(ground(random, [108, 96, 118, 100, 114], '#27453c'));
  g.append(path('M-40 116C60 128 130 154 184 196L198 226C176 232 150 222 128 206C80 170 22 160-60 158Z', { fill: '#3f8f86' }),
    path('M440 112C340 128 272 154 220 196L198 226C222 232 250 220 270 206C318 172 372 160 460 158Z', { fill: '#8a8f86' }),
    path('M184 196L220 196C236 236 270 268 320 320H80C130 268 168 236 184 196Z', { fill: '#4f8b8c' }),
    path('M184 196L200 214L198 226Z', { fill: '#3f8f86' }), path('M220 196L200 214L198 226Z', { fill: '#8a8f86' }));
  for (let i = 0; i < 40; i++) {
    const t = random();
    const x = i % 2 ? -20 + t * 200 : 420 - t * 200;
    const y = 140 + t * t * 66 + random() * 14;
    g.append(path(`M${f(x)} ${f(y)}q9-4 18 0`, stroke('#e2f3f3', 1.2, { opacity: f(0.25 + random() * 0.4) })));
  }
  for (let i = 0; i < 24; i++) g.append(path(`M${f(176 - i * 3 + random() * (60 + i * 6))} ${f(206 + i * 4)}q10-4 20 0`, stroke('#e2f3f3', 1.2, { opacity: f(0.2 + random() * 0.4) })));
  g.append(path('M-60 160C40 168 120 196 160 232C130 270 80 292-60 300Z', { fill: '#23352f' }), path('M460 160C360 168 282 196 240 232C274 270 320 292 460 300Z', { fill: '#23352f' }),
    path('M140 222c-6-12 8-20 18-14s8 20-4 22zM248 216c8-12 26-8 26 4s-18 16-26-4z', { fill: '#5b5f6b' }));
  g.append(diya(196, 254, 0.9), diya(232, 278, 0.7), flower(172, 272, 8, '#f59a23', '#a5521a'), flower(214, 240, 6, '#f5a6bd', '#c4486a'), flower(188, 288, 6, '#f6cf3c', '#a5521a'));
}

function sacredLake(g, random) {
  // Manimahesh: the peak and its image in the still lake below.
  backdrop(g, [[0, '#0a1230'], [0.6, '#415089'], [0.61, '#22305c'], [1, '#0c1330']]);
  stars(g, random, 70, 120);
  g.append(crescent(78, 40, 22));
  const controls = [[-60, 182], [60, 140], [112, 160], [200, 46], [252, 108], [290, 100], [356, 160], [460, 182]];
  g.append(snowRange(rng(hash('manimahesh')), controls, { base: 183, fill: '#f4eef2', shade: '#8287b4', sunX: 420 }));
  g.append(group({ transform: 'matrix(1 0 0 -0.72 0 314.8)', opacity: 0.45 }, snowRange(rng(hash('manimahesh')), controls, { base: 183, fill: '#e7e2ee', shade: '#6d73a0', sunX: 420 })));
  g.append(path('M-60 183H460', stroke('#d9e0ff', 1, { opacity: 0.6 })));
  for (let i = 0; i < 30; i++) g.append(path(`M${f(random() * 420 - 10)} ${f(190 + random() * 80)}h${f(14 + random() * 40)}`, stroke('#aebbe6', 1.2, { opacity: f(0.2 + random() * 0.35) })));
  g.append(ground(random, [272, 262, 288, 266, 278], '#0a0f22'));
  g.append(path('M330 268V224', stroke('#b08a5a', 2)), path('M331 224l26 7-26 9z', { fill: SAFFRON }), diya(128, 262, 0.9), diya(168, 272, 0.65), diya(96, 276, 0.6));
}

/* ---------- katha ---------- */

function wedding(g, random) {
  // Triyuginarayan: the fire of a celestial wedding, kept burning.
  backdrop(g, [[0, '#2a1638'], [1, '#4c1e1e']]);
  halo(g, 200, 200, 190, SAFFRON, 0.5);
  g.append(path('M140 238h120l14 34H126z', { fill: '#7a3b21', stroke: GOLD, 'stroke-width': 2 }), path('M134 252h132M128 264h144', stroke(GOLD, 1.2)),
    rect(150, 224, 100, 16, { fill: '#5a2a18', stroke: GOLD }), flame(192, 224, 1.05));
  const garland = (cx, cy, color, heart, lean) => {
    const group_ = group({ transform: `translate(${cx} ${cy}) rotate(${lean})` });
    for (let i = 0; i < 30; i++) {
      const a = (i / 30) * Math.PI * 2;
      group_.append(flower(Math.cos(a) * 42, Math.sin(a) * 56, 7, color, heart, random() * 72));
    }
    return group_;
  };
  g.append(garland(98, 110, '#f59a23', '#a5521a', -14), garland(302, 110, '#e8516a', '#7d1830', 14));
  for (let i = 0; i < 26; i++) g.append(circle(160 + random() * 80, 40 + random() * 160, 0.8 + random() * 1.6, { fill: '#ffd08a', opacity: f(random()) }));
  g.append(ground(random, [278, 272, 282, 274], '#1a0d14'));
}

function bullStars(g, random) {
  // The five Kedars: Shiva as the bull who sank into the mountain.
  backdrop(g, [[0, '#070b20'], [1, '#2b2f5c']]);
  stars(g, random, 130, 190);
  const outline = [[92, 132], [104, 108], [128, 100], [150, 86], [172, 62], [196, 76], [214, 96], [258, 98], [296, 104], [312, 128], [306, 168], [290, 168], [286, 138], [250, 148], [188, 148], [180, 170], [164, 170], [160, 132], [128, 126], [104, 136], [92, 132]];
  g.append(path(outline.map(([x, y], i) => `${i ? 'L' : 'M'}${x} ${y}`).join(''), stroke('#c9d8ff', 1, { opacity: 0.55 })),
    path('M104 108C92 96 92 80 104 72M128 100C132 84 126 70 116 66M296 104C312 110 320 130 318 146', stroke('#c9d8ff', 1, { opacity: 0.55 })));
  for (const [x, y] of outline) g.append(circle(x, y, 2.6, { fill: '#fff6d8' }), circle(x, y, 6, { fill: '#fff6d8', opacity: 0.14 }));
  for (const [x, y] of [[104, 72], [116, 66], [318, 146], [112, 114]]) g.append(circle(x, y, 2.2, { fill: '#fff6d8' }));
  g.append(snowRange(random, [[-60, 258], [24, 214], [52, 236], [100, 196], [142, 238], [200, 184], [254, 236], [300, 198], [346, 232], [382, 212], [460, 260]], { fill: '#e9ecf8', shade: '#6f77a6', sunX: 420 }));
  g.append(ground(random, [262, 254, 270, 256, 266], '#141735'));
}

function radiance(g, random) {
  // Uma Haimavati, the radiance that taught the devas in the Kena Upanishad.
  backdrop(g, [[0, '#1a1740'], [0.65, '#8a4a70'], [1, '#f2a96a']]);
  halo(g, 200, 92, 170, '#ffe6a3', 0.85);
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    const r2 = i % 3 === 0 ? 150 : 104 + random() * 20;
    g.append(path(`M${f(200 + Math.cos(a) * 34)} ${f(92 + Math.sin(a) * 34)}L${f(200 + Math.cos(a) * r2)} ${f(92 + Math.sin(a) * r2)}`, stroke('#fff1c4', i % 3 === 0 ? 1.4 : 0.8, { opacity: 0.45 })));
  }
  g.append(circle(200, 92, 22, { fill: '#fff5d6' }), circle(200, 92, 36, stroke('#fff1c4', 1, { opacity: 0.6 })), circle(200, 92, 52, stroke('#fff1c4', 0.8, { opacity: 0.35 })));
  g.append(snowRange(random, [[-60, 246], [40, 196], [96, 224], [200, 134], [300, 222], [362, 188], [460, 250]], { fill: '#fdf2ea', shade: '#9b83ab', sunX: 200 }));
  g.append(ground(random, [246, 236, 256, 238, 250], '#4b3560'), ground(random, [276, 268, 282, 270], '#1f1638'));
}

function cloudsAndCrescent(g, random) {
  // A Pahari evening sky where stories are told.
  backdrop(g, [[0, '#1f1c45'], [0.55, '#5a2e5a'], [1, '#c8654a']]);
  stars(g, random, 50, 140);
  g.append(crescent(304, 60, 32));
  g.append(cloud(24, 40 + random() * 20, 1.25, '#fbe3c0'), cloud(210, 120 + random() * 20, 1, '#f7c6b0', 0.8), cloud(64, 150, 0.7, '#fbe3c0', 0.7));
  g.append(snowRange(random, [[-60, 236], [58, 196], [96, 214], [150, 170], [210, 222], [268, 184], [322, 214], [366, 190], [460, 214]], { fill: '#f3d9c2', shade: '#6b4a72', sunX: 420 }));
  g.append(ground(random, [262, 244, 268, 236, 254], '#1d1532'));
  for (let i = 0; i < 9; i++) g.append(deodar(18 + i * 46 + random() * 20, 282 + random() * 10, 30 + random() * 22, '#100c22'));
}

/* ---------- choosing a painting ---------- */

const BY_ID = {
  'devta-parampara': chhatra, 'devta-doli': doli, 'golu-devta': bells, 'mahasu-devta': pagoda, 'jamlu-malana': village,
  'phool-dei': threshold, 'kumaoni-holi': gulal, 'igas-budhi-diwali': bhailo, harela: sprouts, 'ghee-sankranti': ghee,
  uttarayani: ghughute, nandashtami: brahmaKamal, 'nanda-raj-jat': rajJat, 'kullu-dussehra': rath,
  'mandi-shivratri': devtaGathering, 'bagwal-devidhura': bagwal,
  jagar: hurka, 'dhol-damau': dholDamau, 'pandav-nritya': pandavArms, ramman: mayur,
  'pahadi-rasoi': hearth, 'gaddi-ways': flock, 'dev-van': grove, 'naula-dhara': naula, 'village-ways': village,
  'pahadi-dress': weave, 'shauka-ways': caravan,
  dhuni, maun: stillness, parikrama, padyatra: footsteps, 'sadhu-sang': sadhuStillLife,
  'darshan-maryada': doorway, 'yatra-ways': cairn, 'sangam-snan': sangam, 'manimahesh-yatra': sacredLake,
  'triyuginarayan-katha': wedding, 'panch-kedar-katha': bullStars, 'uma-haimavati': radiance,
};

// For customs added later: match by what their id mentions, then fall back to the group.
const BY_WORD = [
  [/doli|palki|rath/, doli], [/bell|golu/, bells], [/holi/, gulal], [/diwali|deepawali|igas|bagwal/, bhailo], [/nanda/, brahmaKamal],
  [/sankranti|parv|chowk/, aipanStar], [/lakshmi|navratri|dussehra/, paduka], [/yak|trade|bhotiya/, caravan], [/sheep|shepherd|bugyal/, flock],
  [/lake|taal|tal\b/, sacredLake], [/sangam|snan|river|ganga/, sangam], [/temple|mandir/, pagoda], [/village|gaon|ghar/, village],
  [/food|rasoi|bhojan/, hearth], [/forest|van\b|tree/, grove], [/water|spring|naula/, naula], [/maun|dhyan|meditat/, stillness],
  [/walk|padyatra|trek/, footsteps], [/parikrama/, parikrama], [/wedding|vivah|shaadi/, wedding],
];

const BY_GROUP = {
  devta: [chhatra, doli, bells], parv: [aipanLotus, aipanStar, paduka], jagar: [hurka, dholDamau],
  jeevan: [weave, village, hearth], tapas: [dhuni, stillness, footsteps], yatra: [contours, cairn], katha: [cloudsAndCrescent, radiance],
};

function painterFor(groupKey, id) {
  if (BY_ID[id]) return BY_ID[id];
  const word = BY_WORD.find(([pattern]) => pattern.test(id));
  if (word) return word[1];
  const list = BY_GROUP[groupKey] || BY_GROUP.katha;
  return list[hash(id) % list.length];
}

/** The painting for a custom as an SVG element; `fit` 'meet' shows it whole inside tall panels. */
export function patternArt(groupKey, id = groupKey, fit = 'slice') {
  const viewBox = fit === 'meet' ? '0 20 400 360' : '0 0 400 300'; // 'meet' leaves room below for the title
  const svg = s('svg', { viewBox, preserveAspectRatio: `xMidYMid ${fit}`, 'aria-hidden': 'true', class: `lok-art lok-art-${groupKey}` });
  const layer = group({});
  painterFor(groupKey, id)(layer, rng(hash(id)));
  svg.append(layer);
  return svg;
}
