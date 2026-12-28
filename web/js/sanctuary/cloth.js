// Bunting on a sagging cord, tied threads and the bell's iron bracket (colours come from the theme).
// Verlet cords; every vertex is rewritten into one preallocated buffer.
import { HEADER, createProgram } from './gl.js';

const VS = `${HEADER}
layout(location = 0) in vec2 aPos;
layout(location = 1) in vec4 aColor;
layout(location = 2) in vec2 aEdge;
uniform vec2 uView;
out vec4 vColor;
out vec2 vEdge;
void main() {
  vColor = aColor;
  vEdge = aEdge;
  gl_Position = vec4(aPos / uView * 2.0 - 1.0, 0.0, 1.0);
  gl_Position.y = -gl_Position.y;
}
`;

const FS = `${HEADER}
in vec4 vColor;
in vec2 vEdge;
out vec4 o;
uniform vec3 uTint;
uniform float uAlpha;
void main() {
  float cover = clamp(min(vEdge.x, 1.0 - vEdge.x) * vEdge.y + 0.5, 0.0, 1.0);
  float a = vColor.a * cover * uAlpha;
  o = vec4(vColor.rgb * uTint * a, a);
}
`;

const STRIDE = 8;
const MAX_VERTICES = 3200;
const ROPE_POINTS = 26;
const THREAD_POINTS = 12;
const FLAG_ROWS = 7;

function cord(points) {
  return {
    n: points,
    x: new Float32Array(points), y: new Float32Array(points),
    px: new Float32Array(points), py: new Float32Array(points),
    length: 10, pinEnd: false,
  };
}

function lay(c, x0, y0, x1, y1, slack) {
  for (let i = 0; i < c.n; i++) {
    const s = i / (c.n - 1);
    c.x[i] = c.px[i] = x0 + (x1 - x0) * s;
    c.y[i] = c.py[i] = y0 + (y1 - y0) * s;
  }
  c.length = (Math.hypot(x1 - x0, y1 - y0) * slack) / (c.n - 1);
}

function step(c, dt, gravity, wind, damping) {
  const last = c.pinEnd ? c.n - 1 : c.n;
  for (let i = 1; i < last; i++) {
    const x = c.x[i];
    const y = c.y[i];
    c.x[i] += (x - c.px[i]) * damping + wind * dt * dt;
    c.y[i] += (y - c.py[i]) * damping + gravity * dt * dt;
    c.px[i] = x;
    c.py[i] = y;
  }
  for (let k = 0; k < 8; k++) {
    for (let i = 0; i < c.n - 1; i++) {
      const dx = c.x[i + 1] - c.x[i];
      const dy = c.y[i + 1] - c.y[i];
      const d = Math.hypot(dx, dy) || 1;
      const slip = (d - c.length) / d;
      const pinA = i === 0;
      const pinB = c.pinEnd && i + 1 === c.n - 1;
      const wa = pinA ? 0 : pinB ? 1 : 0.5;
      const wb = pinB ? 0 : pinA ? 1 : 0.5;
      c.x[i] += dx * slip * wa;
      c.y[i] += dy * slip * wa;
      c.x[i + 1] -= dx * slip * wb;
      c.y[i + 1] -= dy * slip * wb;
    }
  }
}

function disturb(c, x, y, vx, vy, radius, amount) {
  const last = c.pinEnd ? c.n - 1 : c.n;
  for (let i = 1; i < last; i++) {
    const d = Math.hypot(c.x[i] - x, c.y[i] - y);
    if (d > radius) continue;
    const k = (1 - d / radius) * amount;
    c.x[i] += vx * k;
    c.y[i] += vy * k;
  }
}

/** motifs: { pennants: {colours, order} | null, threads: {main, accent} | null, bracket: false if a lintel replaces it } */
export function createCloth(gl, motifs) {
  const flagColours = motifs.pennants?.colours;
  const flagOrder = motifs.pennants?.order || [0];
  const main = motifs.threads?.main;
  const accent = motifs.threads?.accent || main;
  const program = createProgram(gl, VS, FS);
  const data = new Float32Array(MAX_VERTICES * STRIDE);
  const vao = gl.createVertexArray();
  const buffer = gl.createBuffer();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, STRIDE * 4, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 4, gl.FLOAT, false, STRIDE * 4, 8);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 2, gl.FLOAT, false, STRIDE * 4, 24);
  gl.bindVertexArray(null);

  const rope = cord(ROPE_POINTS);
  rope.pinEnd = true;
  let threads = [];
  let flags = [];
  let layout = null;
  let count = 0;
  let clock = 0;
  let breeze = 0;
  const tint = new Float32Array(3);

  function vertex(x, y, r, g, b, a, e, w) {
    if (count >= MAX_VERTICES) return;
    let o = count * STRIDE;
    data[o++] = x; data[o++] = y; data[o++] = r; data[o++] = g;
    data[o++] = b; data[o++] = a; data[o++] = e; data[o] = w;
    count++;
  }

  // A quad between two cross-sections (left/right points), used by ribbons and flags.
  function quadStrip(ax, ay, bx, by, cx, cy, dx, dy, c1, c2, a, w1, w2) {
    vertex(ax, ay, c1[0], c1[1], c1[2], a, 0, w1);
    vertex(bx, by, c1[0], c1[1], c1[2], a, 1, w1);
    vertex(cx, cy, c2[0], c2[1], c2[2], a, 0, w2);
    vertex(bx, by, c1[0], c1[1], c1[2], a, 1, w1);
    vertex(dx, dy, c2[0], c2[1], c2[2], a, 1, w2);
    vertex(cx, cy, c2[0], c2[1], c2[2], a, 0, w2);
  }

  const colourA = [0, 0, 0];
  const colourB = [0, 0, 0];

  function segment(x0, y0, x1, y1, width0, width1, c1, c2, alpha) {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const d = Math.hypot(dx, dy) || 1;
    const nx = -dy / d;
    const ny = dx / d;
    const h0 = width0 / 2 + 0.5;
    const h1 = width1 / 2 + 0.5;
    quadStrip(x0 + nx * h0, y0 + ny * h0, x0 - nx * h0, y0 - ny * h0, x1 + nx * h1, y1 + ny * h1, x1 - nx * h1, y1 - ny * h1,
      c1, c2, alpha, h0 * 2, h1 * 2);
  }

  const CORD = [0.33, 0.22, 0.13];
  const IRON = [0.16, 0.13, 0.11];
  const IRON_LIT = [0.52, 0.4, 0.27];

  function buildRope(s) {
    for (let i = 0; i < rope.n - 1; i++) {
      segment(rope.x[i], rope.y[i], rope.x[i + 1], rope.y[i + 1], 1.7 * s, 1.7 * s, CORD, CORD, 0.95);
    }
  }

  function ropePoint(t, out) {
    const f = Math.min(rope.n - 1.001, Math.max(0, t * (rope.n - 1)));
    const i = Math.floor(f);
    const k = f - i;
    out[0] = rope.x[i] + (rope.x[i + 1] - rope.x[i]) * k;
    out[1] = rope.y[i] + (rope.y[i + 1] - rope.y[i]) * k;
  }

  const pa = [0, 0];
  const pb = [0, 0];
  function buildFlags(s, wind) {
    for (let f = 0; f < flags.length; f++) {
      const flag = flags[f];
      ropePoint(flag.at - flag.span, pa);
      ropePoint(flag.at + flag.span, pb);
      const mx = (pa[0] + pb[0]) / 2;
      const my = (pa[1] + pb[1]) / 2 + 0.6 * s;
      const hx = (pb[0] - pa[0]) / 2;
      const hy = (pb[1] - pa[1]) / 2;
      const phase = clock * 6.2 + f * 1.9;
      const lift = Math.max(-1.1, Math.min(1.1, wind * 0.011 + Math.sin(clock * 1.3 + f * 2.3) * 0.12));
      const dx = Math.sin(lift);
      const dy = Math.cos(lift);
      const length = flag.length * s;
      const amp = (2.2 + Math.abs(wind) * 0.05) * s;
      const base = flagColours[flagOrder[f % flagOrder.length] % flagColours.length];
      let lx = mx - hx;
      let ly = my - hy;
      let rx = mx + hx;
      let ry = my + hy;
      let shade = 0.82;
      let width = Math.hypot(rx - lx, ry - ly);
      for (let j = 1; j <= FLAG_ROWS; j++) {
        const u = j / FLAG_ROWS;
        const wave = Math.sin(phase - u * 5.2) * amp * u;
        const cx = mx + dx * length * u + dy * wave;
        const cy = my + dy * length * u - dx * wave;
        const taper = (1 - u) * (1 - 0.18 * Math.sin(phase - u * 4) * u);
        const nlx = cx - hx * taper;
        const nly = cy - hy * taper;
        const nrx = cx + hx * taper;
        const nry = cy + hy * taper;
        const nshade = 0.96 + Math.cos(phase - u * 5.2) * 0.3 * u - u * 0.12;
        const nwidth = Math.hypot(nrx - nlx, nry - nly);
        for (let c = 0; c < 3; c++) {
          colourA[c] = base[c] * shade;
          colourB[c] = base[c] * nshade;
        }
        quadStrip(lx, ly, rx, ry, nlx, nly, nrx, nry, colourA, colourB, 0.94, width, nwidth);
        lx = nlx; ly = nly; rx = nrx; ry = nry; shade = nshade; width = nwidth;
      }
      segment(pa[0], pa[1] + 1.2 * s, pb[0], pb[1] + 1.2 * s, 3.2 * s, 3.2 * s, CORD, CORD, 0.9);
    }
  }

  function buildThreads(s) {
    for (let t = 0; t < threads.length; t++) {
      const c = threads[t].cord;
      for (let i = 0; i < c.n - 1; i++) {
        const first = (i * 2 + t) % 5 === 0 ? accent : main;
        const second = ((i + 1) * 2 + t) % 5 === 0 ? accent : main;
        const fray = i === c.n - 2 ? 0.7 : 1;
        segment(c.x[i], c.y[i], c.x[i + 1], c.y[i + 1], 2.3 * s, 2.3 * s * fray, first, second, 0.96);
      }
      const end = c.n - 1;
      const ex = c.x[end];
      const ey = c.y[end];
      const vx = ex - c.x[end - 1];
      const vy = ey - c.y[end - 1];
      segment(ex, ey, ex + vx * 0.8 - vy * 0.35, ey + vy * 0.8 + vx * 0.35, 1.4 * s, 0.6 * s, main, main, 0.85);
      segment(ex, ey, ex + vx * 0.8 + vy * 0.35, ey + vy * 0.8 - vx * 0.35, 1.4 * s, 0.6 * s, accent, accent, 0.8);
      const x = c.x[0];
      const y = c.y[0];
      segment(x - 3.4 * s, y - 0.5 * s, x + 3.4 * s, y + 0.5 * s, 6.5 * s, 6.5 * s, main, main, 1);
      segment(x - 1.5 * s, y - 3.6 * s, x + 1 * s, y + 3 * s, 1.6 * s, 1.6 * s, accent, accent, 1);
    }
  }

  function buildRod(s) {
    const { rod } = layout;
    segment(rod.x0, rod.y, rod.x1, rod.y, 6.5 * s, 6.5 * s, IRON, IRON, 1);
    segment(rod.x0, rod.y - 2.2 * s, rod.x1, rod.y - 2.2 * s, 1.1 * s, 1.1 * s, IRON_LIT, IRON_LIT, 0.85);
    // a small curled finial and the hook that carries the chain
    let px = rod.x0;
    let py = rod.y;
    for (let i = 1; i <= 14; i++) {
      const a = (i / 14) * Math.PI * 1.7;
      const r = (8 - i * 0.28) * s;
      const x = rod.x0 - Math.sin(a) * r;
      const y = rod.y - 8 * s + Math.cos(a) * r;
      segment(px, py, x, y, 3.4 * s, 3.4 * s, IRON, IRON_LIT, 1);
      px = x;
      py = y;
    }
    for (let i = 0; i < 10; i++) {
      const a0 = (i / 10) * Math.PI * 2;
      const a1 = ((i + 1) / 10) * Math.PI * 2;
      const hx = rod.hook;
      const hy = rod.y + 4.2 * s;
      segment(hx + Math.cos(a0) * 4 * s, hy + Math.sin(a0) * 4 * s, hx + Math.cos(a1) * 4 * s, hy + Math.sin(a1) * 4 * s,
        2 * s, 2 * s, IRON_LIT, IRON, 1);
    }
  }

  return {
    /** place: {rope:{x0,y0,x1,y1}, rod:{x0,x1,y,hook}, threads:[{x,length}], flags:number, scale} */
    setLayout(place) {
      layout = place;
      const s = place.scale;
      lay(rope, place.rope.x0, place.rope.y0, place.rope.x1, place.rope.y1, 1.05);
      flags = [];
      const flagCount = flagColours ? place.flags : 0;
      for (let i = 0; i < flagCount; i++) {
        const at = 0.07 + (0.86 * i) / Math.max(1, flagCount - 1);
        flags.push({ at, span: 0.031, length: 50 + ((i * 37) % 11) });
      }
      threads = (main ? place.threads : []).map((spec) => {
        const c = cord(THREAD_POINTS);
        lay(c, spec.x, place.rod.y + 3 * s, spec.x + 1, place.rod.y + 3 * s + spec.length, 1);
        return { cord: c, x: spec.x };
      });
      for (let i = 0; i < 90; i++) this.update(1 / 60, 0, null);
    },
    update(dt, wind, pointer, calm) {
      if (!layout) return;
      const s = layout.scale;
      const h = Math.min(dt, 1 / 30);
      clock += calm ? h * 0.3 : h;
      breeze = (wind + Math.sin(clock * 0.53) * 14 + Math.sin(clock * 1.37 + 2) * 7) * (calm ? 0.2 : 1);
      const gust = breeze;
      step(rope, h, 900 * s, gust * 2.2 * s, 0.985);
      for (let i = 0; i < threads.length; i++) {
        const own = gust + Math.sin(clock * 1.9 + i * 1.7) * 12;
        step(threads[i].cord, h, 620 * s, own * 3.4 * s, 0.975);
      }
      if (pointer && pointer.inside && (pointer.vx || pointer.vy)) {
        const vx = Math.max(-1400, Math.min(1400, pointer.vx)) * h;
        const vy = Math.max(-1400, Math.min(1400, pointer.vy)) * h;
        disturb(rope, pointer.x, pointer.y, vx, vy, 46 * s, 0.22);
        for (let i = 0; i < threads.length; i++) disturb(threads[i].cord, pointer.x, pointer.y, vx, vy, 34 * s, 0.4);
      }
    },
    draw(f, alpha) {
      if (!layout || alpha <= 0.001) return;
      const s = layout.scale;
      count = 0;
      if (flags.length) {
        buildRope(s);
        buildFlags(s, breeze);
      }
      if (motifs.bracket !== false) buildRod(s);
      buildThreads(s);
      const g = f.grade;
      for (let c = 0; c < 3; c++) tint[c] = 0.3 + 0.72 * g.tint[c] * Math.min(1.05, g.exposure);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(program.program);
      gl.uniform2f(program.u.uView, f.width, f.height);
      gl.uniform3fv(program.u.uTint, tint);
      gl.uniform1f(program.u.uAlpha, alpha);
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, count * STRIDE);
      gl.drawArrays(gl.TRIANGLES, 0, count);
      gl.bindVertexArray(null);
    },
  };
}
