// GLSL ES 3.00 sources for the Yatra relief.
const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
`;

const HEIGHTS = `
uniform sampler2D uH8, uH10, uPage;
uniform vec4 uWorld;   // min x, min z, width, depth (km)
uniform vec4 uAtlas;   // atlas width, height, slot size, gutter (texels)
uniform float uTexel8, uTexel10, uTile10;
// Close-up patch around a featured site (zero size when none is loaded).
uniform sampler2D uH12;
uniform vec4 uPatch;      // min x, min z, width, depth (km)
uniform vec2 uPatchInfo;  // base height (m), texel (km)
bool inPatch(vec2 p) {
  vec2 q = p - uPatch.xy;
  return uPatch.z > 0.0 && q.x > 0.0 && q.y > 0.0 && q.x < uPatch.z && q.y < uPatch.w;
}
float patchHeight(vec2 p) { return textureLod(uH12, (p - uPatch.xy) / uPatch.zw, 0.0).r + uPatchInfo.x; }
vec3 atlasAt(vec2 p) {
  vec2 t = (p - uWorld.xy) / uTile10;
  ivec2 cell = ivec2(floor(t));
  ivec2 size = textureSize(uPage, 0);
  if (cell.x < 0 || cell.y < 0 || cell.x >= size.x || cell.y >= size.y) return vec3(0.0);
  vec4 e = texelFetch(uPage, cell, 0);
  if (e.a < 0.5) return vec3(0.0);
  vec2 slot = floor(e.xy * 255.0 + 0.5);
  return vec3((slot * uAtlas.z + uAtlas.w + fract(t) * (uAtlas.z - 2.0 * uAtlas.w)) / uAtlas.xy, 1.0);
}
float height8(vec2 p, float lod) { return textureLod(uH8, (p - uWorld.xy) / uWorld.zw, lod).r; }
float heightAt(vec2 p, float spacing) {
  float h = height8(p, max(0.0, log2(spacing / uTexel8)));
  float fine = 1.0 - smoothstep(0.6 * uTexel8, 1.2 * uTexel8, spacing);
  if (fine > 0.0) {
    vec3 a = atlasAt(p);
    if (a.z > 0.0) h = mix(h, textureLod(uH10, a.xy, 0.0).r, fine);
  }
  if (inPatch(p)) h = mix(h, patchHeight(p), 1.0 - smoothstep(1.0 * uTexel10, 2.0 * uTexel10, spacing));
  return h;
}
`;

const NOISE = `
uniform sampler2D uNoise;
float hash12(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float fbm(vec2 p) { return texture(uNoise, p / 32.0).r; }
float vnoise(vec2 p) { return texture(uNoise, p / 32.0 + 0.37).g; }
vec2 ngrad(vec2 p) { return (texture(uNoise, p / 64.0).ba - 0.5) * 4.0; }
`;

const SKY = `
uniform vec3 uZenith, uHorizon, uAbyss, uGlow, uSunPos, uMistColor, uCam;
uniform float uExposure, uTime;
vec3 skyColor(vec3 d) {
  vec3 c = mix(uHorizon, uZenith, pow(clamp(d.y, 0.0, 1.0), 0.45));
  c = mix(c, uAbyss, smoothstep(0.0, -0.5, d.y));
  float s = max(dot(d, uSunPos), 0.0);
  c += uGlow * (0.3 * pow(s, 5.0) + 0.55 * pow(s, 48.0)) * smoothstep(-0.35, 0.05, d.y);
  return c;
}
vec3 abyssColor(vec3 d) {
  vec3 c = skyColor(d);
  if (d.y < -0.02) {
    vec2 q = uCam.xz + d.xz * (uCam.y / -d.y);
    float n = fbm(q * 0.011 + uTime * vec2(0.0024, 0.0011));
    float n2 = fbm(q * 0.045 - uTime * vec2(0.0035, 0.001));
    c = mix(c, uMistColor, smoothstep(0.42, 0.78, n * 0.75 + n2 * 0.25) * 0.55 * smoothstep(-0.02, -0.14, d.y));
  }
  return c;
}
vec3 tonemap(vec3 x) {
  x *= uExposure;
  x = clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
  return pow(x, vec3(1.0 / 2.2));
}
`;

export const terrainVS = HEAD + HEIGHTS + `
layout(location = 0) in vec3 aGrid;
layout(location = 1) in vec4 aNode;
uniform mat4 uViewProj;
uniform vec3 uCam;
uniform vec2 uMorph[8];
uniform float uExag, uGrid;
out vec3 vPos;
out float vH;
void main() {
  float spacing = aNode.z / uGrid;
  vec2 pos = aNode.xy + aGrid.xy * spacing;
  int depth = int(aNode.w + 0.5);
  float h0 = height8(pos, max(0.0, log2(spacing / uTexel8)) + 0.5);
  float dist = distance(uCam, vec3(pos.x, h0 * uExag * 0.001, pos.y));
  float k = smoothstep(uMorph[depth].x, uMorph[depth].y, dist);
  vec2 odd = fract(aGrid.xy * 0.5) * 2.0;
  pos -= odd * spacing * k;
  float h = heightAt(pos, spacing * (1.0 + k));
  vPos = vec3(pos.x, h * uExag * 0.001 - aGrid.z * spacing * 0.8, pos.y);
  vH = h;
  gl_Position = uViewProj * vec4(vPos, 1.0);
}
`;

// Elevation thresholds (m) a theme may override with `ground.defines` from its art module.
const DEFAULTS = `
#ifndef TREELINE
#define TREELINE vec2(-2000.0, -1000.0)
#endif
#ifndef ALPEN
#define ALPEN vec2(2500.0, 4500.0)
#endif
#ifndef MIST_FLOOR
#define MIST_FLOOR vec2(-1000.0, 0.0)
#endif
#ifndef HAZE_BASE
#define HAZE_BASE 0.0
#endif
#ifndef RIVER_LOWLAND
#define RIVER_LOWLAND vec2(-2000.0, -1000.0)
#endif
`;

// Plain height tints, used when a theme brings no ground art.
const PLAIN_GROUND = `
vec3 groundColor(vec2 p, float h, float slope, float flat8, float curv, float flute, float north, float dry, float foot, out float snow) {
  float n2 = fbm(p * 0.62);
  float hj = h + (fbm(p * 0.085) - 0.5) * 400.0 + (n2 - 0.5) * 200.0;
  vec3 c = mix(lin(vec3(0.50, 0.50, 0.37)), lin(vec3(0.38, 0.45, 0.28)), uGreen);
  c = mix(c, lin(vec3(0.48, 0.44, 0.31)), smoothstep(800.0, 1800.0, hj));
  c = mix(c, lin(vec3(0.52, 0.43, 0.34)), smoothstep(2200.0, 3400.0, hj));
  c = mix(c, lin(vec3(0.50, 0.47, 0.45)), smoothstep(3800.0, 5000.0, hj));
  c = mix(c, lin(vec3(0.42, 0.38, 0.35)), smoothstep(0.18, 0.38, slope));
  c *= 0.86 + 0.28 * n2;
  snow = smoothstep(uSnowline - 260.0, uSnowline + 380.0, hj) * (1.0 - smoothstep(0.3, 0.55, slope));
  return mix(c, lin(vec3(0.82, 0.85, 0.90)), snow);
}
`;

export const terrainFS = ({ defines = '', source = PLAIN_GROUND } = {}) => HEAD + defines + DEFAULTS + HEIGHTS + NOISE + SKY + `
in vec3 vPos;
in float vH;
out vec4 outColor;
uniform sampler2D uN8, uN10, uN12, uLake, uClimate;
uniform vec3 uLightDir, uLightColor, uSkyAmb, uGroundAmb, uFillDir, uAlpen, uAlpenDir;
uniform float uSnowline, uGreen, uViewDist, uExag, uMist, uMistTop, uCloud, uNight, uGolden;

vec3 lin(vec3 c) { return pow(c, vec3(2.2)); }

// Streaks running down the fall line (couloirs and snow flutes), blended over four directions.
float flutes(vec2 p, vec2 fall) {
  float s = 0.0, w = 0.0;
  for (int k = 0; k < 4; k++) {
    float a = float(k) * 0.785398 + 0.2;
    vec2 d = vec2(cos(a), sin(a));
    float wk = dot(fall, d);
    wk *= wk; wk *= wk; wk *= wk;
    vec2 uv = vec2(dot(p, vec2(-d.y, d.x)) * 6.5, dot(p, d) * 1.1) + float(k) * 3.7;
    s += wk * (vnoise(uv) * 0.65 + vnoise(uv * 2.7) * 0.35);
    w += wk;
  }
  return s / max(w, 1e-4);
}
` + source + `
void main() {
  vec2 p = vPos.xz;
  vec2 dpx = dFdx(p), dpy = dFdy(p);
  float lx = length(dpx), ly = length(dpy);
  float foot = max(lx, ly), footMin = min(lx, ly);
  vec2 uv8 = (p - uWorld.xy) / uWorld.zw;

  vec4 nt = textureGrad(uN8, uv8, dpx / uWorld.zw, dpy / uWorld.zw);
  vec2 n8 = nt.rg * 2.0 - 1.0;
  float flat8 = 1.0 - normalize(vec3(n8.x, sqrt(max(0.04, 1.0 - dot(n8, n8))) * uExag, n8.y)).y;
  float lod8 = max(0.0, log2(max(footMin, foot * 0.35) / uTexel8));
  float h = height8(p, lod8);
  float hBase = height8(p, lod8 + 2.6);
  float fine = 1.0 - smoothstep(1.1, 2.8, max(footMin, foot * 0.4) / uTexel10);
  if (fine > 0.0) {
    vec3 a = atlasAt(p);
    if (a.z > 0.0) {
      vec4 n10 = textureLod(uN10, a.xy, 0.0);
      if (n10.a > 0.005) nt = mix(nt, n10, fine);
      h = mix(h, textureLod(uH10, a.xy, 0.0).r, fine);
    }
  }
  if (inPatch(p)) {
    float close = 1.0 - smoothstep(1.1, 2.8, max(footMin, foot * 0.4) / uPatchInfo.y);
    if (close > 0.0) {
      vec4 n12 = textureLod(uN12, (p - uPatch.xy) / uPatch.zw, 0.0);
      if (n12.a > 0.005) nt = mix(nt, n12, close);
      h = mix(h, patchHeight(p), close);
    }
  }
  vec3 n;
  n.xz = nt.rg * 2.0 - 1.0;
  n.y = sqrt(max(0.04, 1.0 - dot(n.xz, n.xz)));
  vec3 nTrue = normalize(vec3(n.x, n.y * uExag, n.z));
  float slope = 1.0 - nTrue.y;
  float north = -nTrue.z * min(1.0, slope * 4.0);
  float dry = texture(uClimate, uv8).r;
  // Height relative to the surroundings: positive on ridges, negative in gullies.
  float curv = clamp((h - hBase) / mix(240.0, 620.0, smoothstep(0.05, 0.7, foot)), -1.0, 1.0);
  float fluteAmt = (1.0 - smoothstep(0.04, 0.22, foot)) * smoothstep(0.06, 0.2, slope);
  float flute = fluteAmt > 0.001 ? mix(0.45, flutes(p, normalize(nTrue.xz + vec2(1e-5))), fluteAmt) : 0.45;

  float snow;
  vec3 albedo = groundColor(p, h, slope, flat8, curv, flute, north, dry, foot, snow);
  albedo *= 1.0 + (flute - 0.45) * 0.3 * fluteAmt;

  // Close-range rock and snow grain.
  float near = 1.0 - smoothstep(0.02, 0.16, foot);
  if (near > 0.0) {
    vec2 g1 = ngrad(p * 7.0), g2 = ngrad(p * 19.0 + 11.0);
    vec2 bump = (g1 * 0.05 + g2 * 0.035) * near * clamp(slope * 4.0, 0.15, 1.0) * (1.0 - snow * 0.7);
    n = normalize(vec3(n.x - bump.x, n.y, n.z - bump.y));
    albedo *= 1.0 + (vnoise(p * 19.0) - 0.5) * 0.22 * near * (1.0 - snow);
  }
  float boost = mix(1.0, 1.7, smoothstep(0.2, 1.6, foot));
  // Forest clumps and clearings so lower country keeps texture up close.
  float woods = 1.0 - smoothstep(0.05, 0.4, foot);
  if (woods > 0.0) {
    float clump = smoothstep(0.5, 0.66, fbm(p * 2.3 + 9.0) * 0.6 + vnoise(p * 11.0) * 0.4);
    float wooded = woods * (1.0 - smoothstep(TREELINE.x, TREELINE.y, h)) * (1.0 - snow);
    albedo *= mix(vec3(1.0), vec3(0.58, 0.72, 0.6), clump * wooded * 0.85);
  }
  n = normalize(vec3(n.x * boost, n.y, n.z * boost));

  vec3 toCam = uCam - vPos;
  float dist = length(toCam);
  vec3 V = toCam / dist;
  float shadow = nt.b, ao = nt.a;
  float cloudN = fbm(p * 0.032 + uTime * vec2(0.011, 0.0042));
  float cloud = 1.0 - uCloud * smoothstep(0.5, 0.74, cloudN);
  float ndl = dot(n, uLightDir);
  float diff = mix(max(ndl, 0.0), max((ndl + 0.2) / 1.2, 0.0), snow * 0.6);
  vec3 direct = uLightColor * diff * shadow * cloud;
  vec3 amb = mix(uGroundAmb, uSkyAmb, n.y * 0.5 + 0.5);
  amb += uSkyAmb * 0.55 * max(dot(n, uFillDir), 0.0);
  // Shaded snow reads cool, not cobalt.
  amb = mix(amb, vec3(dot(amb, vec3(0.3, 0.55, 0.15))), 0.34 * snow);
  amb *= mix(mix(0.38, 0.62, uNight), 1.0, ao * ao) * mix(vec3(1.0), vec3(0.93, 0.98, 1.08), snow);
  vec3 col = albedo * (direct + amb);
  // Cartographic relief shading from the north-west keeps ridges readable when the sun is high.
  float relief = dot(n, vec3(-0.565, 0.6, -0.565));
  col *= mix(1.0, clamp(0.45 + 0.95 * relief, 0.45, 1.3), mix(0.5, 0.68, snow) * (1.0 - uNight));
  // Bright crests, cool shaded gullies.
  col *= 1.0 + curv * 0.13;
  col *= mix(vec3(1.0), vec3(0.9, 0.95, 1.04), smoothstep(0.0, -0.75, curv) * snow);
  vec3 halfway = normalize(uLightDir + V);
  col += uLightColor * snow * pow(max(dot(n, halfway), 0.0), 36.0) * 0.1 * shadow * cloud;
  col += uAlpen * snow * smoothstep(ALPEN.x, ALPEN.y, h) * (0.2 + 0.8 * max(dot(n, uAlpenDir), 0.0)) * (0.4 + 0.6 * shadow);
  // Low sun: the high snow facing it turns gold while the valleys sink into blue.
  if (uGolden > 0.001) {
    float high = smoothstep(ALPEN.x - 900.0, ALPEN.y - 700.0, h);
    float facing = smoothstep(-0.05, 0.6, dot(n, uAlpenDir)) * (0.35 + 0.65 * shadow);
    col += vec3(0.62, 0.30, 0.055) * uGolden * high * facing * (0.35 + 0.65 * snow);
    col *= mix(vec3(1.0), vec3(0.72, 0.84, 1.16), uGolden * (1.0 - high) * (1.0 - 0.6 * facing));
  }

  float cover = texture(uLake, uv8).r;
  float lake = smoothstep(0.4, 0.62, cover);
  if (lake > 0.0) {
    float depth = smoothstep(0.6, 0.99, textureLod(uLake, uv8, 2.6).r);
    vec2 w = ngrad(p * 2.3 + uTime * vec2(0.06, 0.035)) + 0.6 * ngrad(p * 7.1 - uTime * vec2(0.1, 0.05))
           + 0.35 * ngrad(p * 19.0 + uTime * 0.22);
    float calm = 1.0 - smoothstep(0.05, 0.6, foot);
    vec3 wn = normalize(vec3(w.x * 0.022 * calm, 1.0, w.y * 0.022 * calm));
    vec3 R = reflect(-V, wn);
    R.y = abs(R.y);
    float fres = 0.03 + 0.97 * pow(1.0 - max(dot(V, wn), 0.0), 5.0);
    vec3 body = mix(lin(vec3(0.14, 0.56, 0.62)), lin(vec3(0.025, 0.21, 0.40)), depth) * (uSkyAmb * 1.7 + uLightColor * 0.24);
    vec3 water = mix(body, skyColor(R) * 0.95, clamp(fres * 1.15 + 0.06, 0.0, 0.85));
    float sun = max(dot(R, uLightDir), 0.0);
    water += uLightColor * (pow(sun, 260.0) * 3.0 + pow(sun, 24.0) * 0.08) * shadow;
    water += (uSkyAmb * 0.6 + uLightColor * 0.12) * (1.0 - smoothstep(0.45, 0.8, cover)) * 0.5;
    col = mix(col, water, lake);
  }

  if (uMist > 0.001) {
    float m = fbm(p * 0.05 + uTime * vec2(0.0028, -0.0014));
    float m2 = fbm(p * 0.31 - uTime * vec2(0.004, 0.002));
    float pool = smoothstep(uMistTop + 200.0, uMistTop - 500.0, h + (m - 0.5) * 1100.0 + (m2 - 0.5) * 500.0);
    float mist = uMist * pool * smoothstep(0.34, 0.66, m * 0.7 + m2 * 0.3) * smoothstep(MIST_FLOOR.x, MIST_FLOOR.y, h);
    col = mix(col, uMistColor, mist);
  }

  vec3 vdir = -V;
  float d = max(dist - uViewDist * 0.85, 0.0);
  float low = exp(-max(h - HAZE_BASE, 0.0) / 2300.0);
  float f = 1.0 - exp(-d / (uViewDist * 2.8 + 70.0) * (0.3 + 0.8 * low));
  f = max(f, (1.0 - exp(-dist / 1800.0)) * low * 0.25);
  vec3 hazeDir = normalize(vec3(vdir.x, max(vdir.y * 0.2, 0.015), vdir.z));
  col = mix(col, skyColor(hazeDir) * 0.92, f * 0.9);

  vec2 q = min(p - uWorld.xy, uWorld.xy + uWorld.zw - p);
  float edge = min(q.x, q.y);
  if (edge < 200.0) {
    edge += (fbm(p * 0.022 + uTime * 0.0025) - 0.5) * 120.0;
    col = mix(abyssColor(vdir), col, smoothstep(0.0, 120.0, edge));
  }

  col = tonemap(col);
  col += (hash12(gl_FragCoord.xy + fract(uTime)) - 0.5) / 255.0;
  outColor = vec4(col, 1.0);
}
`;

export const skyVS = `#version 300 es
out vec2 vNdc;
void main() {
  vec2 c = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0;
  vNdc = c;
  gl_Position = vec4(c, 1.0, 1.0);
}
`;

export const skyFS = HEAD + NOISE + SKY + `
in vec2 vNdc;
out vec4 outColor;
uniform vec3 uFwd, uRight, uUp, uDisk;
uniform vec2 uTan, uShift;
uniform float uStars;
float hash13(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
void main() {
  vec2 s = vNdc - uShift;
  vec3 d = normalize(uFwd + uRight * s.x * uTan.x + uUp * s.y * uTan.y);
  vec3 col = abyssColor(d);
  // High, slow cirrus that catches the hour's light above the far ranges.
  if (d.y > 0.0) {
    vec2 q = d.xz / (d.y + 0.09);
    float c = fbm(vec2(q.x * 0.55 + uTime * 0.0042, q.y * 2.1 - uTime * 0.0013));
    float wisp = fbm(vec2(q.x * 2.4 + c * 2.0, q.y * 6.0 + uTime * 0.003));
    float veil = smoothstep(0.5, 0.82, c * 0.72 + wisp * 0.28) * smoothstep(0.012, 0.075, d.y) * (1.0 - smoothstep(0.3, 0.6, d.y));
    float lit = pow(max(dot(d, uSunPos), 0.0), 6.0);
    col = mix(col, uMistColor * 1.08 + uGlow * (0.25 + lit), veil * 0.5);
  }
  float sun = dot(d, uSunPos);
  col += uDisk * (smoothstep(0.99990, 0.99996, sun) * 5.0 + pow(max(sun, 0.0), 900.0) * 0.6) * smoothstep(-0.02, 0.01, d.y);
  if (uStars > 0.01 && d.y > -0.02) {
    vec3 q = d * 260.0;
    vec3 cell = floor(q);
    float h = hash13(cell);
    if (h > 0.975) {
      vec3 f = fract(q) - 0.5;
      float tw = 0.7 + 0.3 * sin(uTime * (1.0 + h * 3.0) + h * 80.0);
      col += vec3(0.85, 0.88, 1.0) * smoothstep(0.32, 0.0, length(f)) * tw * uStars * (h - 0.975) * 40.0 * smoothstep(-0.02, 0.08, d.y);
    }
    float band = fbm(vec2(atan(d.z, d.x) * 6.0, d.y * 14.0 - atan(d.z, d.x) * 5.0));
    col += vec3(0.05, 0.055, 0.09) * uStars * smoothstep(0.5, 0.9, band) * exp(-pow((d.y - 0.25) * 4.0, 2.0));
  }
  col = tonemap(col);
  col += (hash12(gl_FragCoord.xy) - 0.5) / 255.0;
  outColor = vec4(col, 1.0);
}
`;

export const bakeVS = `#version 300 es
layout(location = 0) in vec4 aRect;
layout(location = 1) in vec2 aOrigin;
uniform vec2 uTarget;
flat out vec4 vSlot;
void main() {
  const vec2 c[6] = vec2[6](vec2(0, 0), vec2(1, 0), vec2(0, 1), vec2(0, 1), vec2(1, 0), vec2(1, 1));
  vec2 p = aRect.xy + c[gl_VertexID] * aRect.zw;
  vSlot = vec4(aRect.xy, aOrigin);
  gl_Position = vec4(p / uTarget * 2.0 - 1.0, 0.0, 1.0);
}
`;

export const bakeFS = HEAD + HEIGHTS + `
flat in vec4 vSlot;
out vec4 outColor;
uniform int uMode;
uniform vec3 uLight;
uniform float uExag;
uniform vec2 uTarget;
float H(vec2 p, float spacing) {
  float h = height8(p, max(0.0, log2(spacing / uTexel8)));
  if (uMode >= 1 && spacing < uTexel8 * 1.1) {
    vec3 a = atlasAt(p);
    if (a.z > 0.0) h = textureLod(uH10, a.xy, 0.0).r;
  }
  if (uMode == 2 && inPatch(p)) h = patchHeight(p);
  return h;
}
void main() {
  vec2 p;
  float dx;
  if (uMode == 0) {
    p = uWorld.xy + gl_FragCoord.xy / uTarget * uWorld.zw;
    dx = uTexel8;
  } else if (uMode == 1) {
    p = vSlot.zw + (gl_FragCoord.xy - vSlot.xy - uAtlas.w) * uTexel10;
    dx = uTexel10;
  } else {
    p = uPatch.xy + gl_FragCoord.xy * uPatchInfo.y;
    dx = uPatchInfo.y;
  }
  float h0 = H(p, dx);
  float hl = H(p - vec2(dx, 0), dx), hr = H(p + vec2(dx, 0), dx);
  float hu = H(p - vec2(0, dx), dx), hd = H(p + vec2(0, dx), dx);
  float k = 0.001 * uExag / (2.0 * dx);
  vec3 n = normalize(vec3(-(hr - hl) * k, 1.0, -(hd - hu) * k));

  vec2 sdir = normalize(uLight.xz + vec2(1e-5));
  float rise = 1000.0 * uLight.y / max(length(uLight.xz), 1e-4) / uExag;
  float shade = 1.0;
  float t = dx * 1.5;
  for (int i = 0; i < 40; i++) {
    float hs = H(p + sdir * t, max(dx, t * 0.07));
    float ray = h0 + 25.0 + t * rise;
    shade = min(shade, clamp((ray - hs) / (t * 45.0 + 20.0) + 0.55, 0.0, 1.0));
    if (shade <= 0.0 || t > 90.0) break;
    t = t * 1.13 + dx * 0.5;
  }

  // Openness at the same world radii for both resolutions, so their tones match.
  float occ = 0.0;
  for (int k2 = 0; k2 < 8; k2++) {
    float a = float(k2) * 0.785398 + 0.39;
    vec2 dir = vec2(cos(a), sin(a));
    float best = 0.0, r = 0.55;
    for (int j = 0; j < 4; j++) {
      float hs = H(p + dir * r, max(dx, r * 0.3));
      best = max(best, (hs - h0) * 0.001 * uExag / r);
      r *= 2.7;
    }
    occ += atan(best);
  }
  float ao = 1.0 - clamp(occ / 8.0 * 1.05, 0.0, 0.98);
  outColor = vec4(n.x * 0.5 + 0.5, n.z * 0.5 + 0.5, shade, ao);
}
`;

export const ribbonVS = ({ defines = '' } = {}) => HEAD + defines + DEFAULTS + `
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aPrev;
layout(location = 2) in vec3 aNext;
layout(location = 3) in vec4 aData; // side, size, distance along (km), leg
uniform mat4 uViewProj;
uniform vec3 uCam;
uniform vec2 uViewport;
uniform float uWidth, uBias, uPixel, uMinSize, uKind;
out float vAcross, vHalf, vAlpha, vAlong, vDist, vLeg;
vec4 project(vec3 p) { return uViewProj * vec4(mix(p, uCam, uBias), 1.0); }
void main() {
  vec4 c = project(aPos), cp = project(aPrev), cn = project(aNext);
  float alpha = 1.0, width = uWidth;
  if (uKind < 0.5) {
    float a = aData.y;
    float lowland = mix(smoothstep(RIVER_LOWLAND.x, RIVER_LOWLAND.y, aPos.y * 500.0), 0.85, smoothstep(45.0, 90.0, a));
    alpha = smoothstep(uMinSize * 0.7, uMinSize * 1.35, a) * lowland;
    width = clamp(0.55 * log2(max(a, 2.0)) - 0.9, 0.9, 3.4) * uWidth;
  }
  if (c.w <= 0.001 || alpha <= 0.0) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
  vec2 s = c.xy / c.w * uViewport * 0.5;
  vec2 sp = cp.w > 0.001 ? cp.xy / cp.w * uViewport * 0.5 : s;
  vec2 sn = cn.w > 0.001 ? cn.xy / cn.w * uViewport * 0.5 : s;
  vec2 d1 = s - sp, d2 = sn - s;
  d1 = dot(d1, d1) > 0.0001 ? normalize(d1) : vec2(0.0);
  d2 = dot(d2, d2) > 0.0001 ? normalize(d2) : vec2(0.0);
  if (d1 == vec2(0.0)) d1 = d2;
  if (d2 == vec2(0.0)) d2 = d1;
  vec2 n1 = vec2(-d1.y, d1.x), n2 = vec2(-d2.y, d2.x);
  vec2 m = normalize(n1 + n2 + vec2(1e-5));
  float halfW = width * 0.5 * uPixel + 1.0;
  vec2 off = m * min(halfW / max(dot(m, n1), 0.35), halfW * 2.2) * aData.x;
  gl_Position = vec4(c.xy + off / (uViewport * 0.5) * c.w, c.z, c.w);
  vAcross = aData.x * halfW;
  vHalf = width * 0.5 * uPixel;
  vAlpha = alpha;
  vAlong = aData.z;
  vDist = distance(uCam, aPos);
  vLeg = aData.w;
}
`;

export const riverFS = HEAD + `
in float vAcross, vHalf, vAlpha, vAlong, vDist, vLeg;
out vec4 outColor;
uniform vec3 uColor, uFog;
uniform float uTime, uViewDist, uAlpha;
void main() {
  float cover = clamp(vHalf + 0.5 - abs(vAcross), 0.0, 1.0);
  float f = 1.0 - exp(-max(vDist - uViewDist * 0.8, 0.0) / (uViewDist * 2.0 + 60.0));
  float flow = sin((vAlong - uTime * 0.55) * 7.0) * sin((vAlong - uTime * 0.33) * 2.3);
  float glint = 1.0 + max(flow, 0.0) * 0.45 * (1.0 - smoothstep(60.0, 200.0, uViewDist));
  float a = cover * vAlpha * uAlpha * (1.0 - f * 0.75);
  outColor = vec4(mix(uColor * glint, uFog, f * 0.6) * a, a);
}
`;

export const pathFS = HEAD + `
in float vAcross, vHalf, vAlpha, vAlong, vDist, vLeg;
out vec4 outColor;
uniform vec3 uColor;
uniform float uTime, uReveal, uStage, uGhost, uHalo, uScale;
void main() {
  if (vAlong > uReveal) discard;
  float travelled = uStage < -0.5 ? 1.0 : (vLeg < uStage - 0.5 ? 1.0 : 0.5);
  float pulse = pow(0.5 + 0.5 * cos((vAlong / uScale - uTime * 0.9) * 6.28318), 10.0);
  float x = abs(vAcross);
  if (uHalo > 0.5) {
    float g = exp(-pow(x / (vHalf * 0.55), 2.0)) * (0.55 + 0.45 * pulse) * (0.45 + 0.55 * travelled);
    outColor = vec4(uColor * g * uGhost, 0.0);
    return;
  }
  float cover = clamp(vHalf + 0.5 - x, 0.0, 1.0);
  vec3 col = mix(uColor, vec3(1.0, 0.97, 0.88), clamp(pulse * 0.9 + (1.0 - x / vHalf) * 0.35, 0.0, 1.0));
  float head = uReveal < 1e8 ? smoothstep(uReveal - uScale * 0.3, uReveal, vAlong) : 0.0;
  col = mix(col, vec3(1.0), head);
  float a = cover * (0.45 + 0.55 * travelled) * uGhost;
  if (uGhost < 0.5) a *= step(0.45, fract(vAlong / uScale * 6.0));
  outColor = vec4(col * a, a);
}
`;

// A theme may draw its own winter-walk marker with `ground.walker` (premultiplied colour); this is a plain lantern.
const PLAIN_WALKER = `
vec4 walker(vec2 p, float time, float night, float phase) {
  float r = length(p);
  float core = smoothstep(0.34, 0.26, r) * (0.92 + 0.08 * sin(time * 6.0 + phase));
  float halo = exp(-r * r * 4.0) * mix(0.35, 0.6, night) * smoothstep(1.0, 0.75, r);
  return vec4(vec3(1.0, 0.82, 0.48) * core + vec3(1.0, 0.62, 0.26) * halo * (1.0 - core), core);
}
`;

export const glowVS = HEAD + `
layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec4 iPos;    // xyz, phase
layout(location = 2) in vec4 iColor;  // rgb, size in css px (veils: km)
uniform mat4 uViewProj;
uniform vec3 uCam;
uniform vec2 uViewport;
uniform float uPixel, uTime, uNight, uFocal;
uniform int uKind;    // 0 lamp, 1 jyoti halo, 2 traveller, 3 palanquin, 4 snow veil
out vec2 vUv;
out vec4 vColor;
void main() {
  float lift = uKind == 1 ? 0.06 : uKind == 4 ? 0.08 : uKind == 3 ? 0.04 : 0.012;
  vec3 base = mix(iPos.xyz, uCam, lift);
  float flick = 0.86 + 0.09 * sin(uTime * 5.3 + iPos.w * 17.0) + 0.05 * sin(uTime * 11.7 + iPos.w * 5.0);
  vec4 c = uViewProj * vec4(base, 1.0);
  if (c.w <= 0.0) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
  float size = iColor.a * uPixel;
  if (uKind == 0) size *= mix(1.0, flick * 1.35, uNight);
  if (uKind == 4) size = clamp(iColor.a * uFocal / c.w * uViewport.y * 0.5, 18.0 * uPixel, 150.0 * uPixel);
  // The palanquin floats just above the place's lamp.
  vec2 corner = aCorner + vec2(0.0, uKind == 3 ? 0.95 : 0.0);
  gl_Position = vec4(c.xy + corner * size / uViewport * c.w * 2.0, c.z, c.w);
  vUv = aCorner;
  vColor = vec4(iColor.rgb, flick);
}
`;

export const glowFS = ({ walker = PLAIN_WALKER } = {}) => HEAD + `
in vec2 vUv;
in vec4 vColor;
out vec4 outColor;
uniform float uNight, uTime;
uniform int uKind;
uniform sampler2D uNoise;
` + walker + `
void main() {
  float r = length(vUv);
  if (uKind == 3) { outColor = walker(vUv, uTime, uNight, vColor.a); return; }
  if (uKind == 4) {
    // Winter closes over the shrine: a soft, slowly drifting snow mist.
    float n = texture(uNoise, vUv * 0.09 + vec2(uTime * 0.008 + vColor.r, uTime * 0.003)).r;
    float m = texture(uNoise, vUv * 0.21 - vec2(uTime * 0.012, vColor.g)).r;
    float a = smoothstep(1.0, 0.15, length(vUv * vec2(1.0, 1.7))) * smoothstep(0.32, 0.72, n * 0.6 + m * 0.4) * 0.85;
    vec3 mist = mix(vec3(0.86, 0.9, 0.97), vec3(0.2, 0.25, 0.4), uNight);
    outColor = vec4(mist * a, a);
    return;
  }
  vec3 col;
  if (uKind == 1) {
    // A soft jyoti: a breathing halo around a small rising flame.
    float breathe = 0.5 + 0.5 * sin(uTime * 1.7);
    float aura = exp(-r * r * 6.0) * (0.34 + 0.1 * breathe);
    float ring = exp(-pow((r - 0.52 - 0.05 * breathe) * 11.0, 2.0)) * (0.26 - 0.08 * breathe);
    float y = vUv.y - 0.08;
    float w = 0.075 * (1.0 - smoothstep(-0.02, 0.4, y)) + 0.008;
    float sway = sin(uTime * 3.1 + vUv.y * 9.0) * 0.012 * smoothstep(0.0, 0.3, y);
    float flame = exp(-pow((vUv.x - sway) / w, 2.0)) * smoothstep(-0.1, 0.03, y) * smoothstep(0.44, 0.1, y) * vColor.a;
    col = (vColor.rgb * (aura + ring) + mix(vColor.rgb, vec3(1.0, 0.95, 0.82), 0.65) * flame * 0.95)
        * smoothstep(1.0, 0.75, r) * mix(0.85, 1.1, uNight);
  } else {
    float night = uKind == 2 ? 1.0 : uNight;
    float halo = exp(-r * r * 7.0) * mix(0.35, 0.8, night);
    float core = smoothstep(0.16, 0.05, r) * night * vColor.a;
    vec3 warm = mix(vColor.rgb, vec3(1.0, 0.58, 0.2), uNight * 0.55);
    col = (warm * halo + mix(warm, vec3(1.0, 0.9, 0.7), 0.5) * core) * smoothstep(1.0, 0.7, r);
  }
  outColor = vec4(col, 0.0);
}
`;

export const snowVS = HEAD + `
uniform mat4 uViewProj;
uniform vec3 uCenter, uCam;
uniform float uBox, uTime, uPixel;
out float vA;
float h(float n) { return fract(sin(n) * 43758.5453); }
void main() {
  float i = float(gl_VertexID);
  vec3 p = vec3(h(i * 1.3), h(i * 7.1 + 3.0), h(i * 3.7 + 1.0));
  p.y = fract(p.y - uTime * (0.035 + 0.03 * h(i * 11.0)));
  p.x = fract(p.x + sin(uTime * 0.4 + i) * 0.012 + uTime * 0.006);
  vec3 w = uCenter + (p - vec3(0.5, 0.15, 0.5)) * vec3(uBox, uBox * 0.55, uBox);
  vec4 c = uViewProj * vec4(w, 1.0);
  float d = distance(uCam, w);
  gl_Position = c;
  gl_PointSize = clamp(uBox * 3.2 / max(d, 0.1), 1.0, 4.5) * uPixel;
  vA = 0.75 * smoothstep(0.0, 0.2, p.y) * smoothstep(1.0, 0.8, p.y);
}
`;

export const snowFS = HEAD + `
in float vA;
out vec4 outColor;
uniform float uAlpha;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  float a = smoothstep(1.0, 0.2, r) * vA * uAlpha;
  outColor = vec4(vec3(0.94, 0.96, 1.0) * a, a);
}
`;
