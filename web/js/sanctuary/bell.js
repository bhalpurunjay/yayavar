// The temple bell: a pendulum with a clapper, shaded as a turned bronze form.
import { HEADER, NOISE, createProgram, createTexture, bindTexture } from './gl.js';

const VS = `${HEADER}
layout(location = 0) in vec2 aPos;
uniform vec2 uView, uPivot;
uniform float uAngle, uH, uChain;
out vec2 vLocal;
void main() {
  vLocal = vec2((aPos.x - 0.5) * 1.5 * uH, mix(-6.0, uChain + 1.36 * uH, aPos.y));
  float c = cos(uAngle), s = sin(uAngle);
  vec2 p = uPivot + vec2(vLocal.x * c + vLocal.y * s, -vLocal.x * s + vLocal.y * c);
  gl_Position = vec4(p / uView * 2.0 - 1.0, 0.0, 1.0);
  gl_Position.y = -gl_Position.y;
}
`;

const FS = `${HEADER}
${NOISE}
in vec2 vLocal;
out vec4 o;
uniform float uH, uChain, uAngle, uClapper, uGlow, uFire, uAlpha;
uniform vec3 uSky, uGround, uLightCol;
uniform sampler2D uOm;

const vec3 BRONZE = vec3(0.74, 0.5, 0.22);

vec4 over(vec4 dst, vec4 src) { return src + dst * (1.0 - src.a); }

float profile(float t) {
  if (t <= 0.0) return 0.0;
  float d = min(t / 0.14, 1.0);
  float r = 0.218 * sqrt(d * (2.0 - d));
  r = mix(r, 0.25, smoothstep(0.14, 0.34, t));
  r = mix(r, 0.276, smoothstep(0.34, 0.66, t));
  r = mix(r, 0.34, smoothstep(0.62, 0.88, t));
  r = mix(r, 0.43, smoothstep(0.83, 0.985, t));
  return r;
}

vec3 toWorld(vec3 n) {
  float c = cos(uAngle), s = sin(uAngle);
  return vec3(n.x * c + n.y * s, -n.x * s + n.y * c, n.z);
}

vec3 metal(vec3 n, vec3 base) {
  vec3 N = normalize(toWorld(n));
  vec3 R = vec3(2.0 * N.z * N.xy, 2.0 * N.z * N.z - 1.0);
  vec3 env = mix(uGround, uSky, smoothstep(0.35, -0.55, R.y));
  float warmStrip = (R.x + 0.55) * 4.2;
  float coolStrip = (R.x - 0.7) * 5.5;
  env += vec3(1.0, 0.84, 0.58) * exp(-warmStrip * warmStrip) * 0.5 + uLightCol * exp(-coolStrip * coolStrip) * 0.28;
  float diffuse = max(dot(N, normalize(vec3(-0.45, -0.6, 0.66))), 0.0);
  vec3 col = base * (0.08 + 0.36 * diffuse) + base * env * 0.95;
  float dhuni = max(dot(N, normalize(vec3(-0.8, 0.55, 0.24))), 0.0);
  col += base * vec3(1.0, 0.45, 0.14) * dhuni * dhuni * uFire * 0.55;
  float spec = pow(max(dot(N, normalize(vec3(-0.34, -0.42, 0.84))), 0.0), 48.0);
  col += mix(vec3(1.0, 0.9, 0.68), uLightCol, 0.35) * spec * 0.85;
  float rim = pow(1.0 - clamp(N.z, 0.0, 1.0), 3.0);
  col += uSky * rim * 0.55;
  col += vec3(1.0, 0.72, 0.32) * uGlow * (0.18 + 0.4 * rim);
  return col;
}

float stadium(vec2 p, float half_, float r) {
  p.y -= clamp(p.y, -half_, half_);
  return length(p) - r;
}

void main() {
  float H = uH;
  float u = vLocal.x;
  float v = vLocal.y;
  vec4 acc = vec4(0.0);
  float top = uChain;
  float t = (v - top) / H;

  // soft halo so the bell reads against bright sky
  float body0 = abs(u) - profile(clamp(t, 0.02, 1.0)) * H;
  float outside = max(body0, max(top - v, v - top - H));
  acc = vec4(0.0, 0.0, 0.0, exp(-max(outside, 0.0) / (0.11 * H)) * 0.2 * smoothstep(top - 0.4 * H, top + 0.1 * H, v));

  // chain
  if (v < top - 0.05 * H) {
    float pitch = 0.1 * H, half_ = 0.031 * H, ring = 0.04 * H, wire = 0.013 * H;
    float i0 = floor(v / pitch);
    for (int k = -1; k <= 1; k++) {
      float i = i0 + float(k);
      float vc = (i + 0.5) * pitch;
      if (vc < -pitch || vc > top - 0.11 * H) continue;
      vec2 q = vec2(u, v - vc);
      bool faceOn = mod(i, 2.0) < 0.5;
      float d = faceOn ? abs(stadium(q, half_, ring)) - wire : stadium(q, half_ + ring * 0.75, 0.0) - wire * 1.15;
      float cover = smoothstep(0.7, -0.7, d);
      if (cover <= 0.0) continue;
      vec2 radial = faceOn ? normalize(q - vec2(0.0, clamp(q.y, -half_, half_)) + 1e-4) * sign(stadium(q, half_, ring)) : vec2(sign(q.x), 0.0);
      float off = clamp((d + wire) / wire, 0.0, 1.0);
      vec3 n = normalize(vec3(radial * off, sqrt(max(0.05, 1.0 - off * off))));
      acc = over(acc, vec4(metal(n, BRONZE * 0.58) * cover, cover));
    }
  }

  // crown loop
  {
    vec2 q = vec2(u, v - (top - 0.052 * H));
    float len = length(q);
    float wire = 0.024 * H;
    float d = abs(len - 0.068 * H) - wire;
    float cover = smoothstep(0.7, -0.7, d);
    if (cover > 0.0) {
      float off = clamp((len - 0.068 * H) / wire, -1.0, 1.0);
      vec3 n = vec3(q / max(len, 1e-3) * off, sqrt(max(0.05, 1.0 - off * off)));
      acc = over(acc, vec4(metal(n, BRONZE * 0.85) * cover, cover));
    }
  }

  float lipV = top + H;
  float lipR = profile(1.0) * H;
  float lipY = lipR * 0.19;
  float e = length(vec2(u / lipR, (v - lipV) / lipY));
  // the dark inside of the mouth, seen from below
  if (v >= lipV - 1.0 && e < 1.05) {
    float cover = smoothstep(1.02, 0.97, e);
    float depth = clamp((v - lipV) / lipY, 0.0, 1.0);
    vec3 inside = mix(vec3(0.035, 0.022, 0.014), vec3(0.2, 0.12, 0.05) + vec3(0.18, 0.07, 0.01) * uFire, depth * depth);
    inside += uSky * 0.04;
    acc = over(acc, vec4(inside * cover, cover));
  }

  // body of the bell
  if (t >= 0.0 && t <= 1.0) {
    float r = profile(t) * H;
    float d = abs(u) - r;
    float cover = smoothstep(0.75, -0.75, d) * smoothstep(-0.6, 0.6, v - top);
    if (cover > 0.0) {
      float x = clamp(u / max(r, 1.0), -1.0, 1.0);
      float slope = (profile(t + 0.006) - profile(max(t - 0.006, 0.0))) / 0.012;
      vec3 n = normalize(vec3(x, -slope * 0.9, sqrt(max(0.0, 1.0 - x * x)) + 0.02));
      float ridge = 0.0;
      float groove = 0.0;
      float bands[4] = float[4](0.2, 0.245, 0.77, 0.905);
      for (int i = 0; i < 4; i++) {
        float k = (t - bands[i]) / 0.014;
        float b = exp(-k * k);
        n.y += k * b * 0.95;
        ridge += b;
        float g = (t - bands[i] - 0.022) / 0.007;
        groove += exp(-g * g);
      }
      float grain = fbm(vec2(x * 4.0 + 7.0, t * 9.0));
      vec3 base = BRONZE * (0.9 + 0.2 * noise(vec2(asin(x) * 40.0, t * 160.0)));
      base = mix(base, vec3(0.34, 0.4, 0.27), smoothstep(0.56, 0.8, grain) * 0.45 * (1.0 - ridge));
      vec3 col = metal(normalize(n), base);
      col *= 1.0 - clamp(groove, 0.0, 1.0) * 0.38;
      col += BRONZE * ridge * 0.08;
      if (t > 0.34 && t < 0.68 && abs(x) < 0.96) {
        vec2 om = vec2(asin(x) / 1.25 + 0.5, (t - 0.34) / 0.34);
        float m = texture(uOm, om).r;
        float lifted = texture(uOm, om + vec2(0.014, 0.022)).r;
        col *= 1.0 - m * 0.22;
        col += vec3(1.0, 0.84, 0.52) * max(m - lifted, 0.0) * 0.55;
        col -= vec3(0.2) * max(lifted - m, 0.0);
      }
      acc = over(acc, vec4(col * cover, cover));
    }
  }

  // lip: a thick rounded rim
  {
    float d = (e - 0.97) * min(lipR, lipY * 3.0);
    float w = max(2.0, 0.028 * H);
    float cover = smoothstep(w + 0.8, w - 0.8, abs(d)) * step(lipV - lipY * 0.3, v);
    if (cover > 0.0) {
      float x = clamp(u / lipR, -1.0, 1.0);
      float off = clamp(d / w, -1.0, 1.0);
      vec3 n = normalize(vec3(x, off * 0.8 + 0.1, sqrt(max(0.05, 1.0 - x * x)) * sqrt(max(0.1, 1.0 - off * off))));
      acc = over(acc, vec4(metal(n, BRONZE * 1.05) * cover, cover));
    }
  }

  // clapper hanging below the mouth
  {
    vec2 hinge = vec2(0.0, top + 0.46 * H);
    vec2 ball = hinge + vec2(sin(uClapper), cos(uClapper)) * 0.68 * H;
    if (v > lipV - 0.01 * H) {
      vec2 pa = vLocal - hinge, ba = ball - hinge;
      float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
      float d = length(pa - ba * h) - 0.018 * H;
      float cover = smoothstep(0.7, -0.7, d);
      if (cover > 0.0) acc = over(acc, vec4(vec3(0.17, 0.11, 0.06) * cover, cover));
    }
    vec2 q = vLocal - ball;
    float rb = 0.072 * H;
    float len = length(q);
    float cover = smoothstep(rb + 0.75, rb - 0.75, len);
    if (cover > 0.0) {
      vec3 n = vec3(q / rb, sqrt(max(0.0, 1.0 - dot(q, q) / (rb * rb))));
      float below = smoothstep(lipV - 2.0, lipV + 2.0, v);
      vec3 col = metal(normalize(n), BRONZE * 0.66) * mix(0.35, 1.0, below);
      acc = over(acc, vec4(col * cover, cover));
    }
  }

  o = acc * uAlpha;
}
`;

const LIMIT = 0.42;

/** emblem: { draw(context2d, size), ready?() } engraves the theme's motif; without one the bell is plain. */
export function createBell(gl, quad, onStrike, emblem) {
  const program = createProgram(gl, VS, FS);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  let om = null;

  function engrave() {
    const c = canvas.getContext('2d');
    c.globalCompositeOperation = 'source-over';
    c.globalAlpha = 1;
    c.fillStyle = '#000';
    c.fillRect(0, 0, 256, 256);
    if (emblem) {
      c.fillStyle = c.strokeStyle = '#fff';
      // a soft edge for the engraving, without canvas filters
      c.globalCompositeOperation = 'lighter';
      c.globalAlpha = 1 / 9;
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          c.save();
          c.translate(dx * 1.6, dy * 1.6);
          emblem.draw(c, 256);
          c.restore();
        }
      }
    }
    if (om) gl.deleteTexture(om);
    om = createTexture(gl, { source: canvas });
  }
  engrave();
  emblem?.ready?.()?.then(() => { if (!gl.isContextLost()) engrave(); }, () => {});

  const motion = { angle: 0.04, velocity: 0, clapper: 0, clapperVelocity: 0, glow: 0, sinceStrike: 9, side: 1 };

  function strike(strength) {
    motion.sinceStrike = 0;
    motion.glow = Math.min(1, 0.35 + strength * 0.65);
    onStrike(strength);
  }

  return {
    motion,
    ring(strength = 1) {
      motion.side = -motion.side;
      motion.velocity += motion.side * 1.55 * strength;
      motion.clapperVelocity -= motion.side * 4.5;
      strike(strength);
    },
    /** A passing pointer pushes the bell; a brisk flick rings it. */
    push(vx) {
      const kick = Math.max(-2.4, Math.min(2.4, vx / 620));
      motion.velocity += kick * 0.55;
      if (Math.abs(kick) > 0.9 && motion.sinceStrike > 0.6) strike(Math.min(1, Math.abs(kick) / 2.2));
    },
    update(dt, wind) {
      motion.sinceStrike += dt;
      motion.glow *= Math.exp(-dt * 2.4);
      const steps = Math.ceil(dt / (1 / 120));
      const h = dt / steps;
      for (let i = 0; i < steps; i++) {
        const a = -8.2 * Math.sin(motion.angle) - 0.42 * motion.velocity + wind * 0.06;
        motion.velocity += a * h;
        motion.angle += motion.velocity * h;
        const ca = -21 * Math.sin(motion.angle + motion.clapper) - 1.2 * motion.clapperVelocity - a;
        motion.clapperVelocity += ca * h;
        motion.clapper += motion.clapperVelocity * h;
        if (Math.abs(motion.clapper) > LIMIT) {
          motion.clapper = Math.sign(motion.clapper) * LIMIT;
          const speed = Math.abs(motion.clapperVelocity);
          if (speed > 1.6 && motion.sinceStrike > 0.34) strike(Math.min(0.8, speed / 6));
          motion.clapperVelocity *= -0.4;
        }
      }
    },
    /** place: {x, y, chain, height} of the pivot and proportions, CSS px. */
    draw(f, place, fire, alpha) {
      if (alpha <= 0.001) return;
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(program.program);
      const u = program.u;
      const g = f.grade;
      gl.uniform2f(u.uView, f.width, f.height);
      gl.uniform2f(u.uPivot, place.x, place.y);
      gl.uniform1f(u.uAngle, motion.angle);
      gl.uniform1f(u.uClapper, motion.clapper);
      gl.uniform1f(u.uH, place.height);
      gl.uniform1f(u.uChain, place.chain);
      gl.uniform1f(u.uGlow, motion.glow);
      gl.uniform1f(u.uFire, fire);
      gl.uniform1f(u.uAlpha, alpha);
      const night = g.night;
      gl.uniform3f(u.uSky, g.mid[0] * 0.8 + 0.22 - night * 0.08, g.mid[1] * 0.8 + 0.2 - night * 0.07, g.mid[2] * 0.8 + 0.2 - night * 0.04);
      gl.uniform3f(u.uGround, 0.09, 0.065, 0.05);
      gl.uniform3fv(u.uLightCol, g.light);
      bindTexture(gl, 0, om, u.uOm);
      quad.draw();
    },
  };
}
