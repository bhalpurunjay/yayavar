// The barahmasa painting: one continuous Pahari landscape whose season turns month by month, with a
// small scene of the hills' life in each. It is drawn for any rotation of the calendar.
import {
  s, rng, range, f, circle, ellipse, path, group, stroke, gradient, radial, nextId, cloud, deodar, jagged, polyline, crescent,
} from './lok-brush.js';
import { parasol, diya, flame, flower } from './lok-motifs.js';

const W = 360;
const H = 300;
const GOLD = '#f1c56a';
const CREAM = '#f6ead7';
const SAFFRON = '#f28a1f';
const RED = '#c8323a';

// Per calendar month: sky top and horizon, far rock, middle hills, terraces and their walls, snowline.
const YEAR = [
  ['#131a42', '#5d6a9e', '#565d88', '#31426a', '#b3bddc', '#7f8ab4', 212],
  ['#222459', '#b47d99', '#63567f', '#3a4468', '#a3a2c0', '#716d95', 196],
  ['#4262a2', '#efbfa6', '#736582', '#3f6450', '#7a9458', '#546f3d', 172],
  ['#5686c1', '#f5dab2', '#7d707c', '#3b6b4a', '#98a853', '#69843a', 156],
  ['#488cc8', '#e2ece3', '#857682', '#3a6947', '#b3a256', '#877636', 138],
  ['#3d85c0', '#f4e1b6', '#8a7a7e', '#436e47', '#97ab50', '#658338', 124],
  ['#323e5a', '#86a0a8', '#4f566d', '#295945', '#4b8647', '#316237', 122],
  ['#2b3753', '#a2b9ae', '#535b72', '#234f3e', '#579045', '#386b34', 122],
  ['#4466a6', '#efd19a', '#766980', '#4a6a41', '#c4a048', '#92722c', 130],
  ['#364e93', '#eea773', '#7a6484', '#696a3f', '#c6923d', '#946326', 148],
  ['#1e2150', '#c6725a', '#5d5075', '#48434f', '#7b553b', '#58392b', 172],
  ['#0e1538', '#47558b', '#4c5480', '#2b395d', '#8b96bf', '#626d9a', 204],
];
const [TOP, LOW, ROCK, HILL, FIELD, EDGE, SNOW] = [0, 1, 2, 3, 4, 5, 6];

/* ---------- small pieces ---------- */

const rect = (x, y, width, height, attrs) => s('rect', { x: f(x), y: f(y), width: f(width), height: f(height), ...attrs });

function glow(x, y, r, color, inner) {
  const id = nextId('glow');
  return group({}, s('defs', {}, radial(id, color, inner)), circle(x, y, r, { fill: `url(#${id})` }));
}

function house(x, y, w, h, { snow = false, lit = false } = {}) {
  const roof = `M${f(x - 7)} ${f(y - h)}L${f(x + w / 2)} ${f(y - h - h * 0.55)}L${f(x + w + 7)} ${f(y - h)}Z`;
  const windows = Math.max(2, Math.floor(w / 18));
  return group({},
    rect(x, y - h, w, h, { fill: '#5b3d33' }),
    path(roof, { fill: '#3b4058' }),
    snow ? path(`M${f(x - 7)} ${f(y - h)}L${f(x + w / 2)} ${f(y - h - h * 0.55)}L${f(x + w + 7)} ${f(y - h)}l-6-1q-8 5-16 0t-16 0-16 0-16 0z`, { fill: '#e9eefa' })
      : path(roof, stroke('#9aa3bb', 1)),
    path(`M${f(x)} ${f(y - h * 0.55)}h${f(w)}`, stroke('#a7764c', 2.5)),
    range(windows, (i) => rect(x + 5 + i * ((w - 10) / windows), y - h * 0.42, 7, h * 0.24, { fill: lit ? '#ffc86b' : '#2b1b17' })));
}

function person(x, y, k, cloth = '#1a1426', cap = null) {
  return group({ transform: `translate(${f(x)} ${f(y)}) scale(${f(k)})` },
    path('M-8 0C-7-12-5-23-3-25Q0-28 3-25C5-23 7-12 8 0Z', { fill: cloth }),
    circle(0, -31, 5, { fill: '#1a1426' }),
    cap ? path('M-5.6-33q5.6-7 11.2 0z', { fill: cap }) : null);
}

const seated = (x, y, k, cloth, flip = 1) => group({ transform: `translate(${f(x)} ${f(y)}) scale(${f(k * flip)} ${f(k)})` },
  path('M-13 0C-12-6-8-8-6-9C-6-17-3-21 0-21S6-17 6-9C9-7 14-5 15 0Z', { fill: cloth }),
  circle(0, -26, 5.2, { fill: '#1a1426' }),
  path('M2-12q6 2 9 4', stroke(cloth, 2.4)));

function sheep(x, y, k, dark) {
  return group({ transform: `translate(${f(x)} ${f(y)}) scale(${f(k)})` },
    path('M-7 5v8M-2 6v8M5 6v8M9 5v8', stroke('#2a1f22', 2)),
    path('M-12 0c-4-8 4-12 8-9c2-5 10-5 12 0c6-2 10 4 6 9c3 6-4 10-9 7c-3 4-10 4-12 0c-6 2-9-3-5-7z', { fill: '#efebe4' }),
    circle(13, -3, 4.6, { fill: dark ? '#6b4a33' : '#2a1f22' }));
}

function pennants(x1, y1, x2, y2, sag, n) {
  const colors = [SAFFRON, RED, GOLD, '#4f9b6a', '#5a86c8'];
  const g = group({}, path(`M${x1} ${y1}Q${(x1 + x2) / 2} ${Math.max(y1, y2) + sag} ${x2} ${y2}`, stroke(CREAM, 0.8, { opacity: 0.7 })));
  for (let i = 1; i < n; i++) {
    const t = i / n;
    const x = (1 - t) ** 2 * x1 + 2 * (1 - t) * t * ((x1 + x2) / 2) + t ** 2 * x2;
    const y = (1 - t) ** 2 * y1 + 2 * (1 - t) * t * (Math.max(y1, y2) + sag) + t ** 2 * y2;
    g.append(path(`M${f(x - 4)} ${f(y)}h8l-4 9z`, { fill: colors[i % colors.length] }));
  }
  return g;
}

/* ---------- a scene for each calendar month, drawn in a 360 x 300 cell ---------- */

const SCENES = [
  // Paush-Magh: Uttarayani, garlands of ghughute for the crows.
  (random) => {
    const g = group({}, house(24, 262, 56, 32, { snow: true, lit: true }), person(132, 272, 1, '#7a2b3a', '#e7b45a'));
    g.append(path('M142 244L150 204M292 270V206', stroke('#6b4a33', 3)), path('M150 206Q220 252 292 210', stroke('#f2dcae', 1.4)));
    for (let i = 1; i < 9; i++) {
      const t = i / 9;
      const x = (1 - t) ** 2 * 150 + 2 * (1 - t) * t * 220 + t ** 2 * 292;
      const y = (1 - t) ** 2 * 206 + 2 * (1 - t) * t * 252 + t ** 2 * 210;
      g.append(i % 3 === 0
        ? path(`M${f(x)} ${f(y + 3)}c-7 0-7-9 0-9s7 9 0 9s-7 9 0 9s7-9 0-9z`, stroke('#c7822f', 3.4))
        : circle(x, y + 7, i % 2 ? 6 : 4.6, { fill: '#e3a047', stroke: '#8a4f1e', 'stroke-width': 1 }));
    }
    for (const [x, y, k] of [[236, 180, 0.4], [270, 162, 0.3], [112, 188, 0.28]]) {
      g.append(group({ transform: `translate(${x} ${y}) scale(${k})`, fill: '#0e0f1f' },
        path('M0 0C14-4 24 0 30 8L48 6L36 16C34 24 24 28 12 26L-6 34L-2 22C-14 18-18 10-14 4Z'),
        path('M6 8C-2-16-24-22-44-18C-30-12-26 0-10 8Z')));
    }
    return g;
  },
  // Magh-Phalgun: Shivratri, the devtas walk to Mandi beneath their parasols.
  (random) => {
    const g = group({});
    [[86, 252, 0.62, '#8d2432'], [144, 262, 0.82, '#2f6b53'], [214, 256, 0.72, '#3f5a8c'], [270, 248, 0.56, '#8d2432']].forEach(([x, y, k, canopy]) => {
      g.append(parasol(x, y - 62 * k, k, canopy), person(x, y + 14, k * 1.15, '#1a1426', '#c8323a'));
    });
    for (let x = 60; x <= 300; x += 34) g.append(diya(x + random() * 8, 284, 0.42));
    return g;
  },
  // Phalgun-Chaitra: Phool Dei blossoms on the threshold, then Holi colour.
  (random) => {
    const g = group({},
      rect(40, 208, 52, 60, { fill: '#6b4a3a' }), path('M34 208L66 188L98 208Z', { fill: '#3b4058' }),
      path('M52 268V232a14 14 0 0 1 28 0v36z', { fill: '#2a1710' }), path('M52 232a14 14 0 0 1 28 0', stroke(GOLD, 1.4)));
    for (let i = 0; i < 22; i++) g.append(flower(42 + random() * 50, 266 + random() * 9, 2.4 + random() * 2.2, ['#f6d33c', '#e2383f', '#f5a6bd', '#fbe9e0'][i % 4], '#a5521a', random() * 72));
    g.append(person(108, 274, 0.7, '#b0503a', '#e7b45a'), path('M112 258q9 2 14-2l-2 7q-6 4-11 0z', { fill: '#c58b2f' }));
    for (const [x, y, r, color] of [[170, 242, 34, '#ff5d8f'], [204, 226, 26, '#ffcf4a'], [226, 250, 30, '#4cc38a'], [190, 262, 22, '#56a8ff']]) g.append(glow(x, y, r, color, 0.75));
    g.append(person(176, 276, 0.92, '#f6ead7'), person(214, 272, 0.86, '#f6ead7'), person(196, 282, 1, '#f6ead7'));
    g.append(path('M306 270C304 246 300 236 292 228M306 270C308 240 318 232 326 224M305 250C296 244 286 244 280 236', stroke('#4a2a1c', 4)));
    for (let i = 0; i < 90; i++) {
      const a = random() * Math.PI * 2;
      const r = Math.sqrt(random()) * 36;
      g.append(circle(302 + Math.cos(a) * r * 1.2, 224 + Math.sin(a) * r * 0.7, 1.6 + random() * 2.4, { fill: ['#f7b7c7', '#fbdfe4', '#e98aa3'][i % 3] }));
    }
    return g;
  },
  // Chaitra-Vaishakh: the temple doors open again, drums and marigolds.
  (random) => {
    const g = group({},
      path('M180 138C160 162 152 190 150 214H210C208 190 200 162 180 138Z', { fill: '#4a3848' }),
      path('M156 196h48M160 180h40M166 164h28M172 150h16', stroke('#c9a07a', 1.6, { opacity: 0.8 })),
      ellipse(180, 138, 12, 4.5, { fill: '#4a3848' }), path('M180 134v-22', stroke(GOLD, 2)), path('M181 112l22 6-22 7z', { fill: SAFFRON }),
      rect(132, 212, 96, 52, { fill: '#6d5563' }), path('M126 214h108l-10-10h-88z', { fill: '#3e2f3e' }),
      glow(180, 252, 34, '#ffc86b', 0.8), path('M168 264v-26a12 12 0 0 1 24 0v26z', { fill: '#ffcf78' }),
      rect(120, 264, 120, 7, { fill: '#8a7080' }));
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      g.append(circle(136 + t * 88, 214 + Math.sin(t * Math.PI) * 12, 3, { fill: i % 2 ? '#f59a23' : '#f6cf3c' }));
    }
    g.append(person(86, 278, 0.95, '#8d2432', GOLD), group({ transform: 'translate(98 260) rotate(-12)' }, rect(-9, -8, 18, 16, { fill: '#9a3f22' }), ellipse(-9, 0, 3, 8, { fill: CREAM }), ellipse(9, 0, 3, 8, { fill: CREAM })));
    g.append(person(262, 280, 0.95, '#2f6b53', CREAM), person(286, 274, 0.82, '#3f5a8c', CREAM));
    return g;
  },
  // Vaishakh-Jyeshtha: the yatra climbs the path.
  (random) => {
    const trail = 'M20 300C80 270 170 292 206 262S150 232 196 214S286 222 290 196S262 176 276 160';
    const g = group({}, path(trail, stroke('#e8d5a8', 9, { opacity: 0.55 })), path(trail, stroke('#fff6dd', 2, { 'stroke-dasharray': '1 8' })));
    [[72, 282, 1, SAFFRON], [120, 280, 0.92, '#c8323a'], [178, 280, 0.82, '#f6ead7'], [190, 246, 0.64, SAFFRON], [224, 214, 0.5, '#c8323a']].forEach(([x, y, k, cloth]) => {
      g.append(person(x, y, k, cloth, '#f6ead7'), path(`M${f(x + 9 * k)} ${f(y - 32 * k)}L${f(x + 14 * k)} ${f(y + 2)}`, stroke('#4a2a1c', 2 * k)));
    });
    g.append(path('M300 236h22l-4-10h-14zM304 226h14l-3-9h-8z', { fill: '#cfd2da' }), path('M311 217v-20', stroke('#a87b4f', 2)), path('M312 197l18 5-18 7z', { fill: RED }));
    return g;
  },
  // Jyeshtha-Ashadh: flocks on the high pastures with their Gaddi shepherd.
  (random) => {
    const g = group({});
    [[222, 0.55, 7, 70, 240], [244, 0.78, 6, 40, 270], [272, 1, 5, 24, 250]].forEach(([y, k, n, x0, span]) => {
      for (let i = 0; i < n; i++) g.append(sheep(x0 + (i + random() * 0.6) * (span / n), y + (random() - 0.5) * 8, k, random() < 0.2));
    });
    g.append(person(304, 282, 1.35, '#efe3cc', '#efe3cc'), path('M294 256q10 6 20 0', stroke('#1a1426', 4)), path('M320 236l-6 50', stroke('#6b4a33', 2.4)));
    g.append(group({ transform: 'translate(276 284)', fill: '#2a1f22' }, ellipse(0, 0, 11, 6), circle(10, -6, 4.5), path('M-6 4v8M5 4v8M-10-2q-8-2-8-10', stroke('#2a1f22', 2.4))));
    for (let i = 0; i < 40; i++) g.append(circle(20 + random() * 320, 250 + random() * 46, 1.3, { fill: ['#f6d33c', '#fbe9e0', '#c9a3e6'][i % 3] }));
    return g;
  },
  // Ashadh-Shravan: Harela, green shoots and an elder's blessing.
  (random) => {
    const g = group({}, house(20, 258, 52, 30));
    for (const [x, k] of [[182, 0.9], [236, 0.9], [210, 1.1]]) {
      const y = k > 1 ? 282 : 266;
      for (let i = 0; i < 40 * k; i++) {
        const sx = x - 17 * k + random() * 34 * k;
        const h = (24 + random() * 30) * k;
        g.append(path(`M${f(sx)} ${f(y - 8)}q${f((sx - x) * 0.2)} ${f(-h * 0.6)} ${f((sx - x) * 0.7 + (random() - 0.5) * 8)} ${f(-h)}`, stroke(['#cbe96f', '#9bd860', '#e8ee7e'][i % 3], 1.3)));
      }
      g.append(path(`M${f(x - 22 * k)} ${f(y - 11 * k)}h${f(44 * k)}l${f(-7 * k)} ${f(20 * k)}h${f(-30 * k)}z`, { fill: '#a9752f', stroke: '#f4d48d', 'stroke-width': 1 }));
    }
    g.append(seated(122, 276, 1.15, '#c8323a'), seated(148, 280, 0.8, '#f1c56a', -1), path('M128 253q8-4 16 2', stroke('#c8323a', 2.4)));
    g.append(path('M318 176q-6 30 4 46t-2 40', stroke('#e8fbff', 3, { opacity: 0.75 })), path('M324 186q-4 26 2 40', stroke('#bfeaf0', 1.6, { opacity: 0.8 })));
    g.append(ellipse(316, 266, 24, 6, { fill: '#bfeaf0', opacity: 0.6 }));
    return g;
  },
  // Shravan-Bhadrapad: the fairs; Manimahesh in its lake and Nanda's parasols on the way.
  (random) => {
    const g = group({},
      ellipse(250, 266, 78, 20, { fill: '#3b6e8c' }), ellipse(250, 266, 78, 20, stroke('#a8d4dc', 1.4)),
      path('M222 268l22 13 10-8 14 9 16-12', stroke('#dfeff0', 1, { opacity: 0.6 })));
    for (let i = 0; i < 9; i++) g.append(path(`M${f(196 + random() * 92)} ${f(256 + random() * 20)}h${f(8 + random() * 14)}`, stroke('#cfe6ea', 1, { opacity: 0.6 })));
    g.append(path('M312 262v-34', stroke('#b08a5a', 2)), path('M313 228l20 6-20 7z', { fill: SAFFRON }), diya(188, 270, 0.55), diya(318, 278, 0.55));
    [[46, 268, 0.6, SAFFRON], [80, 262, 0.66, '#c8323a'], [116, 270, 0.76, GOLD]].forEach(([x, y, k, canopy]) => {
      g.append(parasol(x + 6, y - 58 * k, k * 0.8, canopy), person(x, y + 12, k * 1.2, '#1a1426', CREAM));
    });
    g.append(group({ transform: 'translate(158 274) scale(.85)' },
      ellipse(-4, -10, 17, 11, { fill: CREAM }), path('M-16-2v12M-8 0v12M2 0v12M9-2v12', stroke('#17131f', 2.4)),
      circle(14, -16, 7.5, { fill: CREAM }), path('M11-22c-10-6-16 0-13 6M18-22c10-6 16 0 13 6M13-24c-3-10 4-14 8-10M17-23c3-10 11-8 10-2', stroke('#e7c77e', 2))));
    g.append(pennants(10, 208, 178, 222, 18, 14));
    return g;
  },
  // Bhadrapad-Ashwin: golden grain, and Nanda's dola goes to its farewell.
  (random) => {
    const stack = (x, y, k) => group({ transform: `translate(${x} ${y}) scale(${k})` },
      path('M-24 0C-20-22-10-36 0-44C10-36 20-22 24 0Z', { fill: '#d9a93f' }), path('M-16-6l10-30M-4-4l4-38M10-4l-4-32M18-4l-12-22', stroke('#8a6420', 1.4)),
      path('M-6-42q6-10 12 0', stroke('#8a6420', 3)));
    const g = group({}, stack(52, 268, 0.9), stack(86, 280, 0.72), stack(308, 270, 1), stack(336, 284, 0.6));
    g.append(path('M128 242H262', stroke('#8a5a30', 4)),
      path('M168 240l5-34h44l5 34z', { fill: '#8d2432', stroke: GOLD, 'stroke-width': 1.4 }),
      path('M162 206q33-34 66 0z', { fill: '#c8323a', stroke: GOLD, 'stroke-width': 1.4 }),
      path('M162 206q8 7 16 0q8 7 17 0q8 7 17 0q8 7 16 0', stroke(CREAM, 1.2)),
      parasol(195, 160, 0.62, '#2f6b53'),
      flower(184, 222, 6, '#f59a23', '#a5521a'), flower(206, 222, 6, '#f6cf3c', '#a5521a'));
    for (const x of [134, 154, 236, 256]) g.append(person(x, 278, 1.05, '#1a1426', '#c8323a'));
    return g;
  },
  // Ashwin-Kartik: Kullu Dussehra, Raghunath's rath drawn across the maidan.
  (random) => {
    const g = group({});
    const rath = group({ transform: 'translate(188 6) scale(1)' },
      path('M-42 262H42L36 236H-36Z', { fill: '#7a3b21', stroke: GOLD, 'stroke-width': 1.4 }),
      rect(-27, 208, 54, 28, { fill: '#8d2432', stroke: GOLD, 'stroke-width': 1.4 }),
      path('M-36 208C-30 188-15 180 0 164C15 180 30 188 36 208Z', { fill: RED, stroke: GOLD, 'stroke-width': 1.4 }),
      path('M-18 208C-15 190-7 178 0 164C7 178 15 190 18 208Z', { fill: GOLD }),
      path('M-36 208q6 7 12 0q6 7 12 0q6 7 12 0q6 7 12 0q6 7 12 0q6 7 12 0', stroke(CREAM, 1.2)),
      path('M0 164V140', stroke(GOLD, 2.4)), path('M1 140l22 7-22 7z', { fill: SAFFRON }),
      [-30, 30].map((x) => group({}, circle(x, 266, 13, { fill: '#2a1710', stroke: GOLD, 'stroke-width': 2 }), circle(x, 266, 3, { fill: GOLD }))));
    g.append(path('M146 252C110 262 80 268 40 272M230 252C266 262 296 268 340 272', stroke('#e7c78e', 1.6)), rath);
    g.append(parasol(98, 208, 0.62, GOLD), parasol(280, 204, 0.66, '#2f6b53'), parasol(66, 232, 0.46, '#8d2432'), parasol(318, 232, 0.46, SAFFRON));
    for (let i = 0; i < 26; i++) {
      const x = 30 + i * 12 + random() * 6;
      if (x > 144 && x < 232) continue;
      g.append(person(x, 282 + random() * 8, 0.6 + random() * 0.25, '#1a1426', [SAFFRON, CREAM, RED, GOLD][i % 4]));
    }
    return g;
  },
  // Kartik-Margashirsha: lamps on the roofs and the whirling bhailo of Igas.
  (random) => {
    const g = group({}, house(22, 262, 58, 34, { lit: true }), house(268, 266, 66, 36, { lit: true }));
    g.append(diya(30, 228, 0.42), diya(72, 228, 0.42), diya(276, 228, 0.42), diya(326, 228, 0.42));
    g.append(glow(186, 226, 66, '#ff9d2e', 0.6));
    for (let k = 0; k < 6; k++) {
      const r = 22 + random() * 16;
      const a0 = random() * Math.PI * 2;
      const a1 = a0 + 2.2 + random() * 2.4;
      const pt = (a) => `${f(186 + Math.cos(a) * r * 1.2)} ${f(226 + Math.sin(a) * r)}`;
      g.append(path(`M${pt(a0)}A${f(r * 1.2)} ${f(r)} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${pt(a1)}`, stroke(['#ffd36b', SAFFRON, '#ffefc4'][k % 3], 1.4 + random() * 2)),
        circle(186 + Math.cos(a1) * r * 1.2, 226 + Math.sin(a1) * r, 3, { fill: '#fff0b8' }));
    }
    g.append(person(186, 276, 1.3, '#5a1f2a', CREAM), path('M186 244v-18', stroke('#3a2012', 2.4)));
    for (let x = 96; x <= 262; x += 24) if (Math.abs(x - 186) > 20) g.append(diya(x, 284 - Math.abs(x - 186) * 0.04, 0.5));
    return g;
  },
  // Margashirsha-Paush: the first snow, a dhuni and songs around it.
  (random) => {
    const g = group({}, house(20, 260, 62, 34, { snow: true, lit: true }), glow(200, 262, 80, '#ff9d2e', 0.62),
      flame(196, 272, 0.36), path('M176 270l44 6M220 270l-44 6', stroke('#4a2a1c', 5)),
      seated(146, 276, 1.1, '#8d2432'), seated(248, 276, 1.15, '#c9731f', -1), seated(270, 268, 0.85, '#2f6b53', -1), seated(124, 266, 0.85, '#3f5a8c'),
      path('M151 262l18-8', stroke('#e9d6ae', 3)));
    for (let i = 0; i < 16; i++) g.append(circle(180 + random() * 40, 190 + random() * 64, 0.8 + random() * 1.2, { fill: '#ffc078', opacity: f(0.4 + random() * 0.6) }));
    for (const [x, y, h] of [[318, 268, 84], [342, 276, 58]]) {
      g.append(deodar(x, y, h, '#15243a'), path(`M${x - h * 0.12} ${y - h * 0.68}l${h * 0.12} ${-h * 0.1} ${h * 0.12} ${h * 0.1}M${x - h * 0.2} ${y - h * 0.46}l${h * 0.2} ${-h * 0.12} ${h * 0.2} ${h * 0.12}`, stroke('#e9eefa', 2.4)));
    }
    return g;
  },
];

/* ---------- the landscape ---------- */

const PHASE = [['moon', 272, 42], ['crescent', 290, 40], ['fullmoon', 280, 58], ['sun', 268, 72], ['sun', 250, 52], ['sun', 236, 40], null, null, ['sun', 282, 70], ['fullmoon', 76, 52], null, ['crescent', 292, 44]];

/** A layer of the strip; `depth` lets it lag while scrolling, `motion` gives it a gentle life. */
function layer(span, height, depth, motion, ...children) {
  return { depth, motion, node: s('svg', { viewBox: `0 0 ${span} ${height}`, preserveAspectRatio: 'none', 'aria-hidden': 'true' }, ...children) };
}

/** Smooth interpolation of a month value along the strip. */
function along(values, x) {
  const u = Math.min(values.length - 1, Math.max(0, x / W - 0.5));
  const i = Math.floor(u);
  const k = (1 - Math.cos((u - i) * Math.PI)) / 2;
  return values[i] + (values[Math.min(values.length - 1, i + 1)] - values[i]) * k;
}

function heightAt(points, x) {
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1];
    const [bx, by] = points[i];
    if (x <= bx) return ay + (by - ay) * Math.max(0, Math.min(1, (x - ax) / (bx - ax || 1)));
  }
  return points.at(-1)[1];
}

export function barahmasa(order) {
  const random = rng(108);
  const span = order.length * W;
  const months = order.map((m) => YEAR[m - 1]);
  const ids = Object.fromEntries(['top', 'low', 'rock', 'hill', 'field', 'edge', 'fade', 'mask', 'ridge', 'snow'].map((key) => [key, nextId(`bm-${key}`)]));
  const across = (id, column) => gradient(id, months.map((m, i) => [(i + 0.5) / months.length, m[column]]), { x1: 0, y1: 0, x2: span, y2: 0 });

  /* sky, stars, sun and moon */
  const sky = group({},
    s('defs', {}, across(ids.top, TOP), across(ids.low, LOW),
      s('linearGradient', { id: ids.fade, x1: 0, y1: 0, x2: 0, y2: 1 }, s('stop', { offset: 0.05, 'stop-color': '#fff' }), s('stop', { offset: 1, 'stop-color': '#000' })),
      s('mask', { id: ids.mask, maskUnits: 'userSpaceOnUse', x: 0, y: 0, width: span, height: H }, rect(0, 0, span, 190, { fill: `url(#${ids.fade})` }))),
    rect(0, 0, span, H, { fill: `url(#${ids.low})` }),
    rect(0, 0, span, 190, { fill: `url(#${ids.top})`, mask: `url(#${ids.mask})` }));
  order.forEach((m, i) => {
    const x0 = i * W;
    if ([11, 12, 1, 2].includes(m)) {
      sky.append(group({}, range(m === 11 ? 60 : 42, () => circle(x0 + random() * W, random() ** 1.3 * 130, 0.5 + random() ** 3 * 1.3, { fill: '#fff4d6', opacity: f(0.35 + random() * 0.65) }))));
    }
    const body = PHASE[m - 1];
    if (!body) return;
    const [kind, x, y] = body;
    if (kind === 'crescent') sky.append(glow(x0 + x, y, 30, '#fbe9c0', 0.35), crescent(x0 + x, y, 13));
    else if (kind === 'sun') sky.append(glow(x0 + x, y, 58, '#ffe0a0', 0.75), circle(x0 + x, y, 14, { fill: '#fff0c8' }));
    else sky.append(glow(x0 + x, y, 46, '#fdf2d6', 0.55), circle(x0 + x, y, kind === 'moon' ? 11 : 17, { fill: '#f8efd8' }), circle(x0 + x - 4, y - 3, 3, { fill: '#e3d6b4', opacity: 0.6 }), circle(x0 + x + 5, y + 4, 2.2, { fill: '#e3d6b4', opacity: 0.6 }));
  });

  /* clouds */
  const clouds = group({});
  order.forEach((m, i) => {
    const x0 = i * W;
    if (m === 7 || m === 8) {
      clouds.append(cloud(x0 - 10, 14 + random() * 10, 1.35, '#c6d2e2', 0.85), cloud(x0 + 150, 30 + random() * 16, 1.6, '#aebdd2', 0.8), cloud(x0 + 260, 4 + random() * 10, 1.15, '#d8e0ea', 0.7));
    } else if ([3, 4, 9, 10].includes(m)) {
      clouds.append(cloud(x0 + 40 + random() * 60, 20 + random() * 30, 0.85, '#fbe3c8', 0.75));
    } else if (m === 5 || m === 6) {
      clouds.append(cloud(x0 + 30 + random() * 80, 58 + random() * 20, 0.6, '#ffffff', 0.55));
    }
  });

  /* a hazy far range, then the great snow peaks, each with its own shoulders and shadowed spurs */
  const haze = [[-80, 176]];
  for (let x = -80; x < span + 60; x += 70 + random() * 60) haze.push([x + 30, 112 + random() * 56], [x + 64, 166 + random() * 20]);
  haze.push([span + 80, 176]);
  const hazeLine = `${polyline(jagged(random, haze.sort((a, b) => a[0] - b[0]), 3, 0.12).points)}V${H}H-80Z`;

  const controls = [[-80, 170]];
  let x = -60;
  while (x < span + 40) {
    const rise = random();
    const width = 90 + random() * 130;
    const summit = rise > 0.72 ? 34 + random() * 26 : 70 + random() * 62;
    const peak = x + width * (0.34 + random() * 0.32);
    if (rise > 0.5) {
      const shoulder = peak - width * (0.16 + random() * 0.1);
      controls.push([shoulder, summit + 26 + random() * 16], [shoulder + 12, summit + 36 + random() * 14]);
    }
    controls.push([peak, summit], [x + width, 142 + random() * 40]);
    x += width;
  }
  controls.push([span + 80, 172]);
  const { points, marks } = jagged(random, controls, 3, 0.17);
  const silhouette = `${polyline(points)}V${H}H-80Z`;
  const snowline = months.map((m) => m[SNOW]);
  let snowArea = `M-80 -40H${span + 80}`;
  for (let sx = span + 80; sx >= -80; sx -= 11) snowArea += `L${sx} ${f(along(snowline, sx) + Math.sin(sx * 0.07) * 6 + (random() - 0.5) * 18)}`;
  const facets = group({});
  const gullies = group({});
  for (let i = 1; i < controls.length - 1; i++) {
    const [px, py] = controls[i];
    if (!(py < controls[i - 1][1] && py < controls[i + 1][1]) || py > 148) continue;
    const flank = points.slice(marks[i], marks[i + 1] + 1);
    const [vx, vy] = flank.at(-1);
    const drop = vy - py;
    const spur = jagged(random, [[px, py], [px + drop * 0.1, py + drop * 0.5], [px - drop * 0.08, py + drop * 0.95], [px + drop * 0.24, py + drop * 1.5]], 2, 0.26).points;
    facets.append(path(`${polyline(flank)}L${f(vx - 8)} ${f(vy + drop * 0.6)}${polyline(spur.slice().reverse()).replace('M', 'L')}Z`, { fill: '#232a5c', opacity: f(0.26 + random() * 0.14) }));
    for (let k = 0; k < 4; k++) {
      const gx = px - 6 - k * drop * 0.16;
      const gy = py + drop * (0.22 + k * 0.17);
      gullies.append(path(`M${f(gx + 4)} ${f(gy - 6)}q${f(-3 - random() * 4)} ${f(drop * 0.1)} ${f(-drop * 0.14)} ${f(drop * 0.24)}`, stroke('#5d679a', f(1 + random()), { opacity: 0.45 })));
    }
  }
  const far = group({},
    s('defs', {}, across(ids.rock, ROCK), s('clipPath', { id: ids.ridge }, path(silhouette)), s('clipPath', { id: ids.snow }, path(`${snowArea}Z`))),
    path(hazeLine, { fill: `url(#${ids.rock})`, opacity: 0.45 }),
    path(silhouette, { fill: `url(#${ids.rock})` }),
    group({ 'clip-path': `url(#${ids.ridge})` },
      path(`${snowArea}Z`, { fill: '#eef1fa', opacity: 0.95 }),
      group({ 'clip-path': `url(#${ids.snow})` }, gullies),
      facets));

  /* middle hills with deodar, and buransh in spring */
  const hillControls = [[-80, 198]];
  for (let x = 0; x < span + 80; x += 84) hillControls.push([x + random() * 30, 176 + random() * 36]);
  const hillLine = jagged(random, hillControls, 3, 0.1).points;
  const hills = group({},
    s('defs', {}, across(ids.hill, HILL)),
    path(`${polyline(hillLine)}V${H}H-80Z`, { fill: `url(#${ids.hill})` }));
  for (let x = 6; x < span; x += 13 + random() * 10) {
    const y = heightAt(hillLine, x) + 8 + random() * 22;
    const h = 12 + random() * 18;
    hills.append(deodar(x, y, h, '#07101c', { opacity: f(0.42 + random() * 0.25) }));
    const m = order[Math.min(order.length - 1, Math.floor(x / W))];
    if ((m === 3 || m === 4) && random() < 0.42) {
      for (let k = 0; k < 9; k++) hills.append(circle(x + 8 + random() * 16 - 8, y - 6 + random() * 9 - 6, 1.3 + random() * 1.1, { fill: random() < 0.7 ? '#d6343e' : '#f06b6b' }));
    }
    if ([12, 1, 2].includes(m) && random() < 0.5) hills.append(path(`M${f(x - h * 0.16)} ${f(y - h * 0.5)}l${f(h * 0.16)} ${f(-h * 0.14)} ${f(h * 0.16)} ${f(h * 0.14)}`, stroke('#e9eefa', 1.2, { opacity: 0.75 })));
  }

  /* terraced fields, then the scenes */
  const land = group({}, s('defs', {}, across(ids.field, FIELD), across(ids.edge, EDGE)));
  [234, 254, 276].forEach((y, k) => {
    let line = '';
    let prev = null;
    for (let x = -80; x <= span + 80; x += 62) {
      const next = [x, y + Math.sin(x / 150 + k * 2.1) * 6 + (random() - 0.5) * 6];
      line += prev ? `Q${f(prev[0])} ${f(prev[1])} ${f((prev[0] + next[0]) / 2)} ${f((prev[1] + next[1]) / 2)}` : `M${f(next[0])} ${f(next[1])}`;
      prev = next;
    }
    line += `L${f(prev[0])} ${f(prev[1])}`;
    land.append(path(`${line}V${H}H-80Z`, { fill: `url(#${ids.field})` }));
    if (k) land.append(path(`${line}V${H}H-80Z`, { fill: '#0b0f1e', opacity: k * 0.09 }));
    land.append(path(line, stroke(`url(#${ids.edge})`, 3)), path(line, stroke('#fff4d6', 0.6, { opacity: 0.22 })));
  });
  for (let i = 0; i < span / 22; i++) {
    const x = random() * span;
    land.append(path(`M${f(x)} ${f(262 + random() * 32)}q8-3 16 0`, stroke(`url(#${ids.edge})`, 1.2, { opacity: 0.7 })));
  }
  // Each month's scene, drawn a little larger, from its bottom centre.
  order.forEach((m, i) => land.append(group({ transform: `translate(${i * W + 180} 292) scale(1.12) translate(-180 -292)` }, SCENES[m - 1](rng(m * 977)))));

  /* falling snow and monsoon rain, tiled twice so their drift loops without a seam */
  const snowfall = group({});
  const rainfall = group({});
  order.forEach((m, i) => {
    const x0 = i * W;
    if ([12, 1, 2].includes(m)) {
      const flakes = range(m === 2 ? 26 : 48, () => [x0 + random() * W, random() * H, 0.6 + random() ** 2 * 1.6]);
      for (const [x, y, r] of flakes) snowfall.append(circle(x, y, r, { fill: '#fff', opacity: 0.8 }), circle(x, y + H, r, { fill: '#fff', opacity: 0.8 }));
    }
    if (m === 7 || m === 8) {
      for (const [x, y] of range(60, () => [x0 + random() * W, random() * H])) {
        rainfall.append(path(`M${f(x)} ${f(y)}l-4 13M${f(x)} ${f(y + H)}l-4 13`, stroke('#d6e4f2', 0.9, { opacity: 0.45 })));
      }
    }
  });

  return [
    layer(span, H, 0, '', sky),
    layer(span, H, 0, 'clouds', clouds),
    layer(span, H, 0.05, '', far),
    layer(span, H, 0.025, '', hills),
    layer(span, H, 0, '', land),
    layer(span, 2 * H, 0, 'snow', snowfall),
    layer(span, 2 * H, 0, 'rain', rainfall),
  ];
}
