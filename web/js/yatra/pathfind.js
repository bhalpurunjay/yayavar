// Indicative valley-following paths between places: A* over the relief that prefers rivers and gentle ground.
import { clamp, smoothstep } from './geo.js';

const MOVES = [
  [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1],
  [2, 1], [2, -1], [-2, 1], [-2, -1], [1, 2], [1, -2], [-1, 2], [-1, -2],
];

function chaikin(points, rounds) {
  let p = points;
  for (let r = 0; r < rounds; r++) {
    const out = [p[0]];
    for (let i = 0; i < p.length - 1; i++) {
      const [ax, az] = p[i], [bx, bz] = p[i + 1];
      out.push([ax * 0.75 + bx * 0.25, az * 0.75 + bz * 0.25], [ax * 0.25 + bx * 0.75, az * 0.25 + bz * 0.75]);
    }
    out.push(p[p.length - 1]);
    p = out;
  }
  return p;
}

export function findPath(terrain, rivers, a, b) {
  const straight = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const margin = clamp(straight * 0.45, 8, 45);
  const x0 = Math.min(a[0], b[0]) - margin, x1 = Math.max(a[0], b[0]) + margin;
  const z0 = Math.min(a[1], b[1]) - margin, z1 = Math.max(a[1], b[1]) + margin;
  const cell = clamp(Math.sqrt(((x1 - x0) * (z1 - z0)) / 150000), 0.28, 1.2);
  const W = Math.ceil((x1 - x0) / cell) + 1, H = Math.ceil((z1 - z0) / cell) + 1;
  const N = W * H;
  const elev = new Float32Array(N).fill(NaN);
  const h = (i) => {
    if (Number.isNaN(elev[i])) elev[i] = terrain.heightAt(x0 + (i % W) * cell, z0 + ((i / W) | 0) * cell);
    return elev[i];
  };
  const river = new Uint8Array(N);
  for (const { points } of rivers || []) {
    for (let k = 0; k < points.length - 3; k += 3) {
      if (points[k + 2] < 7) continue;
      const ax = points[k], az = points[k + 1], bx = points[k + 3], bz = points[k + 4];
      const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / (cell * 0.5)));
      for (let s = 0; s <= steps; s++) {
        const i = Math.round((ax + ((bx - ax) * s) / steps - x0) / cell);
        const j = Math.round((az + ((bz - az) * s) / steps - z0) / cell);
        if (i >= 0 && j >= 0 && i < W && j < H) river[j * W + i] = 1;
      }
    }
  }

  const node = (p) => clamp(Math.round((p[1] - z0) / cell), 0, H - 1) * W + clamp(Math.round((p[0] - x0) / cell), 0, W - 1);
  const start = node(a), goal = node(b);
  const cost = new Float32Array(N).fill(Infinity);
  const from = new Int32Array(N).fill(-1);
  const closed = new Uint8Array(N);
  const gx = goal % W, gy = (goal / W) | 0;
  const heur = (i) => Math.hypot((i % W) - gx, ((i / W) | 0) - gy) * cell * 0.55;
  const heapI = [], heapK = [];
  const push = (i, k) => {
    let n = heapI.length;
    heapI.push(i);
    heapK.push(k);
    while (n > 0) {
      const p = (n - 1) >> 1;
      if (heapK[p] <= k) break;
      heapI[n] = heapI[p];
      heapK[n] = heapK[p];
      n = p;
    }
    heapI[n] = i;
    heapK[n] = k;
  };
  const pop = () => {
    const top = heapI[0];
    const i = heapI.pop(), k = heapK.pop();
    const len = heapI.length;
    if (len) {
      let n = 0;
      for (;;) {
        let c = 2 * n + 1;
        if (c >= len) break;
        if (c + 1 < len && heapK[c + 1] < heapK[c]) c++;
        if (k <= heapK[c]) break;
        heapI[n] = heapI[c];
        heapK[n] = heapK[c];
        n = c;
      }
      heapI[n] = i;
      heapK[n] = k;
    }
    return top;
  };

  cost[start] = 0;
  push(start, heur(start));
  let found = false;
  while (heapI.length) {
    const u = pop();
    if (u === goal) { found = true; break; }
    if (closed[u]) continue;
    closed[u] = 1;
    const ux = u % W, uy = (u / W) | 0, hu = h(u);
    for (const [dx, dy] of MOVES) {
      const x = ux + dx, y = uy + dy;
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      const v = y * W + x;
      if (closed[v]) continue;
      const hv = h(v);
      const d = Math.hypot(dx, dy) * cell;
      const slope = Math.abs(hv - hu) / (d * 1000);
      const onRiver = river[v] ? 0.55 : 1;
      const wet = terrain.lakeAt?.(x0 + x * cell, z0 + y * cell) ? 9 : 1;
      const step = d * onRiver * wet * (1 + Math.pow(slope / 0.11, 2))
        + Math.max(0, hv - hu) * 0.012
        + d * 3 * smoothstep(4500, 5500, hv);
      const next = cost[u] + step;
      if (next < cost[v]) {
        cost[v] = next;
        from[v] = u;
        push(v, next + heur(v));
      }
    }
  }
  if (!found) return null;
  const path = [];
  for (let i = goal; i >= 0; i = from[i]) {
    path.push([x0 + (i % W) * cell, z0 + ((i / W) | 0) * cell]);
    if (i === start) break;
  }
  path.reverse();
  path[0] = a;
  path[path.length - 1] = b;
  // Relax the grid staircase into a flowing line.
  for (let pass = 0; pass < 6; pass++) {
    for (let i = 1; i < path.length - 1; i++) {
      path[i] = [(path[i - 1][0] + 2 * path[i][0] + path[i + 1][0]) / 4, (path[i - 1][1] + 2 * path[i][1] + path[i + 1][1]) / 4];
    }
  }
  return chaikin(path.length > 2 ? path.filter((_, i) => i % 2 === 0 || i === path.length - 1) : path, 3);
}
