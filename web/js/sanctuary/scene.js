// The backdrop pass: photograph, time-of-day grade, sky, stars, moon, cloud, mist, and below it the
// river that mirrors the view (or, under temples and towns, a stone ghat).
import { HEADER, NOISE, RECT_VS, createProgram, createTarget, createTexture, bindTexture } from './gl.js';

const BACKDROP_FS = `${HEADER}
${NOISE}
in vec2 vP;
out vec4 o;
uniform vec2 uView;
uniform float uTime, uFoot, uScale, uCalm, uWet;
uniform sampler2D uTexA, uMaskA, uMist;
uniform vec4 uFitA, uChanA;
uniform float uNative, uMaskStrength, uGain, uTame;
uniform vec3 uSkyTop, uSkyMid, uSkyLow, uTint, uAlpenCol, uMistCol, uDeep, uLightCol;
uniform float uSat, uContrast, uNight, uAlpen, uStars, uMistAmt, uSun, uRays, uExposure;
uniform float uCloud, uWisps;
uniform vec2 uLight;
uniform vec4 uMoon;
uniform float uPhase;
uniform vec4 uDiyas[9];
uniform vec4 uRings[6];
uniform vec4 uWaves[3];
uniform vec4 uFire;

const vec3 LUMA = vec3(0.299, 0.587, 0.114);

vec3 graded(vec2 p, out float sky) {
  vec2 uv = p * uFitA.xy + uFitA.zw;
  vec3 c = textureLod(uTexA, uv, 0.0).rgb;
  sky = smoothstep(0.18, 0.82, dot(textureLod(uMaskA, uv, 0.0), uChanA));
  // pixels on the ridge that still look like the sky just above belong to the sky
  vec2 up = uv - vec2(0.0, uFitA.y * 8.0);
  float rim = dot(textureLod(uMaskA, up, 0.0), uChanA) * (1.0 - smoothstep(0.1, 0.36, distance(c, textureLod(uTexA, up, 0.0).rgb)));
  sky = max(sky, rim);
  float rock = 1.0 - sky;
  c = mix(vec3(dot(c, LUMA)), c, uTame) * uGain;
  float k = 1.0 - 0.82 * uNative;
  float l = dot(c, LUMA);
  c = max(mix(vec3(l), c, mix(1.0, uSat, k)), 0.0);
  c *= mix(vec3(1.0), uTint * uExposure, k);
  c = clamp((c - 0.42) * mix(1.0, uContrast, k) + 0.42, 0.0, 1.0);
  float h = clamp(p.y / uFoot, 0.0, 1.0);
  vec3 skyCol = mix(mix(uSkyTop, uSkyMid, smoothstep(0.0, 0.55, h)), uSkyLow, smoothstep(0.3, 0.92, h));
  c = mix(c, skyCol * (0.72 + 0.6 * l), sky * k * 0.82 * uMaskStrength);
  // clouds the mask misses still take on the colour of the hour
  c = mix(c, c * (0.45 + skyCol * 1.1), rock * k * smoothstep(0.55, 0.9, l) * smoothstep(0.55, 0.05, h) * 0.6);
  // a native photo still borrows a breath of the hour's sky
  c = mix(c, c * (0.55 + skyCol), sky * (1.0 - k) * 0.12);
  float ridge = rock * smoothstep(0.95, 0.2, h);
  float snow = smoothstep(0.34, 0.82, l) * ridge;
  c = mix(c, uAlpenCol * (0.18 + 0.9 * l), snow * uAlpen * (0.2 + 0.7 * k));
  c = mix(c, c * vec3(0.8, 0.87, 1.14), uAlpen * ridge * (1.0 - smoothstep(0.08, 0.45, l)) * k);
  c += vec3(0.05, 0.08, 0.15) * uNight * k * smoothstep(0.42, 0.95, l) * rock;
  return c;
}

vec3 stars(vec2 p) {
  vec3 col = vec3(0.0);
  vec2 g = p / (9.0 * uScale);
  vec2 id = floor(g);
  float h = hash12(id);
  if (h > 0.935) {
    vec2 at = vec2(hash12(id + 17.0), hash12(id + 43.0)) * 0.6 + 0.2;
    float d = length(g - id - at) * 9.0 * uScale;
    float tw = 0.7 + 0.3 * sin(uTime * (0.7 + h * 2.2) + h * 91.0);
    col += vec3(0.74, 0.81, 1.0) * smoothstep(1.25, 0.15, d) * (h - 0.935) * 11.0 * tw;
  }
  g = p / (86.0 * uScale);
  id = floor(g);
  h = hash12(id + 101.0);
  if (h > 0.6) {
    vec2 at = vec2(hash12(id + 5.0), hash12(id + 9.0)) * 0.6 + 0.2;
    float d = length(g - id - at) * 86.0 * uScale;
    float tw = 0.72 + 0.28 * sin(uTime * (1.1 + h * 2.4) + h * 300.0) * sin(uTime * 0.41 + h * 47.0);
    vec3 tint = mix(vec3(1.0, 0.88, 0.74), vec3(0.76, 0.85, 1.0), hash12(id + 3.0));
    col += tint * (smoothstep(1.7, 0.25, d) + 0.22 * exp(-d * d / 26.0)) * (h - 0.6) * 2.4 * tw;
  }
  return col;
}

vec4 moonDisc(vec2 p) {
  vec2 d = (p - uMoon.xy) / uMoon.z;
  float r = length(d);
  if (r > 1.08) return vec4(0.0);
  vec3 n = vec3(d.x, -d.y, sqrt(max(0.0, 1.0 - min(r * r, 1.0))));
  vec3 L = vec3(sin(uPhase), 0.0, -cos(uPhase));
  float lit = smoothstep(-0.04, 0.16, dot(n, L));
  float maria = fbm(d * 2.4 + 4.3);
  float craters = noise(d * 8.0 + 11.0);
  float albedo = 1.0 - smoothstep(0.42, 0.72, maria) * 0.3 - craters * 0.07;
  vec3 col = vec3(1.0, 0.96, 0.88) * albedo * (0.06 + 0.96 * lit) * (0.8 + 0.2 * n.z);
  float a = smoothstep(1.04, 0.95, r);
  return vec4(col, a);
}

// Cloud takes the colour of the hour; its parting edge catches the light.
vec3 cloudColour(float billow, float edge) {
  float puff = smoothstep(0.3, 0.75, billow);
  vec3 c = mix(uMistCol, uSkyMid, 0.42) * (0.78 + 0.34 * puff);
  c += uLightCol * (puff * puff * 0.12 + edge * 0.24) * (1.0 - 0.7 * uNight);
  return c;
}

// How much cloud hides this point. It parts summit first: high ground, then the sky, then the valleys.
float cloudAt(vec2 p, float sky, float billow) {
  if (uCalm > 0.5) return uCloud;
  float h = clamp(p.y / uFoot, 0.0, 1.0);
  float threshold = h * 0.62 + (billow - 0.5) * 0.85 + sky * 0.17;
  float front = mix(1.25, -0.2, uCloud);
  return max(smoothstep(front - 0.1, front + 0.14, threshold), smoothstep(0.86, 1.0, uCloud));
}

vec3 scene(vec2 p) {
  float sky;
  vec3 col = graded(p, sky);
  float lum = dot(col, LUMA);
  if (uStars > 0.001) col += stars(p) * uStars * sky * (1.0 - smoothstep(0.3, 0.75, lum));
  if (uMoon.w > 0.001) {
    float r = length(p - uMoon.xy) / uMoon.z;
    float illum = 0.5 - 0.5 * cos(uPhase);
    col += vec3(0.55, 0.64, 0.95) * (exp(-r * 0.9) * 0.22 + exp(-r * 0.22) * 0.1) * illum * uMoon.w * sky;
    vec4 moon = moonDisc(p);
    col = mix(col, max(moon.rgb, col * 0.9), moon.a * uMoon.w * sky);
  }
  // synthetic sun and rays yield to a photograph that already carries the hour's light
  float own = 1.0 - 0.6 * uNative;
  if (uSun > 0.001) {
    vec2 q = p - uLight;
    float r = length(q * vec2(0.8, 1.0)) / uScale;
    col += uLightCol * uSun * own * (exp(-r / 60.0) * 0.5 + exp(-r / 300.0) * 0.2) * sky;
    col += uLightCol * uSun * own * exp(-r / 420.0) * 0.07;
    if (uRays > 0.001) {
      float a = atan(q.y, q.x);
      float ray = smoothstep(0.38, 0.8, noise(vec2(a * 11.0, uTime * 0.07))) * noise(vec2(a * 27.0, -uTime * 0.05));
      col += uLightCol * ray * uRays * own * own * exp(-r / 560.0) * smoothstep(20.0, 180.0, r) * 0.2 * (0.15 + 0.85 * sky);
    }
  }
  vec4 m = textureLod(uMist, vec2(p.x / uView.x, 1.0 - p.y / uView.y), 0.0);
  float wipe = m.b;
  // a few cloud wisps keep drifting across the slopes
  float h = clamp(p.y / uFoot, 0.0, 1.0);
  float wisp = smoothstep(0.56, 0.86, m.g) * smoothstep(0.18, 0.5, h) * (1.0 - smoothstep(0.8, 1.0, h));
  col = mix(col, cloudColour(m.g, 0.0), wisp * uWisps * (1.0 - 0.6 * sky) * (1.0 - wipe));
  if (uCloud > 0.0) {
    float cover = cloudAt(p, sky, m.g) * (1.0 - 0.9 * wipe * (1.0 - smoothstep(0.8, 1.0, uCloud)));
    col = mix(col, cloudColour(m.g, cover * (1.0 - cover) * 4.0), cover * 0.97);
  }
  return col;
}

// A stone ghat below temple and town views: weathered steps that catch the hour's light.
vec3 ghat(vec2 p) {
  float span = max(uView.y - uFoot, 1.0);
  // the coping stones along the top are a little uneven
  float lip = (noise(vec2(p.x / (41.0 * uScale), 3.0)) - 0.5) * 3.2 * uScale + (noise(vec2(p.x / (8.0 * uScale), 8.0)) - 0.5) * 1.4 * uScale;
  float d = clamp((p.y - uFoot - lip) / span, 0.0, 1.0);
  // steps grow taller as they come toward the viewer
  float i = d < 0.16 ? 0.0 : d < 0.38 ? 1.0 : d < 0.66 ? 2.0 : 3.0;
  float a = i < 0.5 ? 0.0 : i < 1.5 ? 0.16 : i < 2.5 ? 0.38 : 0.66;
  float b = i < 0.5 ? 0.16 : i < 1.5 ? 0.38 : i < 2.5 ? 0.66 : 1.0;
  float u = (d - a) / (b - a);
  const float TOP = 0.4;
  float tread = smoothstep(TOP + 0.02, TOP - 0.02, u);
  // joints converge toward the horizon across the tops and stand upright on the faces
  float k = 1.0 + (a + min(u, TOP) * (b - a)) * 0.8;
  float X = (p.x - uView.x * 0.5) / (k * uScale) + i * 97.0;
  X += (noise(vec2(X / 260.0, i * 5.0)) - 0.5) * 90.0;
  float bw = 176.0 + 52.0 * hash12(vec2(i + 2.0, 11.0));
  float cell = floor(X / bw);
  float fx = fract(X / bw);
  float joint = smoothstep(2.4, 0.5, min(fx, 1.0 - fx) * bw * k);
  vec2 g = vec2(X * k, d * span / uScale);
  float grain = noise(g / 2.5) * 0.4 + noise(g / 11.0) * 0.35 + noise(g / 43.0 + i * 7.0) * 0.25;
  float tone = hash12(vec2(cell, i * 7.0 + 3.0));
  vec3 stone = mix(vec3(0.17, 0.16, 0.16), vec3(0.33, 0.285, 0.24), clamp(tone * 0.6 + grain - 0.3, 0.0, 1.0));
  stone *= 0.74 + 0.52 * grain;
  float day = 1.0 - uNight;
  vec3 light = mix(vec3(0.17, 0.2, 0.34), uTint, day) * (0.3 + 0.62 * uExposure) + uSkyMid * 0.14;
  // the tops face the sky, the faces stand in shade
  vec3 c = stone * light * mix(0.5, 1.02, tread) + stone * uLightCol * tread * day * 0.3;
  // the worn nosing catches the light and throws a shadow onto the face below
  float n = (u - TOP) / 0.032;
  c += (uSkyLow * 0.1 + uLightCol * 0.07 * day) * exp(-n * n) * (0.35 + 0.9 * grain);
  c *= 1.0 - smoothstep(TOP + 0.03, TOP + 0.09, u) * smoothstep(0.82, TOP + 0.09, u) * 0.42;
  c *= 1.0 - joint * mix(0.5, 0.3, tread);
  // damp and moss creep up from below
  float moss = smoothstep(0.55, 0.82, noise(g / 29.0 + 17.0)) * smoothstep(0.3, 0.85, d);
  c = mix(c, c * vec3(0.74, 0.98, 0.74), moss);
  for (int j = 0; j < 9; j++) {
    vec4 lamp = uDiyas[j];
    if (lamp.z <= 0.0) continue;
    vec2 q = (p - lamp.xy - vec2(0.0, 9.0 * lamp.w * uScale)) / (vec2(86.0, 28.0) * lamp.w * uScale);
    c += vec3(1.0, 0.5, 0.16) * exp(-dot(q, q)) * lamp.z * (0.14 + 0.2 * uNight) * (0.55 + 0.6 * tread) * (0.6 + 0.8 * grain);
  }
  c *= 1.0 - smoothstep(0.25, 1.0, d) * 0.5;
  return c * mix(0.6, 1.0, smoothstep(0.0, 8.0 * uScale, p.y - uFoot - lip));
}

void main() {
  vec2 p = vP;
  float glow = 0.0;
  for (int i = 0; i < 3; i++) {
    vec4 w = uWaves[i];
    if (w.w <= 0.001) continue;
    vec2 q = p - w.xy;
    float r = length(q);
    float front = w.z * 520.0 * uScale + 34.0 * uScale;
    float width = (18.0 + w.z * 26.0) * uScale;
    float e = (r - front) / width;
    float echo = (r - front * 0.72) / width;
    float band = (exp(-e * e) + 0.45 * exp(-echo * echo)) * w.w;
    p += (q / max(r, 1.0)) * sin((r - front) / (11.0 * uScale)) * band * 7.0 * uScale;
    glow += band * (0.8 + 0.35 * sin((r - front) / (5.0 * uScale)));
  }

  float water = uFoot;
  bool below = p.y >= water;
  // uWet eases between river and ghat behind the cloud
  bool wet = below && uWet > 0.001;
  float depth = 0.0, wave = 0.0, n1 = 0.5, ringLight = 0.0, t = uTime * (1.0 - 0.65 * uCalm);
  vec2 off = vec2(0.0), wp = vec2(0.0), sp = p;
  // The river mirrors the view above it: pick the reflected point, then sample the scene once.
  if (wet) {
    float span = max(uView.y - water, 1.0);
    depth = clamp((p.y - water) / span, 0.0, 1.0);
    float z = 1.0 / (depth + 0.16);
    wp = vec2((p.x - uView.x * 0.5) / uScale * z * 0.0036, z * 2.3);
    n1 = noise(wp * vec2(1.0, 2.6) + vec2(t * 0.2, t * 0.9));
    float n2 = noise(wp * vec2(3.0, 5.6) + vec2(-t * 0.34, t * 1.55));
    float n3 = noise(wp * vec2(0.42, 1.05) + vec2(t * 0.09, t * 0.34));
    wave = (n1 - 0.5) + (n2 - 0.5) * 0.45 + (n3 - 0.5) * 0.75;
    float amp = mix(1.5, 26.0, depth) * uScale * (1.0 - 0.55 * uCalm);
    off = vec2(wave * amp * 1.1, (n1 - 0.5 + (n2 - 0.5) * 0.7) * amp * 1.3);
    for (int i = 0; i < 6; i++) {
      vec4 ring = uRings[i];
      if (ring.w <= 0.001) continue;
      vec2 q = (p - ring.xy) * vec2(1.0, 3.2);
      float r = length(q);
      float front = ring.z * 80.0 * uScale + 8.0 * uScale;
      float e = (r - front) / (11.0 * uScale);
      float band = exp(-e * e) * ring.w;
      off.y += sin((r - front) * 0.38 / uScale) * band * 8.0 * uScale;
      off.x += (q.x / max(r, 1.0)) * band * 6.0 * uScale;
      ringLight += band;
    }
    sp = vec2(p.x + off.x, water - (p.y - water) * 2.45 + off.y);
    sp.y = clamp(sp.y, 1.0, water - 1.5);
  }

  vec3 col = below && !wet ? vec3(0.0) : scene(sp);
  // temples and towns stand on the ghat: a soft contact shadow grounds them
  if (!below && uWet < 0.999) col *= 1.0 - smoothstep(16.0 * uScale, 0.0, water - p.y) * 0.32 * (1.0 - uWet) * (1.0 - uCloud);

  if (wet) {
    float fresnel = mix(0.86, 0.46, smoothstep(0.0, 0.9, depth));
    col = mix(uDeep, col * vec3(0.82, 0.9, 0.94), fresnel);
    col *= 1.0 + wave * 0.32 * (0.3 + depth);
    float streak = smoothstep(0.66, 0.9, noise(vec2(wp.x * 1.3 + t * 0.2, wp.y * 6.5 + t * 2.1)))
      * smoothstep(0.3, 0.75, noise(vec2(wp.x * 0.4 - t * 0.05, wp.y * 1.4 + t * 0.4)));
    col += mix(uSkyLow, uSkyMid, depth) * streak * 0.2 * (1.0 - depth * 0.55);
    // glitter path beneath the sun or moon
    float gx = (p.x - uLight.x + off.x * 2.4) / (uView.x * (0.016 + depth * 0.07));
    float path = exp(-gx * gx);
    float spark = noise(vec2(p.x / (9.0 * uScale), p.y / (2.4 * uScale)) + vec2(t * 1.5, t * 2.4))
                * noise(vec2(p.x / (6.0 * uScale), p.y / (1.9 * uScale)) - vec2(t * 1.2, -t * 1.7));
    float brilliance = max(max(uSun, 0.5 * (1.0 - uNight)), uMoon.w * (0.5 - 0.5 * cos(uPhase)) * 0.8) * (1.0 - 0.8 * uCloud);
    col += uLightCol * path * (smoothstep(0.4, 0.62, spark) * 1.05 + 0.07) * brilliance;
    col += vec3(1.0, 0.84, 0.6) * ringLight * 0.14;
    for (int i = 0; i < 9; i++) {
      vec4 d = uDiyas[i];
      if (d.z <= 0.0) continue;
      float s = d.w * uScale;
      float under = p.y - d.y;
      float x = (p.x - d.x + off.x * 0.9) / ((6.0 + max(under, 0.0) * 0.09) * s);
      float broken = smoothstep(0.3, 0.72, noise(vec2(p.y / (3.2 * s) - t * 4.6, float(i) * 7.3)));
      float streakLight = exp(-x * x - max(under - 8.0 * s, 0.0) / (62.0 * s)) * (0.18 + 0.7 * broken) * step(0.0, under);
      col += vec3(1.0, 0.55, 0.18) * streakLight * d.z;
      vec2 q = (p - d.xy) / (vec2(74.0, 26.0) * s);
      col += vec3(1.0, 0.48, 0.13) * exp(-dot(q, q)) * d.z * (0.12 + 0.1 * uNight);
    }
    vec2 fd = (p - uFire.xy - vec2(uFire.w * 1.3, uFire.w * 0.2)) / (uFire.w * vec2(3.2, 1.4));
    col += vec3(1.0, 0.42, 0.12) * exp(-dot(fd, fd)) * uFire.z * 0.2 * (0.35 + 1.3 * n1);
    col *= 1.0 - smoothstep(0.4, 1.1, depth) * 0.34;
    col = mix(col, uMistCol, exp(-(p.y - water) / (15.0 * uScale)) * 0.14);
  }
  if (below && uWet < 0.999) col = mix(ghat(p), col, uWet);

  // a low, uneven far bank where the land meets the river, mirrored faintly below
  if (uWet > 0.001) {
    float above = water - p.y;
    float ridgeH = (noise(vec2(p.x / (150.0 * uScale), 9.0)) * noise(vec2(p.x / (47.0 * uScale), 4.0)) * 11.0
      + noise(vec2(p.x / (13.0 * uScale), 3.0)) * 3.0 + noise(vec2(p.x / (4.0 * uScale), 6.0)) * 1.5) * uScale;
    float bank = above >= 0.0 ? smoothstep(ridgeH + 1.0, ridgeH - 2.5, above) : smoothstep(-ridgeH * 0.8 - 1.0, -ridgeH * 0.8 + 2.5, above) * 0.5;
    col = mix(col, col * 0.34 + uDeep * 0.5, bank * 0.85 * (1.0 - uCloud) * uWet);
  }

  vec4 m = textureLod(uMist, vec2(p.x / uView.x, 1.0 - p.y / uView.y), 0.0);
  col = mix(col, mix(uMistCol, uSkyMid * 1.12, 0.34), clamp(m.r * uMistAmt * (1.0 - m.b), 0.0, 0.85));

  vec2 fd = (p - uFire.xy + vec2(0.0, uFire.w * 0.3)) / (uFire.w * vec2(4.4, 3.3));
  float spill = exp(-dot(fd, fd) * 1.15) * uFire.z;
  col += vec3(1.0, 0.44, 0.13) * spill * (0.035 + col * 0.6);
  col += vec3(1.0, 0.74, 0.36) * glow * 0.19;

  vec2 v = (vP / uView - vec2(0.5, 0.46)) * vec2(1.05, 0.92);
  col *= 1.0 - smoothstep(0.36, 0.92, length(v)) * 0.42;
  float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
  o = vec4(col + dither / 255.0, 1.0);
}
`;

// Quarter size and soft: R = valley mist, G = cloud billows, B = where the pointer has wiped them away.
const MIST_FS = `${HEADER}
${NOISE}
in vec2 vP;
out vec4 o;
uniform float uTime, uFoot, uScale, uWet, uCalm;
uniform vec4 uWipe[20];

// Long, thin banks: stretched far more along the valley than up it.
float bank(vec2 s, float center, float width, float scale, float speed, float seed) {
  float dy = (s.y - center) / width;
  if (abs(dy) > 2.4) return 0.0;
  vec2 q = vec2((s.x + uTime * speed) / scale, s.y / (scale * 0.14)) + seed;
  q.x += noise(q * vec2(1.6, 0.6) + vec2(uTime * 0.02, seed)) * 1.2;
  return exp(-dy * dy) * smoothstep(0.28, 0.9, fbm(q));
}

void main() {
  bool below = vP.y > uFoot;
  float y = below ? uFoot - (vP.y - uFoot) * 2.45 : vP.y;
  vec2 s = vec2(vP.x, y) / uScale;
  float w = uFoot / uScale;
  float d = bank(s, w - 18.0, 40.0, 560.0, 7.0, 0.0) * 0.95;
  d += bank(s, w - 116.0, 54.0, 860.0, -4.2, 13.1) * 0.6;
  d += bank(s, w - 262.0, 44.0, 1200.0, 2.6, 27.7) * 0.3;
  float skin = (s.y - w + 4.0) / 20.0;
  d += exp(-skin * skin) * 0.4 * (0.35 + 0.65 * noise(vec2(s.x / 140.0 + uTime * 0.06, 3.0)));
  if (below) d *= uWet > 0.5 ? 0.42 : 0.0;

  float drift = uTime * (1.0 - 0.85 * uCalm);
  vec2 q = s / vec2(430.0, 250.0) + vec2(drift * 0.022, 0.0);
  vec2 warp = vec2(fbm(q * 1.4 + drift * 0.013), fbm(q * 1.4 + 5.3 - drift * 0.009));
  float billow = clamp((fbm(q + warp * 0.9) - 0.47) * 1.55 + 0.5, 0.0, 1.0);

  float wipe = 0.0;
  for (int i = 0; i < 20; i++) {
    vec4 w2 = uWipe[i];
    if (w2.z <= 0.0) continue;
    vec2 r = (vP - w2.xy) / w2.w;
    wipe = max(wipe, exp(-dot(r, r) * (1.2 + noise(vP / (19.0 * uScale)) * 0.8)) * w2.z);
  }
  o = vec4(clamp(d, 0.0, 1.0), billow, clamp(wipe * 1.3, 0.0, 1.0), 1.0);
}
`;

export function createScene(gl, quad) {
  const backdrop = createProgram(gl, RECT_VS, BACKDROP_FS);
  const mist = createProgram(gl, RECT_VS, MIST_FS);
  // Before any picture arrives, the frame is open sky: opaque black whose alpha marks "sky".
  const blank = createTexture(gl, { width: 1, height: 1, data: new Uint8Array([0, 0, 0, 255]) });
  let target = null;
  let mistAge = 1;

  return {
    blank,
    resize(width, height) {
      const w = Math.max(2, Math.ceil(width / 4));
      const h = Math.max(2, Math.ceil(height / 4));
      if (target && target.width === w && target.height === h) return;
      target?.dispose();
      target = createTarget(gl, w, h);
      mistAge = 1;
    },
    /** Mist and cloud are soft and slow, so they are drawn at quarter size every other frame. */
    drawMist(f) {
      mistAge++;
      if (mistAge < 2) return;
      mistAge = 0;
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
      gl.viewport(0, 0, target.width, target.height);
      gl.disable(gl.BLEND);
      gl.useProgram(mist.program);
      const u = mist.u;
      gl.uniform4f(u.uRect, 0, 0, f.width, f.height);
      gl.uniform2f(u.uView, f.width, f.height);
      gl.uniform1f(u.uTime, f.time);
      gl.uniform1f(u.uFoot, f.foot);
      gl.uniform1f(u.uScale, f.scale);
      gl.uniform1f(u.uWet, f.wet);
      gl.uniform1f(u.uCalm, f.calm);
      gl.uniform4fv(u.uWipe, f.wipes);
      quad.draw();
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    },
    draw(f) {
      const u = backdrop.u;
      const g = f.grade;
      const a = f.a;
      gl.disable(gl.BLEND);
      gl.useProgram(backdrop.program);
      gl.uniform4f(u.uRect, 0, 0, f.width, f.height);
      gl.uniform2f(u.uView, f.width, f.height);
      gl.uniform1f(u.uTime, f.time);
      gl.uniform1f(u.uFoot, f.foot);
      gl.uniform1f(u.uScale, f.scale);
      gl.uniform1f(u.uCalm, f.calm);
      gl.uniform1f(u.uWet, f.wet);
      bindTexture(gl, 0, a.texture, u.uTexA);
      bindTexture(gl, 1, a.mask, u.uMaskA);
      bindTexture(gl, 2, target.texture, u.uMist);
      gl.uniform4fv(u.uFitA, f.fit);
      gl.uniform4fv(u.uChanA, a.channel);
      gl.uniform1f(u.uNative, a.native);
      gl.uniform1f(u.uMaskStrength, a.strength);
      gl.uniform1f(u.uGain, a.gain);
      gl.uniform1f(u.uTame, a.tame);
      gl.uniform3fv(u.uSkyTop, g.top);
      gl.uniform3fv(u.uSkyMid, g.mid);
      gl.uniform3fv(u.uSkyLow, g.low);
      gl.uniform3fv(u.uTint, g.tint);
      gl.uniform3fv(u.uAlpenCol, g.alpenCol);
      gl.uniform3fv(u.uMistCol, g.mistCol);
      gl.uniform3fv(u.uDeep, g.deep);
      gl.uniform3fv(u.uLightCol, g.light);
      gl.uniform1f(u.uExposure, g.exposure);
      gl.uniform1f(u.uSat, g.sat);
      gl.uniform1f(u.uContrast, g.contrast);
      gl.uniform1f(u.uNight, g.night);
      gl.uniform1f(u.uAlpen, g.alpen);
      gl.uniform1f(u.uStars, g.stars);
      gl.uniform1f(u.uMistAmt, g.mist * f.mistLevel);
      gl.uniform1f(u.uWisps, Math.min(0.4, g.mist * f.mistLevel * 0.42));
      gl.uniform1f(u.uCloud, f.cloud);
      gl.uniform1f(u.uSun, g.sun);
      gl.uniform1f(u.uRays, g.rays);
      gl.uniform2f(u.uLight, f.lightX, f.lightY);
      gl.uniform4fv(u.uMoon, f.moon);
      gl.uniform1f(u.uPhase, f.moonPhase);
      gl.uniform4fv(u.uDiyas, f.diyas);
      gl.uniform4fv(u.uRings, f.rings);
      gl.uniform4fv(u.uWaves, f.waves);
      gl.uniform4fv(u.uFire, f.fire);
      quad.draw();
    },
  };
}
