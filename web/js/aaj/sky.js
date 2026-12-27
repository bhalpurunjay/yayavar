// The hero's painted sky: colours for the hour, stars and the Milky Way at night, and snow ranges
// that catch alpenglow at dawn and dusk. Painted once per band and size.
import { rng } from '../lok/dom.js';
import { jagged } from '../lok/brush.js';

export function timeBand(date) {
  const minutes = date.getHours() * 60 + date.getMinutes();
  if (minutes >= 210 && minutes < 330) return 'brahma';
  if (minutes >= 330 && minutes < 480) return 'dawn';
  if (minutes >= 480 && minutes < 990) return 'day';
  if (minutes >= 990 && minutes < 1140) return 'dusk';
  return 'night';
}

const BANDS = {
  brahma: {
    sky: [[0, '#04061a'], [0.42, '#10173a'], [0.66, '#29244a'], [0.82, '#4a3461'], [1, '#2a2244']],
    stars: 1, milky: 0.8, glow: ['rgba(150,110,190,.35)', 0.8, 0.8],
    far: ['#7d7aa8', '#3a3862'], lit: '#a7a2cc', near: ['#252449', '#121229'],
  },
  dawn: {
    sky: [[0, '#0c1334'], [0.34, '#28336a'], [0.56, '#6f5784'], [0.72, '#d07c74'], [0.82, '#f3ae6c'], [1, '#7a5670']],
    stars: 0.35, milky: 0, glow: ['rgba(255,196,120,.75)', 0.74, 0.74],
    far: ['#c9a0b4', '#665988'], lit: '#ffd0b8', near: ['#332b52', '#161330'],
  },
  day: {
    sky: [[0, '#0b2650'], [0.36, '#174577'], [0.66, '#4d86b4'], [0.82, '#a9cbe0'], [1, '#6f93b0']],
    stars: 0, milky: 0, glow: ['rgba(255,244,214,.4)', 0.8, 0.3],
    far: ['#dfe9f4', '#7f98bc'], lit: '#ffffff', near: ['#27475a', '#112430'],
  },
  dusk: {
    sky: [[0, '#0f1136'], [0.34, '#37235a'], [0.6, '#96406a'], [0.74, '#e0704f'], [0.82, '#f5a455'], [1, '#553059']],
    stars: 0.4, milky: 0, glow: ['rgba(255,150,80,.7)', 0.22, 0.75],
    far: ['#c98d96', '#574172'], lit: '#ffbc96', near: ['#2b2148', '#130f27'],
  },
  night: {
    sky: [[0, '#02030b'], [0.45, '#070c22'], [0.72, '#111b3d'], [0.86, '#1c2952'], [1, '#0f1632']],
    stars: 1, milky: 1, glow: ['rgba(120,140,210,.22)', 0.6, 0.82],
    far: ['#5e6c9a', '#252e54'], lit: '#8291c0', near: ['#121a34', '#080c19'],
  },
};

const PAGE = '#0b0f1e';

function range(context, random, w, controls, { fill, shade, lit, sunX, base }) {
  const { points, marks } = jagged(random, controls, 5, 0.2);
  const trace = (list) => list.forEach(([x, y], i) => (i ? context.lineTo(x, y) : context.moveTo(x, y)));
  context.beginPath();
  trace(points);
  context.lineTo(w + 100, base);
  context.lineTo(-100, base);
  context.closePath();
  context.fillStyle = fill;
  context.fill();

  for (let i = 1; i < controls.length - 1; i++) {
    const [x, y] = controls[i];
    if (!(y < controls[i - 1][1] && y < controls[i + 1][1])) continue;
    const away = x < sunX ? -1 : 1;
    const near = away < 0 ? points.slice(marks[i - 1], marks[i] + 1) : points.slice(marks[i], marks[i + 1] + 1).reverse();
    const far = away < 0 ? points.slice(marks[i], marks[i + 1] + 1) : points.slice(marks[i - 1], marks[i] + 1).reverse();
    const [vx, vy] = near[0];
    const drop = vy - y;
    const spur = jagged(random, [[x, y], [x + away * drop * 0.14, y + drop * 0.5], [x - away * drop * 0.05, y + drop * 0.86], [x + away * drop * 0.3, y + drop * 1.35]], 3, 0.32).points;
    // shadow flank
    context.beginPath();
    trace(near);
    spur.forEach(([px, py]) => context.lineTo(px, py));
    context.lineTo(vx, vy + drop * 0.5);
    context.closePath();
    context.fillStyle = shade;
    context.globalAlpha = 0.86;
    context.fill();
    // catch-light along the sunward crest
    context.beginPath();
    trace(far.slice(0, Math.ceil(far.length * 0.55)));
    context.strokeStyle = lit;
    context.lineWidth = 1.6;
    context.globalAlpha = 0.75;
    context.stroke();
    // gullies
    context.lineCap = 'round';
    for (let k = 0; k < 4; k++) {
      const start = y + drop * (0.14 + k * 0.2) + random() * 6;
      const sx = x - away * (drop * 0.08 + k * drop * 0.17);
      context.beginPath();
      context.moveTo(sx, start);
      context.quadraticCurveTo(sx - away * 5, start + drop * 0.16, sx - away * drop * 0.2, start + drop * 0.44);
      context.strokeStyle = shade;
      context.lineWidth = Math.max(0.8, drop / 70 - k * 0.3);
      context.globalAlpha = 0.55;
      context.stroke();
    }
    context.globalAlpha = 1;
  }
}

function ridgePath(context, random, w, h, heights, roughness) {
  const step = w / (heights.length - 1);
  const { points } = jagged(random, heights.map((y, i) => [i * step, y]), 6, roughness);
  context.beginPath();
  context.moveTo(-10, h);
  context.lineTo(-10, points[0][1]);
  points.forEach(([x, y]) => context.lineTo(x, y));
  context.lineTo(w + 10, points.at(-1)[1]);
  context.lineTo(w + 10, h);
  context.closePath();
  return points;
}

function paintStars(context, random, w, h, amount, milky) {
  const count = Math.round((w * h) / 2600) * amount;
  for (let i = 0; i < count; i++) {
    const x = random() * w;
    const y = random() ** 1.35 * h * 0.66;
    const size = 0.25 + random() ** 4 * 1.35;
    context.globalAlpha = 0.25 + random() * 0.75;
    context.fillStyle = random() < 0.12 ? '#ffe3b8' : random() < 0.1 ? '#bcd0ff' : '#ffffff';
    context.beginPath();
    context.arc(x, y, size, 0, Math.PI * 2);
    context.fill();
  }
  if (milky) {
    // A diagonal river of faint stars, with soft clouds of light and dust lanes.
    const at = (t) => [w * (0.06 + t * 0.9), h * (0.6 - t * 0.62)];
    for (let i = 0; i < 26; i++) {
      const [x, y] = at(i / 26 + random() * 0.04);
      const r = h * (0.05 + random() * 0.08);
      const glow = context.createRadialGradient(x, y, 0, x, y, r);
      glow.addColorStop(0, `rgba(176,170,230,${0.055 * milky})`);
      glow.addColorStop(1, 'rgba(176,170,230,0)');
      context.globalAlpha = 1;
      context.fillStyle = glow;
      context.fillRect(x - r, y - r, r * 2, r * 2);
    }
    for (let i = 0; i < count * 2.4; i++) {
      const t = random();
      const [x, y] = at(t);
      const spread = (random() - 0.5 + (random() - 0.5)) * h * 0.11;
      context.globalAlpha = (0.12 + random() * 0.45) * milky;
      context.fillStyle = '#e8e4ff';
      context.fillRect(x + spread * 0.55, y + spread, 0.9, 0.9);
    }
  }
  context.globalAlpha = 1;
}

export function paintSky(canvas, w, h, bandName) {
  const band = BANDS[bandName] || BANDS.night;
  const dpr = Math.min(1.5, window.devicePixelRatio || 1);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const context = canvas.getContext('2d');
  context.setTransform(dpr, 0, 0, dpr, 0, 0);
  const random = rng(1008);
  // The mountains stand on the first screenful; the chart lies over their foothills.
  const horizon = Math.min(h, window.innerHeight) * 0.8;

  const sky = context.createLinearGradient(0, 0, 0, horizon * 1.04);
  band.sky.forEach(([stop, color]) => sky.addColorStop(stop, color));
  context.fillStyle = sky;
  context.fillRect(0, 0, w, h);
  if (band.stars) paintStars(context, random, w, horizon, band.stars, band.milky);

  const [color, gx, gy] = band.glow;
  const glow = context.createRadialGradient(w * gx, horizon * gy, 0, w * gx, horizon * gy, w * 0.42);
  glow.addColorStop(0, color);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  context.fillStyle = glow;
  context.fillRect(0, 0, w, h);

  const sunX = gx * w;
  const y = (f) => horizon * f;
  const peaks = (list) => list.map(([fx, fy]) => [fx * w, y(fy)]);
  context.globalAlpha = 0.72;
  range(context, random, w, peaks([[-0.04, 0.86], [0.07, 0.72], [0.13, 0.8], [0.2, 0.68], [0.29, 0.82], [0.37, 0.74], [0.44, 0.83], [0.52, 0.7], [0.6, 0.82], [0.68, 0.72], [0.76, 0.84], [0.85, 0.69], [0.93, 0.81], [1.04, 0.74]]),
    { fill: band.far[1], shade: band.far[1], lit: band.far[0], sunX, base: h });
  context.globalAlpha = 1;
  const snow = context.createLinearGradient(0, y(0.6), 0, y(0.98));
  snow.addColorStop(0, band.lit);
  snow.addColorStop(0.45, band.far[0]);
  snow.addColorStop(1, band.far[1]);
  range(context, random, w, peaks([[-0.04, 0.99], [0.06, 0.8], [0.12, 0.9], [0.19, 0.74], [0.27, 0.92], [0.34, 0.84], [0.43, 0.96], [0.55, 0.9], [0.63, 0.97], [0.72, 0.77], [0.79, 0.88], [0.86, 0.71], [0.95, 0.9], [1.04, 0.82]]),
    { fill: snow, shade: band.far[1], lit: band.lit, sunX, base: h });

  const haze = context.createLinearGradient(0, y(0.82), 0, y(1.02));
  haze.addColorStop(0, 'rgba(0,0,0,0)');
  haze.addColorStop(1, `${band.near[0]}cc`);
  context.fillStyle = haze;
  context.fillRect(0, y(0.82), w, y(0.22));

  ridgePath(context, random, w, h, [0.97, 0.91, 0.98, 0.93, 1.01, 0.95, 0.99, 0.9, 0.96].map(y), 0.11);
  context.fillStyle = band.near[0];
  context.fill();
  const near = ridgePath(context, random, w, h, [1.04, 1.08, 1.01, 1.1, 1.06, 1.12, 1.04, 1.07, 1.02].map(y), 0.1);
  context.fillStyle = band.near[1];
  context.fill();
  // deodars along the near ridge
  context.fillStyle = band.near[1];
  for (let i = 0; i < w / 9; i++) {
    const [x, top] = near[Math.floor(random() * near.length)];
    const size = 8 + random() ** 2 * 30;
    context.beginPath();
    for (let t = 0; t < 4; t++) {
      const ty = top - size + t * size * 0.22;
      const half = size * (0.08 + t * 0.07);
      context.moveTo(x, ty);
      context.lineTo(x + half, ty + size * 0.34);
      context.lineTo(x - half, ty + size * 0.34);
    }
    context.fill();
  }

  // melt into the page below
  const fade = context.createLinearGradient(0, Math.min(h - 40, y(1.08)), 0, h);
  fade.addColorStop(0, 'rgba(11,15,30,0)');
  fade.addColorStop(1, PAGE);
  context.fillStyle = fade;
  context.fillRect(0, y(1), w, h - y(1));
}
