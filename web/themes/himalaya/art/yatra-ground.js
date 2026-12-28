// Himalayan ground: terraced foothills, deodar belt, alpine meadows, rock, snow and the dry rain-shadow side.
// The Yatra engine inserts `source` into its terrain shader, which provides fbm, vnoise, lin, uGreen and uSnowline.
export const ground = {
  defines: `
#define TREELINE vec2(2700.0, 3400.0)
#define ALPEN vec2(3900.0, 6000.0)
#define MIST_FLOOR vec2(420.0, 1000.0)
#define HAZE_BASE 900.0
#define RIVER_LOWLAND vec2(330.0, 650.0)
`,
  source: `
vec3 groundColor(vec2 p, float h, float slope, float flat8, float curv, float flute, float north, float dry, float foot, out float snow) {
  float n1 = fbm(p * 0.085);
  float n2 = fbm(p * 0.62);
  float fade = 1.0 - smoothstep(0.04, 0.32, foot);
  float n3 = mix(0.5, vnoise(p * 4.6), fade);
  float hj = h + (n1 - 0.5) * 520.0 + (n2 - 0.5) * 240.0 + (n3 - 0.5) * 90.0;

  vec3 c = mix(lin(vec3(0.50, 0.47, 0.33)), lin(vec3(0.36, 0.45, 0.25)), uGreen);
  float field = vnoise(p * 0.45);
  c = mix(c, lin(vec3(0.56, 0.50, 0.30)), smoothstep(0.55, 0.8, field) * (1.0 - uGreen * 0.7) * 0.7);
  c = mix(c, lin(vec3(0.40, 0.43, 0.29)), smoothstep(0.4, 0.7, fbm(p * 0.16 + 1.7)) * 0.6);
  c = mix(c, lin(vec3(0.24, 0.34, 0.18)), smoothstep(330.0, 640.0, hj));
  c = mix(c, mix(lin(vec3(0.37, 0.39, 0.23)), lin(vec3(0.28, 0.40, 0.20)), uGreen), smoothstep(1150.0, 1750.0, hj));
  c = mix(c, mix(lin(vec3(0.15, 0.25, 0.20)), lin(vec3(0.16, 0.30, 0.19)), uGreen), smoothstep(2050.0, 2550.0, hj));
  c = mix(c, mix(lin(vec3(0.38, 0.34, 0.23)), lin(vec3(0.29, 0.39, 0.22)), uGreen), smoothstep(3150.0, 3450.0, hj));
  c = mix(c, mix(lin(vec3(0.60, 0.49, 0.31)), lin(vec3(0.45, 0.53, 0.25)), uGreen), smoothstep(3520.0, 3820.0, hj));
  c = mix(c, lin(vec3(0.48, 0.42, 0.37)), smoothstep(4300.0, 4800.0, hj));
  c = mix(c, lin(vec3(0.43, 0.41, 0.42)), smoothstep(5200.0, 5800.0, hj));
  float terr = smoothstep(0.56, 0.72, vnoise(p * 1.35)) * smoothstep(700.0, 1100.0, h)
             * (1.0 - smoothstep(1900.0, 2350.0, h)) * (1.0 - smoothstep(0.07, 0.2, slope));
  c = mix(c, mix(lin(vec3(0.57, 0.51, 0.31)), lin(vec3(0.43, 0.53, 0.25)), uGreen), terr * 0.75);

  vec3 arid = mix(lin(vec3(0.67, 0.55, 0.39)), lin(vec3(0.56, 0.44, 0.34)), smoothstep(4600.0, 5500.0, hj));
  arid = mix(arid, lin(vec3(0.66, 0.46, 0.33)), smoothstep(0.54, 0.72, fbm(p * 0.05 + 7.3)) * 0.8);
  arid = mix(arid, lin(vec3(0.74, 0.65, 0.48)), smoothstep(0.62, 0.8, n2) * 0.5);
  arid = mix(arid, lin(vec3(0.50, 0.43, 0.37)), smoothstep(5400.0, 6000.0, hj));
  c = mix(c, arid, dry * smoothstep(2500.0, 3700.0, hj));

  float steep = smoothstep(0.15, 0.33, slope + (n2 - 0.5) * 0.1 + (n3 - 0.5) * 0.06);
  vec3 rock = mix(lin(vec3(0.43, 0.37, 0.32)), lin(vec3(0.34, 0.33, 0.36)), smoothstep(3800.0, 5600.0, h));
  rock = mix(rock, lin(vec3(0.58, 0.45, 0.35)), dry * 0.6);
  // Tilted strata give close faces the grain of real rock.
  float strata = mix(0.5, vnoise(vec2(h * 0.02 + p.x * 0.9 + n2 * 2.0, p.y * 0.35)), fade);
  c = mix(c, rock * (0.72 + 0.3 * n3 + 0.3 * strata), steep * smoothstep(1500.0, 3200.0, h));
  c *= 0.9 + 0.2 * n2;

  float dryLift = mix(1900.0, 900.0, smoothstep(3000.0, 5000.0, uSnowline));
  float line = uSnowline + dry * dryLift - north * 800.0 + (n1 - 0.5) * 700.0 + (n2 - 0.5) * 420.0 + curv * 320.0;
  snow = smoothstep(line - 260.0, line + 380.0, h + (n3 - 0.5) * 320.0);
  // Winter snow slides off steep faces, so rock shows; broad-scale steepness keeps coverage consistent across resolutions.
  float shed = max(smoothstep(0.13, 0.32, flat8 + (n3 - 0.5) * 0.08), smoothstep(0.15, 0.34, slope + (n3 - 0.5) * 0.14 + (strata - 0.5) * 0.1));
  shed = max(shed, smoothstep(0.3, 0.95, curv + (n3 - 0.5) * 0.3) * smoothstep(0.08, 0.24, slope) * 0.85);
  shed = max(shed, smoothstep(0.56, 0.74, flute) * smoothstep(0.09, 0.28, slope) * 0.8);
  snow *= 1.0 - shed * 0.93;
  snow = max(snow, smoothstep(5550.0 + dry * 250.0, 6150.0 + dry * 250.0, hj) * (1.0 - smoothstep(0.2, 0.4, slope) * 0.88));
  snow *= 1.0 - dry * 0.3 * smoothstep(0.45, 0.7, fbm(p * 0.21 + 3.1));
  c = mix(c, lin(vec3(0.79, 0.83, 0.90)) * (0.93 + 0.08 * n2), snow);
  return c;
}
`,
  // The winter walk: a small palanquin with its chhatri, lit from within (no deity is shown).
  walker: `
vec4 walker(vec2 p, float time, float night, float phase) {
  float sway = sin(time * 5.0 + phase * 6.0) * 0.05;
  p = mat2(cos(sway), -sin(sway), sin(sway), cos(sway)) * p;
  float aa = 0.04;
  float pole = smoothstep(aa, 0.0, abs(p.y + 0.14) - 0.035) * smoothstep(aa, 0.0, abs(p.x) - 0.74);
  vec2 q = (p - vec2(0.0, 0.08)) / vec2(0.36, 0.3);
  float dome = smoothstep(0.1, -0.05, length(q) - 1.0) * step(0.08, p.y);
  float finial = smoothstep(aa, 0.0, length(p - vec2(0.0, 0.43)) - 0.06);
  vec2 b = abs(p - vec2(0.0, -0.05)) - vec2(0.27, 0.13);
  float box = smoothstep(aa, 0.0, max(b.x, b.y));
  float window = smoothstep(aa, 0.0, length((p - vec2(0.0, -0.04)) * vec2(1.0, 0.8)) - 0.07);
  vec3 col = mix(vec3(0.0), vec3(0.93, 0.72, 0.3), pole);
  col = mix(col, vec3(0.86, 0.33, 0.2), box);
  col = mix(col, mix(vec3(0.99, 0.66, 0.22), vec3(0.8, 0.2, 0.2), step(0.5, fract(p.x * 4.2))), dome);
  col = mix(col, vec3(1.0, 0.86, 0.45), max(finial, window));
  float a = max(max(pole, box), max(dome, max(finial, window)));
  float r = length(p);
  float halo = exp(-r * r * 4.0) * mix(0.35, 0.6, night) * smoothstep(1.0, 0.75, r);
  return vec4(col * a + vec3(1.0, 0.62, 0.26) * halo * (1.0 - a), a);
}
`,
};
