// A stone hearth on the bank. uFire = 1 means the computer is being kept awake.
import { HEADER, NOISE, RECT_VS, createProgram } from './gl.js';

const HEARTH_FS = `${HEADER}
${NOISE}
in vec2 vP;
out vec4 o;
uniform float uTime, uFire, uCalm;
uniform vec4 uHearth;
uniform vec3 uSky, uSun;

const vec3 FLAMELIGHT = vec3(1.0, 0.5, 0.17);

vec4 over(vec4 dst, vec4 src) { return src + dst * (1.0 - src.a); }

vec4 stone(vec2 q, vec4 s, float seed, float front, float fire, float wobble) {
  vec2 d = (q - s.xy) / s.zw;
  float e = length(d) + wobble;
  float a = smoothstep(1.03, 0.95, e);
  if (a <= 0.0) return vec4(0.0);
  vec3 n = vec3(d * 0.92, sqrt(max(0.05, 1.0 - dot(d, d) * 0.85)));
  n.xy += (vec2(noise(q * 9.0 + seed), noise(q * 9.0 + seed + 5.3)) - 0.5) * 0.9;
  n = normalize(n);
  float grain = noise(q * 42.0 + seed) * 0.45 + noise(q * 14.0 - seed) * 0.55;
  vec3 albedo = mix(vec3(0.12, 0.115, 0.125), vec3(0.3, 0.265, 0.24), grain);
  albedo *= 0.9 + 0.25 * noise(q * 3.0 + seed * 3.0);
  vec3 toFire = normalize(vec3(vec2(0.0, -0.12) - s.xy, front > 0.5 ? -0.12 : 0.55));
  float diffuse = max(dot(n, toFire), 0.0);
  float rim = front > 0.5 ? smoothstep(0.15, 0.95, -n.y) * smoothstep(0.35, 1.0, e) : 0.0;
  vec3 col = albedo * FLAMELIGHT * fire * (diffuse * 2.6 + rim * 2.4) + FLAMELIGHT * rim * fire * 0.08;
  col += albedo * uSky * (0.3 + 0.9 * max(-n.y, 0.0));
  col += albedo * uSun * max(dot(n, normalize(vec3(-0.55, -0.65, 0.5))), 0.0) * 1.1;
  col *= 1.0 - smoothstep(0.72, 1.0, e) * 0.35;
  return vec4(col * a, a);
}

vec4 logPiece(vec2 q, vec2 a, vec2 b, float r, float seed, float fire, float t, float front) {
  vec2 pa = q - a, ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  float d = length(pa - ba * h) - r + (noise(q * 22.0 + seed) - 0.5) * 0.022;
  float cover = smoothstep(0.012, -0.012, d);
  if (cover <= 0.0) return vec4(0.0);
  float side = (ba.x * pa.y - ba.y * pa.x) / (length(ba) * r) * sign(ba.x);
  float bark = noise(vec2(h * 30.0 + seed, side * 2.0));
  float groove = noise(vec2(h * 6.0, side * 7.0 + seed));
  vec3 col = mix(vec3(0.07, 0.042, 0.028), vec3(0.22, 0.135, 0.08), bark) * (0.65 + 0.55 * groove);
  col *= 0.4 + 0.6 * sqrt(clamp(1.0 - side * side, 0.0, 1.0));
  // logs behind the flames glow on their faces; the front log only catches a rim of light on top
  if (front < 0.5) col += col * FLAMELIGHT * fire * (0.6 + 2.2 * smoothstep(-0.4, 1.0, side));
  else col = col * (0.55 + 0.4 * fire) + FLAMELIGHT * fire * smoothstep(-0.35, -0.95, side) * (0.35 + 0.5 * bark);
  float heart = smoothstep(0.9, 0.08, length((q - vec2(0.0, -0.02)) * vec2(1.0, 1.6)));
  float crack = smoothstep(0.55, 0.78, noise(vec2(h * 12.0 + seed, side * 4.0 + t * 0.22)));
  col += vec3(1.0, 0.33, 0.04) * crack * heart * (0.3 + 1.1 * uFire) * (0.8 + 0.2 * sin(t * 2.0 + h * 14.0));
  float end = length(q - a) / r;
  if (end < 0.92) {
    vec3 wood = mix(vec3(0.3, 0.18, 0.09), vec3(0.45, 0.3, 0.17), step(0.5, fract(end * 3.2 + noise(q * 30.0) * 0.4)));
    col = mix(col, wood * (0.3 + FLAMELIGHT * fire * 0.9), smoothstep(0.92, 0.75, end));
  }
  return vec4(col * cover, cover);
}

float tongue(vec2 q, vec2 base, float w, float tall, float seed, float t) {
  vec2 r = q - base;
  float y = -r.y / tall;
  if (y < -0.16 || y > 1.45 || abs(r.x) > w * 2.6) return 0.0;
  float n = fbm(vec2(r.x * 3.2 + seed, r.y * 2.5 + t * 3.0));
  float lick = noise(vec2(r.x * 8.0 + seed * 3.0, r.y * 4.6 + t * 5.4));
  float x = r.x + (n - 0.5) * 0.6 * (0.18 + y) + sin(t * 2.2 + seed + y * 3.4) * 0.07 * y;
  float width = w * sqrt(clamp(1.0 - y * 0.9, 0.0, 1.0)) * mix(0.72, 1.0, smoothstep(-0.02, 0.2, y)) * smoothstep(-0.16, 0.0, y);
  return 1.0 - abs(x) / max(width, 0.012) + (lick - 0.56) * 1.15 * clamp(y, 0.0, 1.0) - y * y * 0.5;
}

float rockHeight(vec2 p) {
  return fbm(p * vec2(2.1, 3.8)) + 0.3 * abs(noise(p * vec2(5.0, 8.0) + 3.0) - 0.5);
}

void main() {
  float R = uHearth.z;
  vec2 q = (vP - uHearth.xy) / R;
  float t = uTime * (1.0 - 0.55 * uCalm);
  float flicker = 0.84 + 0.12 * noise(vec2(t * 6.4, 0.5)) + 0.09 * noise(vec2(t * 16.0, 3.5));
  float fire = uFire * flicker;
  vec4 acc = vec4(0.0);

  // a rocky tongue of the bank, sloping down into the water
  float edge = 0.14 + 0.2 * noise(vec2(q.x * 1.5, 4.0)) + 0.09 * noise(vec2(q.x * 4.6, 9.0)) + 0.025 * noise(vec2(q.x * 19.0, 2.0))
    + smoothstep(1.25, 2.9, q.x) * 1.7;
  // fade out before the edge of the quad (visible on short, narrow screens)
  float rockMask = smoothstep(-0.014, 0.014, q.y - edge) * (1.0 - smoothstep(2.2, 2.95, q.x));
  if (rockMask > 0.0) {
    float h0 = rockHeight(q);
    vec3 nrm = normalize(vec3((h0 - rockHeight(q + vec2(0.025, 0.0))) * 7.0, (h0 - rockHeight(q + vec2(0.0, 0.025))) * 7.0, 1.0));
    float grain = noise(q * 26.0);
    vec3 albedo = mix(vec3(0.05, 0.052, 0.068), vec3(0.16, 0.14, 0.135), smoothstep(0.3, 0.7, h0)) * (0.82 + 0.36 * grain);
    vec2 fq = (q - vec2(0.05, 0.4)) * vec2(0.62, 1.05);
    float warm = fire / (1.0 + dot(fq, fq) * 2.2);
    float ledge = exp(-(q.y - edge) / 0.045);
    float lit = max(dot(nrm, normalize(vec3(vec2(0.05, 0.15) - q, 0.5))), 0.0);
    vec3 rock = albedo * (0.25 + uSky * (0.8 + 1.4 * max(-nrm.y, 0.0)));
    rock += albedo * FLAMELIGHT * warm * lit * 7.0 + FLAMELIGHT * warm * ledge * 0.16;
    rock += uSky * ledge * 0.14;
    rock += albedo * uSun * max(dot(nrm, normalize(vec3(-0.5, -0.7, 0.5))), 0.0) * 1.4;
    rock *= 1.0 - smoothstep(0.55, 1.5, q.y) * 0.6;
    acc = over(acc, vec4(rock, 1.0) * rockMask);
  }
  float shade = length((q - vec2(0.02, 0.2)) / vec2(1.5, 0.44));
  acc = over(acc, vec4(0.0, 0.0, 0.0, smoothstep(1.15, 0.5, shade) * 0.55));

  const vec4 BACK[5] = vec4[5](vec4(-0.9, -0.06, 0.25, 0.18), vec4(-0.57, -0.26, 0.27, 0.19), vec4(-0.13, -0.34, 0.28, 0.17),
    vec4(0.34, -0.31, 0.26, 0.19), vec4(0.76, -0.17, 0.25, 0.19));
  // only the frontmost stone under a pixel is shaded
  float wobble = (noise(q * 6.5 + 13.1) - 0.5) * 0.34 + (noise(q * 19.0 + 7.7) - 0.5) * 0.1;
  int inner = -1;
  int edgeOf = -1;
  for (int i = 0; i < 5; i++) {
    float e = length((q - BACK[i].xy) / BACK[i].zw) + wobble;
    if (e < 0.97) inner = i;
    else if (e < 1.03) edgeOf = i;
  }
  int k = inner >= 0 ? inner : edgeOf;
  if (k >= 0) acc = over(acc, stone(q, BACK[k], float(k) * 1.7, 0.0, fire, wobble));

  vec2 gq = (q - vec2(0.02, -0.5)) * vec2(0.95, 0.7);
  acc.rgb += FLAMELIGHT * exp(-dot(gq, gq) * 1.7) * fire * 0.24;

  acc = over(acc, logPiece(q, vec2(-0.66, 0.14), vec2(0.2, -0.2), 0.085, 1.0, fire, t, 0.0));
  acc = over(acc, logPiece(q, vec2(0.66, 0.1), vec2(-0.2, -0.24), 0.078, 7.0, fire, t, 0.0));

  vec2 cq = (q - vec2(0.0, 0.04)) / vec2(0.6, 0.2);
  float cr = length(cq) + (noise(q * 7.0) - 0.5) * 0.5 + (noise(q * 18.0) - 0.5) * 0.3;
  float coal = smoothstep(1.02, 0.86, cr);
  if (coal > 0.0) {
    float lump = noise(q * 15.0 + 3.0);
    float hot = noise(q * 10.0 + vec2(t * 0.24, -t * 0.18)) * noise(q * 22.0 - vec2(t * 0.36, t * 0.11)) * 1.25;
    float glow = smoothstep(0.14, 0.52, hot) * (0.72 + 0.28 * sin(t * 1.4 + lump * 9.0)) * (1.0 - smoothstep(0.45, 1.0, cr) * 0.6);
    vec3 col = mix(vec3(0.028, 0.02, 0.018), vec3(0.11, 0.085, 0.075), lump);
    col += mix(vec3(0.6, 0.07, 0.01), vec3(1.0, 0.56, 0.12), smoothstep(0.3, 0.7, hot)) * glow * (0.42 + 1.2 * uFire);
    col += vec3(1.0, 0.8, 0.45) * smoothstep(0.52, 0.85, hot) * uFire * 0.55;
    acc = over(acc, vec4(col * coal, coal));
  }
  acc = over(acc, logPiece(q, vec2(-0.12, 0.25), vec2(0.47, -0.02), 0.064, 13.0, fire, t, 0.0));

  if (uFire > 0.01) {
    float grow = 0.3 + 0.7 * uFire;
    float f = tongue(q, vec2(0.02, 0.05), 0.35, 1.65 * grow, 0.0, t);
    f = max(f, tongue(q, vec2(-0.25, 0.09), 0.2, 1.0 * grow, 4.1, t * 1.08));
    f = max(f, tongue(q, vec2(0.27, 0.08), 0.19, 0.9 * grow, 9.3, t * 0.93));
    // a broad bed of flame joins the tongues over the coals
    float bed = 1.0 - length((q - vec2(0.02, 0.05)) * vec2(1.85, 5.0)) + (noise(q * 9.0 + vec2(0.0, t * 3.4)) - 0.5) * 0.8;
    f = max(f, bed * 0.8 * grow);
    f *= 0.55 + 0.45 * flicker;
    vec3 fc = mix(vec3(0.6, 0.06, 0.01), vec3(1.0, 0.34, 0.02), smoothstep(0.05, 0.36, f));
    fc = mix(fc, vec3(1.0, 0.66, 0.14), smoothstep(0.34, 0.66, f));
    fc = mix(fc, vec3(1.0, 0.95, 0.74), smoothstep(0.66, 1.0, f));
    float alpha = smoothstep(-0.02, 0.46, f) * uFire;
    acc.rgb = fc * alpha * 1.08 + acc.rgb * (1.0 - alpha * 0.72);
    acc.a = alpha * 0.72 + acc.a * (1.0 - alpha * 0.72);
    vec2 bq = (q - vec2(0.02, 0.02)) / vec2(0.34, 0.085);
    acc.rgb += vec3(0.12, 0.2, 0.62) * exp(-dot(bq, bq)) * 0.32 * uFire;
  }
  acc = over(acc, logPiece(q, vec2(-0.46, 0.17), vec2(0.34, 0.09), 0.07, 21.0, fire, t, 1.0));

  const vec4 FRONT[5] = vec4[5](vec4(-0.99, 0.15, 0.27, 0.2), vec4(-0.62, 0.32, 0.31, 0.21), vec4(-0.13, 0.42, 0.34, 0.2),
    vec4(0.39, 0.38, 0.31, 0.21), vec4(0.85, 0.21, 0.29, 0.21));
  inner = -1;
  edgeOf = -1;
  for (int i = 0; i < 5; i++) {
    float e = length((q - FRONT[i].xy) / FRONT[i].zw) + wobble;
    if (e < 0.97) inner = i;
    else if (e < 1.03) edgeOf = i;
  }
  k = inner >= 0 ? inner : edgeOf;
  if (k >= 0) acc = over(acc, stone(q, FRONT[k], 11.0 + float(k) * 2.3, 1.0, fire, wobble));

  float up = -q.y;
  if (up > 0.25 && up < 3.2) {
    float x = q.x - sin(up * 1.8 - t * 0.55) * 0.14 * up - up * up * 0.045;
    float w = 0.12 + up * 0.2;
    float n = fbm(vec2(q.x * 2.3 - t * 0.09, q.y * 1.5 + t * 0.48));
    float body = smoothstep(w, w * 0.15, abs(x)) * smoothstep(0.4, 0.84, n) * smoothstep(3.2, 1.3, up) * smoothstep(0.25, 0.9, up);
    float a = body * mix(0.6, 0.13, uFire);
    acc = over(acc, vec4((vec3(0.34, 0.35, 0.4) + uSky * 0.6) * a, a));
  }
  o = acc;
}
`;

const EMBER_VS = `${HEADER}
layout(location = 0) in vec4 aSeed;
uniform vec2 uView;
uniform vec4 uHearth;
uniform float uTime, uFire, uDpr, uCalm, uRise;
out vec4 vColor;
void main() {
  float R = uHearth.z;
  float life = fract(uTime * (0.2 + aSeed.x * 0.4) * (1.0 - 0.5 * uCalm) + aSeed.y);
  float sway = sin(uTime * 2.1 + aSeed.w * 30.0 + life * 6.5) * R * 0.34 * life;
  vec2 p = uHearth.xy + vec2((aSeed.z - 0.5) * R * 0.7 + sway + life * life * R * 0.6,
    -R * 0.25 - life * R * (1.6 + aSeed.w * 2.6) * uRise);
  float flick = 0.55 + 0.45 * sin(uTime * 18.0 + aSeed.w * 91.0);
  float a = smoothstep(0.0, 0.07, life) * pow(1.0 - life, 1.25) * uFire * flick;
  vColor = vec4(mix(vec3(1.0, 0.8, 0.38), vec3(1.0, 0.26, 0.04), smoothstep(0.08, 0.8, life)) * a * 1.6, 0.0);
  gl_Position = vec4(p / uView * 2.0 - 1.0, 0.0, 1.0);
  gl_Position.y = -gl_Position.y;
  gl_PointSize = max(1.0, mix(3.6, 1.3, life) * (R / 92.0) * uDpr);
}
`;

const EMBER_FS = `${HEADER}
in vec4 vColor;
out vec4 o;
void main() {
  o = vColor * smoothstep(1.0, 0.15, length(gl_PointCoord - 0.5) * 2.0);
}
`;

const EMBERS = 64;

/** art: {fragment, embers, rise} draws the theme's own fire; without it, a stone campfire. */
export function createHearth(gl, quad, art) {
  const hearth = createProgram(gl, RECT_VS, art?.fragment ? `${HEADER}\n${NOISE}\n${art.fragment}` : HEARTH_FS);
  const embers = createProgram(gl, EMBER_VS, EMBER_FS);
  const count = Math.min(EMBERS, art?.embers ?? EMBERS);
  const seeds = new Float32Array(EMBERS * 4);
  for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random();
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, seeds, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  return {
    /** f: frame info; place: {x, y, r} in CSS px; level: 0 banked .. 1 lit. */
    draw(f, place, level) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(hearth.program);
      let u = hearth.u;
      const top = Math.max(0, place.y - place.r * 3.3);
      gl.uniform4f(u.uRect, 0, top, place.x + place.r * 3.0, f.height - top);
      gl.uniform2f(u.uView, f.width, f.height);
      gl.uniform1f(u.uTime, f.time);
      gl.uniform1f(u.uFire, level);
      gl.uniform1f(u.uCalm, f.calm);
      gl.uniform4f(u.uHearth, place.x, place.y, place.r, 0);
      gl.uniform3f(u.uSky, f.grade.mid[0], f.grade.mid[1], f.grade.mid[2]);
      const day = Math.max(0, 1 - f.grade.night) * f.grade.exposure;
      gl.uniform3f(u.uSun, f.grade.light[0] * day, f.grade.light[1] * day, f.grade.light[2] * day);
      quad.draw();

      if (level > 0.02) {
        gl.useProgram(embers.program);
        u = embers.u;
        gl.uniform2f(u.uView, f.width, f.height);
        gl.uniform4f(u.uHearth, place.x, place.y, place.r, 0);
        gl.uniform1f(u.uTime, f.time);
        gl.uniform1f(u.uFire, level);
        gl.uniform1f(u.uDpr, f.dpr);
        gl.uniform1f(u.uCalm, f.calm);
        gl.uniform1f(u.uRise, art?.rise ?? 1);
        gl.bindVertexArray(vao);
        gl.drawArrays(gl.POINTS, 0, f.calm ? Math.ceil(count / 4) : count);
      }
    },
  };
}
