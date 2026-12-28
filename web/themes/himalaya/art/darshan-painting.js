// The Himalaya, painted for when no photograph is available: layered ranges, snow couloirs and deodars.
// The darshan view prepends the GLSL header and noise helpers (hash12, noise, fbm), sets uSize and the
// palette uniforms for the hour, and reads the alpha channel as "open sky".
const fragment = `
out vec4 o;
uniform vec2 uSize;
uniform vec3 uTop, uMid, uLow, uSnowLit, uSnowShade, uRockLit, uRockShade, uForest, uFog;
uniform float uLightSide;

float ridged(float x, float seed) {
  float v = 0.0, a = 0.55, f = 1.0;
  for (int i = 0; i < 6; i++) {
    v += a * (1.0 - abs(noise(vec2(x * f, seed + float(i) * 17.0)) * 2.0 - 1.0));
    a *= 0.5;
    f *= 2.1;
  }
  return v;
}

float nearBase(float x) { return 0.9 - ridged(x * 1.1 + 6.0, 83.0) * 0.13; }

float deodars(vec2 p, float px) {
  float density = 46.0;
  float i = floor(p.x * density);
  float cover = 0.0;
  for (int k = -2; k <= 2; k++) {
    float id = i + float(k);
    float cx = (id + 0.5 + (hash12(vec2(id, 7.0)) - 0.5) * 0.9) / density;
    float tall = 0.075 * (0.35 + 0.65 * hash12(vec2(id, 11.0)));
    float dy = (nearBase(cx) + 0.014 - p.y) / tall;
    if (dy < 0.0 || dy > 1.0) continue;
    float tier = fract(dy * 6.0 + hash12(vec2(id, 3.0)));
    float width = (1.0 - dy) * tall * 0.22 * (0.55 + 0.65 * (1.0 - tier));
    cover = max(cover, smoothstep(px, -px, abs(p.x - cx) - width - px * 0.4));
  }
  return cover;
}

void main() {
  vec2 uv = gl_FragCoord.xy / uSize;
  float asp = uSize.x / uSize.y;
  vec2 p = vec2(uv.x * asp, uv.y);
  float px = 1.2 / uSize.y;

  vec3 col = mix(mix(uTop, uMid, smoothstep(0.0, 0.45, uv.y)), uLow, smoothstep(0.28, 0.72, uv.y));
  float cloud = fbm(vec2(p.x * 1.2 + fbm(p * 2.0) * 0.6, uv.y * 9.0));
  cloud = smoothstep(0.5, 0.8, cloud) * smoothstep(0.03, 0.22, uv.y) * smoothstep(0.58, 0.34, uv.y);
  col = mix(col, uLow * 1.12 + 0.04, cloud * 0.42);
  float sky = 1.0;

  float farTop = 0.57 - ridged(p.x * 1.7 + 9.0, 40.0) * 0.15;
  float m = smoothstep(farTop - px, farTop + px, uv.y);
  vec3 farCol = mix(uSnowShade, uRockShade, smoothstep(0.38, 0.62, fbm(p * vec2(9.0, 26.0))));
  col = mix(col, mix(farCol, uFog, 0.55), m);
  sky *= 1.0 - m;

  // peaks painted back to front, so nearer cones overlap farther ones
  vec4 peaks[4] = vec4[4](
    vec4(0.13 * asp, 0.45, 0.46, 0.5), vec4(0.79 * asp, 0.3, 0.56, 0.6),
    vec4(0.37 * asp, 0.34, 0.6, 0.66), vec4(0.585 * asp, 0.165, 0.74, 0.68));
  for (int i = 0; i < 4; i++) {
    vec4 pk = peaks[i];
    float seed = float(i) * 13.0;
    float dx = p.x - pk.x;
    float top = pk.y + (dx < 0.0 ? -dx * pk.z : dx * pk.w);
    float summit = smoothstep(0.0, 0.16, abs(dx));
    top += ((ridged(p.x * 4.2 + seed, 3.0) - 0.62) * 0.1 + (noise(vec2(p.x * 52.0, seed)) - 0.5) * 0.011) * (0.22 + 0.78 * summit);
    if (i == 0) top = min(top, 0.66);
    m = smoothstep(top - px, top + px, uv.y);
    if (m <= 0.0) continue;
    float drop = max(uv.y - pk.y, 0.0);
    float arete = pk.x - drop * 0.16 + (fbm(vec2(drop * 11.0, pk.x * 3.0)) - 0.5) * 0.2 * (0.15 + drop * 1.6);
    float side = smoothstep(-px * 2.0, px * 3.0, (p.x - arete) * uLightSide);
    float ang = dx / (drop + 0.09);
    float warp = fbm(p * 6.0) * 0.7;
    float r1 = ridged(ang * 2.4 + warp, 21.0 + seed);
    float r2 = ridged((ang + 0.035 * uLightSide) * 2.4 + warp, 21.0 + seed);
    float facet = clamp((r2 - r1) * 8.0, -1.0, 1.0);
    float lit = clamp(side * 0.82 + facet * 0.42 + 0.06, 0.0, 1.0);
    // rock shows as streaks running down the fall line, with a few broken strata
    float streaks = fbm(vec2(ang * 9.0 + warp * 2.0, drop * 5.0 + seed));
    float rockBands = smoothstep(0.55, 0.72, fbm(vec2(ang * 1.6, uv.y * 24.0 + ang * 2.6)));
    float snowiness = smoothstep(0.72, 0.28, uv.y) * 0.95 + (streaks - 0.5) * 1.3 + (fbm(p * 30.0) - 0.5) * 0.35
      + (r1 - 0.55) * 0.8 - rockBands * 0.35;
    float isSnow = smoothstep(0.2, 0.32, snowiness);
    vec3 rock = mix(uRockShade, uRockLit, lit) * (0.8 + 0.32 * noise(p * vec2(110.0, 190.0)));
    vec3 snow = mix(uSnowShade, uSnowLit, lit) * (0.93 + 0.1 * fbm(p * 70.0));
    vec3 face = mix(rock, snow, isSnow);
    face += uSnowLit * 0.1 * side * isSnow * smoothstep(0.42, 0.16, uv.y);
    face += uSnowLit * 0.12 * side * smoothstep(px * 14.0, 0.0, uv.y - top);
    face = mix(face, uFog, float(3 - i) * 0.09 + smoothstep(0.4, 0.72, uv.y) * 0.62);
    col = mix(col, face, m);
    sky *= 1.0 - m;
  }

  col = mix(col, uFog, exp(-pow((uv.y - 0.66) / 0.05, 2.0)) * 0.45 * smoothstep(0.3, 0.75, fbm(vec2(p.x * 2.0, uv.y * 30.0))));

  float midTop = 0.75 - ridged(p.x * 1.3 + 2.0, 61.0) * 0.16 - noise(vec2(p.x * 120.0, 1.0)) * 0.006;
  m = smoothstep(midTop - px, midTop + px, uv.y);
  float grove = fbm(p * vec2(70.0, 44.0));
  vec3 midCol = mix(uForest, uFog, 0.4) * (0.84 + 0.3 * grove);
  midCol = mix(midCol, uFog, smoothstep(0.02, 0.2, uv.y - midTop) * 0.55);
  col = mix(col, midCol, m);
  sky *= 1.0 - m;

  col = mix(col, uFog, exp(-pow((uv.y - 0.82) / 0.045, 2.0)) * 0.55 * smoothstep(0.35, 0.75, fbm(vec2(p.x * 3.0 + 4.0, uv.y * 26.0))));

  float near = nearBase(p.x);
  m = max(smoothstep(near - px, near + px, uv.y), deodars(p, px));
  vec3 nearCol = uForest * (0.72 + 0.34 * fbm(p * 55.0));
  nearCol = mix(nearCol, uFog, smoothstep(0.03, 0.14, uv.y - near) * 0.18);
  col = mix(col, nearCol, m);
  sky *= 1.0 - m;

  o = vec4(col, sky);
}
`;

const palette = (uTop, uMid, uLow, uSnowLit, uSnowShade, uRockLit, uRockShade, uForest, uFog, uLightSide) => ({
  uTop, uMid, uLow, uSnowLit, uSnowShade, uRockLit, uRockShade, uForest, uFog, uLightSide,
});

export default {
  fragment,
  focal: [0.565, 0.3],
  palettes: {
    brahma: palette([0.03, 0.04, 0.12], [0.11, 0.1, 0.27], [0.4, 0.27, 0.45], [0.62, 0.6, 0.84], [0.2, 0.22, 0.45],
      [0.2, 0.18, 0.32], [0.07, 0.08, 0.17], [0.03, 0.045, 0.09], [0.22, 0.2, 0.38], 1),
    dawn: palette([0.2, 0.3, 0.58], [0.64, 0.55, 0.72], [1.0, 0.74, 0.56], [1.0, 0.7, 0.54], [0.46, 0.5, 0.72],
      [0.62, 0.34, 0.3], [0.21, 0.2, 0.32], [0.07, 0.11, 0.16], [0.76, 0.62, 0.68], -1),
    day: palette([0.17, 0.39, 0.74], [0.44, 0.65, 0.9], [0.8, 0.89, 0.97], [0.98, 0.98, 1.0], [0.56, 0.69, 0.9],
      [0.47, 0.42, 0.4], [0.22, 0.25, 0.34], [0.09, 0.19, 0.17], [0.7, 0.79, 0.9], 1),
    dusk: palette([0.17, 0.18, 0.42], [0.7, 0.42, 0.56], [1.0, 0.64, 0.36], [1.0, 0.63, 0.38], [0.36, 0.33, 0.58],
      [0.62, 0.3, 0.2], [0.17, 0.13, 0.26], [0.06, 0.06, 0.11], [0.62, 0.4, 0.5], 1),
    night: palette([0.015, 0.025, 0.08], [0.045, 0.07, 0.17], [0.11, 0.15, 0.3], [0.5, 0.6, 0.86], [0.14, 0.2, 0.4],
      [0.12, 0.15, 0.27], [0.04, 0.055, 0.12], [0.012, 0.022, 0.045], [0.11, 0.16, 0.3], 1),
  },
};
