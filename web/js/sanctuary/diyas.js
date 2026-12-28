// Oil lamps set on the water (with the theme's petals), drifting downstream until they fade.
import { HEADER, NOISE, RECT_VS, createProgram } from './gl.js';

const FS = `${HEADER}
${NOISE}
in vec2 vP;
out vec4 o;
uniform vec4 uDiya;
uniform float uTime, uSeed, uNight, uCalm, uWet;
uniform vec3 uPetalA, uPetalB;
uniform int uPetals;

vec4 over(vec4 dst, vec4 src) { return src + dst * (1.0 - src.a); }

// A teardrop flame rising from the origin, in lamp units.
vec4 flame(vec2 p, float sway) {
  float y = -p.y / 1.3;
  if (y < -0.16 || y > 1.05) return vec4(0.0);
  float x = p.x - sway * y * y;
  float w = 0.27 * sqrt(clamp((y + 0.16) / 0.4, 0.0, 1.0)) * pow(clamp(1.0 - y, 0.0, 1.0), 0.75);
  float d = abs(x) - w;
  float a = smoothstep(0.05, -0.06, d);
  float core = clamp(1.0 - abs(x) / max(w, 0.02), 0.0, 1.0);
  vec3 col = mix(vec3(1.0, 0.42, 0.04), vec3(1.0, 0.78, 0.28), smoothstep(0.08, 0.55, core));
  col = mix(col, vec3(1.0, 0.98, 0.88), smoothstep(0.45, 0.95, core) * (1.0 - y * 0.55));
  col = mix(vec3(0.2, 0.3, 0.85), col, smoothstep(-0.08, 0.16, y));
  return vec4(col * a, a * 0.92);
}

vec4 petal(vec2 q, float i, float t, float behind) {
  float angle = i * 0.8976 + uSeed * 6.3 + sin(t * 0.31 + i) * 0.22;
  if ((sin(angle) < 0.0) != (behind > 0.5)) return vec4(0.0);
  float radius = 1.45 + hash12(vec2(i + 3.0, floor(uSeed * 977.0))) * 1.0;
  vec2 c = vec2(cos(angle) * radius, 0.42 + sin(angle) * 0.38 + sin(t * 1.3 + i * 2.0) * 0.035);
  vec2 d = q - c;
  float r = angle * 1.9 + i;
  d = mat2(cos(r), -sin(r), sin(r), cos(r)) * d;
  float e = length(d / vec2(0.25, 0.12));
  float a = smoothstep(1.1, 0.75, e);
  if (a <= 0.0) return vec4(0.0);
  vec3 col = mod(i, 3.0) < 1.0 ? uPetalA : uPetalB;
  float lit = 0.45 + 0.75 * exp(-dot(c - vec2(0.9, -0.3), c - vec2(0.9, -0.3)) * 0.18);
  col *= lit * (0.85 + 0.25 * (1.0 - e));
  return vec4(col * a, a);
}

vec4 bowl(vec2 q) {
  float rim = length(q / vec2(1.0, 0.3)) - 1.0;
  float belly = q.y >= 0.0 ? length(q / vec2(1.0, 0.66)) - 1.0 : 10.0;
  // the pinched spout that holds the wick
  float spout = max(abs(q.y + (q.x - 1.0) * 0.12) - 0.22 * (1.42 - q.x), max(0.6 - q.x, q.x - 1.4));
  float d = min(min(rim, belly), spout * 2.2);
  float a = smoothstep(0.06, -0.03, d);
  if (a <= 0.0) return vec4(0.0);
  float side = clamp(q.x, -1.0, 1.0);
  vec3 clay = vec3(0.52, 0.22, 0.09) * (0.9 + 0.2 * noise(q * 14.0 + uSeed * 31.0));
  vec3 col = clay * (0.3 + 0.55 * smoothstep(0.66, 0.0, q.y)) * (0.8 + 0.3 * side);
  col += vec3(1.0, 0.55, 0.2) * 0.35 * smoothstep(0.3, -0.05, q.y) * smoothstep(-0.5, 1.2, q.x);
  float band = abs(q.y - 0.27 + q.x * q.x * 0.06);
  col *= 1.0 - smoothstep(0.035, 0.0, band) * 0.35;
  col += vec3(0.5, 0.25, 0.1) * smoothstep(0.035, 0.0, abs(band - 0.07)) * 0.3;
  float oil = length((q - vec2(0.05, 0.02)) / vec2(0.82, 0.21));
  if (oil < 1.0) {
    vec3 liquid = vec3(0.2, 0.09, 0.02) + vec3(0.9, 0.55, 0.15) * exp(-dot(q - vec2(0.75, 0.0), q - vec2(0.75, 0.0)) * 5.0);
    col = mix(col, liquid, smoothstep(1.0, 0.9, oil));
  }
  float lip = smoothstep(0.16, 0.0, abs(rim + 0.05));
  col += vec3(1.0, 0.62, 0.28) * lip * (q.y < 0.05 ? 0.45 : 0.62) * (0.4 + 0.6 * smoothstep(-1.0, 1.0, q.x));
  return vec4(col * a, a);
}

void main() {
  vec2 q = (vP - uDiya.xy) / uDiya.z;
  float t = uTime + uSeed * 17.0;
  float flick = noise(vec2(t * 7.5, uSeed * 9.0));
  float sway = (noise(vec2(t * 2.2, uSeed * 5.0 + 3.0)) - 0.5) * 0.5 * (1.0 - 0.7 * uCalm);
  float tall = 0.9 + flick * 0.24;
  vec2 wick = vec2(1.12, -0.14);
  vec4 acc = vec4(0.0);

  float shadow = length((q - vec2(0.0, 0.5)) / vec2(1.55, 0.34));
  acc = over(acc, vec4(0.0, 0.006, 0.012, 1.0) * smoothstep(1.2, 0.25, shadow) * 0.5);

  if (q.y > 0.55 && uWet > 0.5) {
    float wobble = (noise(vec2(q.y * 4.0 - t * 3.2, uSeed * 7.0)) - 0.5) * 0.5 * (q.y - 0.45);
    vec2 m = vec2(q.x + wobble, 1.14 - q.y);
    float fade = exp(-(q.y - 0.55) * 0.85) * (0.45 + 0.55 * smoothstep(0.35, 0.65, noise(vec2(q.y * 8.0 - t * 4.4, uSeed * 3.0))));
    acc = over(acc, bowl(m) * vec4(vec3(0.6), 1.0) * fade * 0.55);
    acc = over(acc, flame((m - wick) / vec2(1.0, tall), sway) * fade * 0.8);
  }

  for (int i = 0; i < uPetals; i++) acc = over(acc, petal(q, float(i), t, 1.0));
  acc = over(acc, bowl(q));
  float stem = max(abs(q.x - 1.11 + (q.y + 0.05) * 0.1) - 0.035, max(-q.y - 0.17, q.y - 0.02));
  acc = over(acc, vec4(0.08, 0.04, 0.02, 1.0) * smoothstep(0.02, -0.02, stem));
  acc = over(acc, flame((q - wick) / vec2(1.0, tall), sway));
  for (int i = 0; i < uPetals; i++) acc = over(acc, petal(q, float(i), t, 0.0));

  vec2 h = q - wick - vec2(0.0, -0.5);
  float halo = exp(-dot(h, h) * 0.9) * 0.3 + exp(-dot(h, h) * 0.22) * 0.1;
  acc.rgb += vec3(1.0, 0.55, 0.18) * halo * (0.85 + 0.55 * uNight) * (0.82 + 0.3 * flick);
  o = acc * uDiya.w;
}
`;

const MAX = 9;
const LIVE = 8;

/** petals: two petal colours floating around each lamp, or null for a lamp on its own. */
export function createDiyas(gl, quad, petals) {
  const program = createProgram(gl, RECT_VS, FS);
  const lamps = Array.from({ length: MAX }, () => ({ on: false, x: 0, y: 0, age: 0, life: 0, seed: 0, depth: 1, glow: 0, drop: 0 }));
  const order = new Int32Array(MAX);
  let ordered = 0;

  function sort() {
    ordered = 0;
    for (let i = 0; i < MAX; i++) {
      if (!lamps[i].on) continue;
      let j = ordered++;
      while (j > 0 && lamps[order[j - 1]].y > lamps[i].y) {
        order[j] = order[j - 1];
        j--;
      }
      order[j] = i;
    }
  }

  return {
    get count() { return ordered; },
    /** Sets a lamp on the water; the oldest one starts to fade when the river is full. */
    place(x, y, depth) {
      let free = null;
      let oldest = null;
      let live = 0;
      for (const lamp of lamps) {
        if (!lamp.on) free ??= lamp;
        else {
          if (lamp.life - lamp.age > 3) live++;
          if (!oldest || lamp.age > oldest.age) oldest = lamp;
        }
      }
      if (live >= LIVE && oldest) oldest.life = Math.min(oldest.life, oldest.age + 3);
      const lamp = free || oldest;
      Object.assign(lamp, { on: true, x, y, age: 0, life: 70 + Math.random() * 20, seed: Math.random(), depth, glow: 0, drop: 0 });
      sort();
      return lamp;
    },
    update(dt, f) {
      let changed = false;
      for (const lamp of lamps) {
        if (!lamp.on) continue;
        lamp.age += dt;
        // lamps drift on water and stay put on stone
        const water = f.wet > 0.5;
        const speed = water ? (9 + 17 * lamp.depth) * f.scale * (f.calm ? 0.4 : 1) : 0;
        lamp.x += speed * (1 + 0.25 * Math.sin(lamp.age * 0.37 + lamp.seed * 6)) * dt;
        if (water) lamp.y += Math.sin(lamp.age * 0.23 + lamp.seed * 12) * 1.6 * f.scale * dt;
        const left = lamp.life - lamp.age;
        const edge = Math.min(1, Math.max(0, (f.width + 40 - lamp.x) / 160));
        lamp.glow = Math.min(1, lamp.age / 1.1) * Math.min(1, Math.max(0, left / 6)) * edge;
        const settle = Math.min(1, lamp.age / 0.9);
        lamp.drop = (1 - settle) * (1 - settle) * (water ? 18 : 6) * lamp.depth * f.scale;
        if (left <= 0 || lamp.x > f.width + 60) {
          lamp.on = false;
          changed = true;
        }
      }
      if (changed) sort();
    },
    /** Keeps floating lamps on the water after the layout changes. */
    keepAfloat(minY, maxY) {
      for (const lamp of lamps) if (lamp.on) lamp.y = Math.min(maxY, Math.max(minY, lamp.y));
      sort();
    },
    /** Lamp positions for the river shader: x, y, intensity, depth; unused slots are dark. */
    write(out) {
      out.fill(0);
      for (let i = 0; i < ordered; i++) {
        const lamp = lamps[order[i]];
        out[i * 4] = lamp.x;
        out[i * 4 + 1] = lamp.y;
        out[i * 4 + 2] = lamp.glow;
        out[i * 4 + 3] = lamp.depth;
      }
    },
    draw(f) {
      if (!ordered) return;
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(program.program);
      const u = program.u;
      gl.uniform2f(u.uView, f.width, f.height);
      gl.uniform1f(u.uTime, f.time);
      gl.uniform1f(u.uNight, f.grade.night);
      gl.uniform1f(u.uCalm, f.calm);
      gl.uniform1f(u.uWet, f.wet);
      gl.uniform1i(u.uPetals, petals ? 7 : 0);
      if (petals) {
        gl.uniform3fv(u.uPetalA, petals[0]);
        gl.uniform3fv(u.uPetalB, petals[1] || petals[0]);
      }
      for (let i = 0; i < ordered; i++) {
        const lamp = lamps[order[i]];
        const size = 21 * f.scale * lamp.depth;
        const bob = Math.sin(lamp.age * 2.1 + lamp.seed * 6) * 1.2 * f.scale;
        const y = lamp.y - lamp.drop + bob;
        gl.uniform4f(u.uRect, lamp.x - size * 4.2, y - size * 3.4, size * 8.4, size * 7.4);
        gl.uniform4f(u.uDiya, lamp.x, y, size, lamp.glow);
        gl.uniform1f(u.uSeed, lamp.seed);
        quad.draw();
      }
    },
  };
}
