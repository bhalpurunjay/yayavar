// Drawing primitives for the generative art. Backgrounds and grounds are painted far beyond the
// 400 x 300 frame so a picture can also be shown uncropped ("meet") in a tall panel.
// Self-contained, so the theme folder depends on nothing in the app's code.
const SVG_NS = 'http://www.w3.org/2000/svg';

export function s(tag, attrs, ...children) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value != null && value !== false) node.setAttribute(key, value === true ? '' : String(value));
  }
  for (const child of children.flat(Infinity)) {
    if (child != null && child !== false) node.append(child);
  }
  return node;
}

/** Stable 32-bit hash of a string, for seeding the paintings. */
export function hash(text) {
  let h1 = 2166136261;
  for (let i = 0; i < text.length; i++) h1 = Math.imul(h1 ^ text.charCodeAt(i), 16777619);
  return h1 >>> 0;
}

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let uid = 0;
export const nextId = (prefix) => `${prefix}-${++uid}`;
export const range = (n, fn) => Array.from({ length: n }, (_, i) => fn(i));
export const f = (n) => Math.round(n * 10) / 10;

export const circle = (cx, cy, r, attrs) => s('circle', { cx: f(cx), cy: f(cy), r: f(r), ...attrs });
export const ellipse = (cx, cy, rx, ry, attrs) => s('ellipse', { cx: f(cx), cy: f(cy), rx: f(rx), ry: f(ry), ...attrs });
export const path = (d, attrs) => s('path', { d, ...attrs });
export const group = (attrs, ...children) => s('g', attrs, ...children);
export const stroke = (color, width = 2, extra = {}) => ({ fill: 'none', stroke: color, 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', ...extra });

export function gradient(id, stops, attrs) {
  return s('linearGradient', { id, gradientUnits: 'userSpaceOnUse', x1: 0, y1: 0, x2: 0, y2: 300, ...attrs },
    stops.map(([offset, color, opacity]) => s('stop', { offset, 'stop-color': color, 'stop-opacity': opacity })));
}

export function radial(id, color, inner = 0.75) {
  return s('radialGradient', { id }, s('stop', { offset: 0, 'stop-color': color, 'stop-opacity': inner }),
    s('stop', { offset: 1, 'stop-color': color, 'stop-opacity': 0 }));
}

/** A full vertical gradient background. */
export function backdrop(g, stops) {
  const id = nextId('bg');
  g.append(s('defs', {}, gradient(id, stops)), s('rect', { x: -800, y: -800, width: 2000, height: 1900, fill: `url(#${id})` }));
}

export function halo(g, x, y, r, color, inner = 0.6) {
  const id = nextId('halo');
  g.append(s('defs', {}, radial(id, color, inner)), circle(x, y, r, { fill: `url(#${id})` }));
}

export function stars(g, random, n, maxY = 150, color = '#fff4d6') {
  g.append(group({}, range(n, () => circle(random() * 600 - 100, random() * maxY, 0.4 + random() ** 3 * 1.5, { fill: color, opacity: f(0.3 + random() * 0.7) }))));
}

export function crescent(x, y, r, color = '#fbe9c0') {
  return path(`M${f(x - r * 0.1)} ${f(y - r)}a${r} ${r} 0 1 0 ${f(r * 0.95)} ${f(r * 1.45)}a${f(r * 0.82)} ${f(r * 0.82)} 0 1 1 ${f(-r * 0.95)} ${f(-r * 1.45)}z`, { fill: color });
}

/** A Kangra-style cloud: a scalloped body curling into spirals. */
export function cloud(x, y, k, color, opacity = 0.9) {
  return group({ transform: `translate(${f(x)} ${f(y)}) scale(${f(k)})`, opacity },
    path('M4 34C-6 24 4 10 18 14C20 0 46-4 54 12C62-2 90-2 94 16C108 8 128 18 120 32C116 40 100 40 98 32C96 42 70 46 62 36C54 46 30 46 26 36C18 44 8 42 4 34Z', { fill: color, 'fill-opacity': 0.16, stroke: color, 'stroke-width': 2 }),
    path('M20 30c0-9 13-9 13-1 0 5-7 6-7 1M54 26c0-11 17-11 17 0 0 7-10 8-10 1M96 28c0-7 11-7 11 0 0 4-6 5-6 1', stroke(color, 1.6)),
  );
}

export function deodar(x, y, h, color, extra = {}) {
  const tiers = 5;
  let d = '';
  for (let i = 0; i < tiers; i++) {
    const top = y - h + (i * h) / (tiers + 1);
    const half = h * 0.09 + (i * h) / (tiers * 6.4);
    d += `M${f(x)} ${f(top)}L${f(x + half)} ${f(top + h / tiers)}Q${f(x)} ${f(top + h / tiers - 6)} ${f(x - half)} ${f(top + h / tiers)}Z`;
  }
  d += `M${f(x - 1.6)} ${f(y - h * 0.18)}h3.2v${f(h * 0.18)}h-3.2Z`;
  return path(d, { fill: color, ...extra });
}

/** Midpoint displacement between control points; `marks` holds the index of each control point. */
export function jagged(random, controls, depth, roughness) {
  const points = [controls[0]];
  const marks = [0];
  const split = (a, b, level) => {
    if (level === 0) { points.push(b); return; }
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const mid = [(a[0] + b[0]) / 2 + (random() - 0.5) * len * 0.12, (a[1] + b[1]) / 2 + (random() - 0.5) * len * roughness];
    split(a, mid, level - 1);
    split(mid, b, level - 1);
  };
  for (let i = 1; i < controls.length; i++) {
    split(controls[i - 1], controls[i], depth);
    marks.push(points.length - 1);
  }
  return { points, marks };
}

export const polyline = (points) => points.map(([x, y], i) => `${i ? 'L' : 'M'}${f(x)} ${f(y)}`).join('');

/** A snow range: lit body, shadow faces turned away from the sun, and gullies below the peaks. Its
 * ends slope away beyond the frame, so a picture shown wider than its frame has no cliff at the sides. */
export function snowRange(random, controls, { base = 900, fill, shade, sunX = 600 }) {
  const { points, marks } = jagged(random, controls, 4, 0.2);
  const [[x0, y0], [x1, y1]] = [controls[0], controls.at(-1)];
  const body = `M${x0 - 600} ${y0 + 80}L${x0 - 90} ${y0 + 40}L${polyline(points).slice(1)}`
    + `L${x1 + 90} ${y1 + 40}L${x1 + 600} ${y1 + 80}L${x1 + 600} ${Math.max(base, y1 + 80)}L${x0 - 600} ${Math.max(base, y0 + 80)}Z`;
  const g = group({}, path(body, { fill }));
  for (let i = 1; i < controls.length - 1; i++) {
    const [x, y] = controls[i];
    if (!(y < controls[i - 1][1] && y < controls[i + 1][1])) continue;
    const away = x < sunX ? -1 : 1;
    const flank = away < 0 ? points.slice(marks[i - 1], marks[i] + 1) : points.slice(marks[i], marks[i + 1] + 1).reverse();
    const [vx, vy] = flank[0];
    const drop = vy - y;
    const spur = jagged(random, [[x, y], [x + away * drop * 0.16, y + drop * 0.55], [x - away * drop * 0.04, y + drop * 0.9], [x + away * drop * 0.34, y + drop * 1.3]], 2, 0.3).points;
    g.append(path(`${polyline(flank)}${polyline(spur).replace('M', 'L')}L${f(vx)} ${f(vy + drop * 0.4)}Z`, { fill: shade, opacity: 0.82 }));
    for (let k = 0; k < 3; k++) {
      const start = y + drop * (0.16 + k * 0.22);
      const sx = x - away * (drop * 0.1 + k * drop * 0.16);
      g.append(path(`M${f(sx)} ${f(start)}q${f(-away * 6)} ${f(drop * 0.18)} ${f(-away * drop * 0.2)} ${f(drop * 0.42)}`,
        stroke(shade, f(Math.max(1, drop / 40) - k * 0.3), { opacity: 0.6 })));
    }
  }
  return g;
}

/** Rolling ground from the given heights across the frame, extended well past its edges. */
export function ground(random, ys, fill, roughness = 0.12) {
  const step = 400 / (ys.length - 1);
  const controls = [[-600, ys[0]], ...ys.map((y, i) => [i * step, y]), [1000, ys.at(-1)]];
  return path(`${polyline(jagged(random, controls, 3, roughness).points)}V1100H-600Z`, { fill });
}
