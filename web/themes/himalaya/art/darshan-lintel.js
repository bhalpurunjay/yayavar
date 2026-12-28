// A carved deodar beam for the temple bell, strung with a marigold toran and mango leaves.
// Lengths are design px times uBeam.w; uBeam.z is the beam's underside.
export default {
  above: 30,
  below: 66,
  fragment: `
in vec2 vP;
out vec4 o;
uniform vec4 uBeam;
uniform float uHook, uTime, uWind, uCalm, uFire, uAlpha;
uniform vec3 uTint, uLight;

vec4 over(vec4 dst, vec4 src) { return src + dst * (1.0 - src.a); }
vec4 paint(vec4 dst, vec3 col, float a) { return over(dst, vec4(col * a, a)); }

vec3 lit(vec3 albedo, float facing) {
  return albedo * (0.3 + uTint * 0.62) + albedo * uLight * facing * 0.34 + albedo * vec3(1.0, 0.5, 0.2) * uFire * 0.1;
}

// p is relative to the flower's centre, in flower radii
vec4 marigold(vec2 p, float seed, float aa) {
  float a = atan(p.y, p.x) + seed * 6.3;
  float r = length(p);
  float edge = 1.0 + 0.1 * sin(a * 11.0) + 0.05 * sin(a * 23.0 + seed * 9.0);
  float cover = smoothstep(edge + aa, edge - aa, r);
  if (cover <= 0.0) return vec4(0.0);
  vec3 base = fract(seed * 7.31) > 0.42 ? vec3(0.95, 0.46, 0.03) : vec3(0.98, 0.7, 0.06);
  float ruffle = noise(vec2(a * 4.2 + seed * 31.0, r * 6.5));
  float layer = fract(r * 2.6 + noise(vec2(a * 3.0, seed * 17.0)) * 0.6);
  vec3 col = base * (0.66 + 0.34 * ruffle) * (0.82 + 0.28 * layer) * (0.72 + 0.36 * r);
  col *= 1.0 + 0.25 * (-p.y - p.x * 0.4) * (1.0 - r * 0.4);
  return vec4(lit(col, 0.5 - p.y * 0.5) * cover, cover);
}

// a mango leaf hanging from the origin, p in leaf lengths
vec4 leaf(vec2 p, float angle, float seed, float aa) {
  float c = cos(angle), s = sin(angle);
  p = vec2(c * p.x - s * p.y, s * p.x + c * p.y);
  if (p.y < -0.05 || p.y > 1.05) return vec4(0.0);
  float w = 0.22 * pow(clamp(sin(p.y * 3.0 + 0.06), 0.0, 1.0), 0.85) * (1.0 - smoothstep(0.82, 1.0, p.y) * 0.6);
  float cover = smoothstep(aa, -aa, abs(p.x) - w) * smoothstep(1.02, 0.96, p.y);
  if (cover <= 0.0) return vec4(0.0);
  vec3 col = mix(vec3(0.05, 0.19, 0.06), vec3(0.2, 0.42, 0.1), noise(vec2(p.x * 9.0 + seed, p.y * 5.0)));
  col *= 1.0 + 0.3 * step(0.0, p.x) - 0.1;
  col += vec3(0.14, 0.2, 0.05) * smoothstep(0.022, 0.0, abs(p.x));
  col += vec3(0.05, 0.08, 0.02) * smoothstep(0.04, 0.0, abs(fract(p.y * 6.0 - abs(p.x) * 5.0) - 0.5) - 0.02);
  return vec4(lit(col, 0.6) * cover, cover);
}

void main() {
  float s = uBeam.w;
  float x0 = uBeam.x, x1 = uBeam.y, y0 = uBeam.z;
  vec2 p = vP;
  float T = 19.0 * s;
  vec4 acc = vec4(0.0);

  // a soft shade keeps the beam readable against a bright sky
  float out_ = max(x0 - p.x, 0.0) + max(p.y - y0, 0.0) * 0.6 + max(y0 - T - p.y, 0.0);
  acc = vec4(0.0, 0.0, 0.0, exp(-out_ / (14.0 * s)) * 0.24);

  // carved deodar: a rounded left end, grain, two grooves and a row of lotus petals
  float endR = T * 0.5;
  vec2 b = vec2(max(x0 + endR - p.x, 0.0), p.y - (y0 - endR));
  float d = max(length(b) - endR, p.x - x1);
  float cover = smoothstep(0.8, -0.8, d);
  if (cover > 0.0) {
    float v = (p.y - (y0 - T)) / T;
    float grain = fbm(vec2(p.x / (46.0 * s), v * 7.0 + noise(vec2(p.x / (90.0 * s), 3.0)) * 2.0));
    vec3 wood = mix(vec3(0.16, 0.078, 0.036), vec3(0.46, 0.25, 0.11), grain);
    wood *= 0.86 + 0.2 * noise(vec2(p.x / (3.0 * s), v * 40.0));
    float facing = 1.0 - v;
    float shade = 1.12 - 0.5 * v + 0.35 * smoothstep(0.14, 0.0, v);
    float groove = smoothstep(0.045, 0.0, abs(v - 0.24)) + smoothstep(0.045, 0.0, abs(v - 0.55));
    shade *= 1.0 - 0.45 * groove;
    shade += 0.25 * (smoothstep(0.04, 0.0, abs(v - 0.3)) + smoothstep(0.04, 0.0, abs(v - 0.61)));
    float cell = 12.0 * s;
    float px = mod(p.x - x0, cell) - cell * 0.5;
    float petal = abs(px) / (cell * 0.42) + max(v - 0.6, 0.0) / 0.34;
    float carve = smoothstep(0.16, 0.0, abs(petal - 0.92)) * step(0.62, v) * step(x0 + endR * 1.4, p.x);
    shade *= 1.0 - 0.5 * carve;
    shade += 0.3 * smoothstep(0.2, 0.0, abs(petal - 0.6)) * step(0.62, v) * step(x0 + endR * 1.4, p.x);
    vec3 col = lit(wood, facing) * shade;
    // a carved rosette on the end
    float rr = length(p - vec2(x0 + endR, y0 - endR)) / (endR * 0.72);
    float ra = atan(p.y - (y0 - endR), p.x - (x0 + endR));
    float rosette = smoothstep(0.12, 0.0, abs(rr - 0.75 - 0.18 * sin(ra * 8.0)));
    col = mix(col, col * 0.45, rosette * 0.8);
    col += lit(vec3(0.5, 0.3, 0.12), 1.0) * smoothstep(0.3, 0.18, rr);
    col *= 1.0 - smoothstep(-1.5, 0.0, d) * 0.35;
    acc = paint(acc, col, cover);
  }
  // brass cap and the hook that carries the chain
  float ring = abs(length(p - vec2(uHook, y0 + 2.5 * s)) - 3.6 * s) - 1.3 * s;
  float plate = max(abs(p.x - uHook) - 7.0 * s, abs(p.y - (y0 - 1.6 * s)) - 2.2 * s);
  float brass = smoothstep(0.7, -0.7, min(ring, plate));
  if (brass > 0.0) acc = paint(acc, lit(vec3(0.78, 0.55, 0.22), 1.0 - (p.y - y0) / (8.0 * s)), brass);

  // the toran: marigolds strung in swags below the beam, mango leaves where the swags meet
  float span = 62.0 * s;
  float gap = 26.0 * s;
  float leftEnd = x0 + 10.0 * s;
  float bloom = 6.2 * s;
  float breeze = (uCalm > 0.5 ? 0.0 : uWind * 0.0016);
  float side = p.x < uHook ? -1.0 : 1.0;
  // swags run outward from the hook on both sides
  float from = (p.x - uHook) * side - gap;
  float reach = side < 0.0 ? uHook - gap - leftEnd : x1 - uHook;
  float count = max(1.0, floor(reach / span + 0.5));
  float L = reach / count;
  for (int k = -2; k <= 2; k++) {
    float step_ = 9.4 * s;
    float along = (floor(from / step_ + 0.5) + float(k)) * step_;
    if (along < -0.1 || along > reach + 0.1) continue;
    float u = fract(along / L);
    float swing = sin(uTime * 1.15 + along / (40.0 * s)) * (1.0 - uCalm) * 0.9 * s + breeze * 14.0 * s;
    float sag = 4.0 * u * (1.0 - u);
    vec2 c = vec2(uHook + side * (gap + along) + swing * sag, y0 + 4.5 * s + sag * 15.0 * s);
    vec2 r = (p - c) / bloom;
    if (dot(r, r) < 2.0) acc = over(acc, marigold(r, hash12(vec2(floor(along / step_) + 40.0, side * 9.0 + 20.0)), 1.0 / bloom));
  }
  for (int k = -1; k <= 1; k++) {
    float j = floor(from / L + 0.5) + float(k);
    if (j < -0.01 || j > count + 0.01) continue;
    vec2 top = vec2(uHook + side * (gap + j * L), y0 + 3.0 * s);
    float len = 30.0 * s;
    vec2 q = (p - top) / len;
    float sway = sin(uTime * 1.4 + j * 2.1 + side) * 0.09 * (1.0 - uCalm) + breeze;
    if (abs(q.x) < 0.9 && q.y > -0.1 && q.y < 1.2) {
      acc = over(acc, leaf(q, 0.32 + sway, j * 3.0 + side, 1.0 / len));
      acc = over(acc, leaf(q, -0.3 + sway, j * 5.0 + side, 1.0 / len));
      vec2 r = (p - top - vec2(0.0, 1.5 * s)) / (bloom * 1.15);
      acc = over(acc, marigold(r, hash12(vec2(j + 3.0, side + 5.0)), 1.0 / bloom));
    }
  }
  // a short strand hanging from the beam's end
  for (int k = 0; k < 4; k++) {
    float n = float(k);
    float swing = sin(uTime * 1.3 + n * 0.6) * (1.0 - uCalm) * 0.9 * s + breeze * 8.0 * s;
    vec2 c = vec2(x0 + 5.0 * s + swing * (n + 1.0) * 0.6, y0 + 7.0 * s + n * 10.0 * s);
    vec2 r = (p - c) / (bloom * (1.0 - n * 0.08));
    if (dot(r, r) < 2.0) acc = over(acc, marigold(r, hash12(vec2(n + 11.0, 7.0)), 1.0 / bloom));
  }
  o = acc * uAlpha;
}
`,
};
