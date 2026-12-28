// The akhand dhuni: an earthen kund heaped with vibhuti ash, long logs fed in from one side and a
// trishul planted behind it, a small saffron dhwaja tied below its prongs. It never goes out: banked, the
// embers keep breathing under the ash. uFire 1 = lit. Coordinates are in units of the hearth radius.
export default {
  embers: 34,
  rise: 0.7,
  fragment: `
in vec2 vP;
out vec4 o;
uniform float uTime, uFire, uCalm;
uniform vec4 uHearth;
uniform vec3 uSky, uSun;

const vec3 FLAMELIGHT = vec3(1.0, 0.5, 0.17);

vec4 over(vec4 dst, vec4 src) { return src + dst * (1.0 - src.a); }
vec4 paint(vec4 dst, vec3 col, float a) { return over(dst, vec4(col * a, a)); }
float sq(float v) { return v * v; }
float ellipse(vec2 p, vec2 c, vec2 r) { return length((p - c) / r); }

float seg(vec2 p, vec2 a, vec2 b, out float h) {
  vec2 pa = p - a, ba = b - a;
  h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h);
}

float rockHeight(vec2 p) {
  return fbm(p * vec2(2.1, 3.8)) + 0.3 * abs(noise(p * vec2(5.0, 8.0) + 3.0) - 0.5);
}

float tongue(vec2 q, vec2 base, float w, float tall, float seed, float t) {
  vec2 r = q - base;
  float y = -r.y / tall;
  if (y < -0.16 || y > 1.45 || abs(r.x) > w * 2.6) return 0.0;
  float n = fbm(vec2(r.x * 3.4 + seed, r.y * 2.6 + t * 2.8));
  float lick = noise(vec2(r.x * 8.0 + seed * 3.0, r.y * 4.6 + t * 5.0));
  float x = r.x + (n - 0.5) * 0.48 * (0.16 + y) + sin(t * 1.8 + seed + y * 3.0) * 0.05 * y;
  float width = w * sqrt(clamp(1.0 - y * 0.9, 0.0, 1.0)) * mix(0.72, 1.0, smoothstep(-0.02, 0.2, y)) * smoothstep(-0.16, 0.0, y);
  return 1.0 - abs(x) / max(width, 0.012) + (lick - 0.56) * 1.05 * clamp(y, 0.0, 1.0) - y * y * 0.5;
}

vec4 logPiece(vec2 q, vec2 a, vec2 b, float r, float seed, float glow, float light, float t) {
  float h;
  float d = seg(q, a, b, h) - r * (1.06 - 0.16 * h) + (noise(q * 23.0 + seed) - 0.5) * 0.028;
  float cover = smoothstep(0.012, -0.012, d);
  if (cover <= 0.0) return vec4(0.0);
  vec2 ba = b - a, pa = q - a;
  float side = clamp((ba.x * pa.y - ba.y * pa.x) / (length(ba) * r), -1.0, 1.0) * sign(ba.x);
  float bark = noise(vec2(h * 40.0 + seed, side * 2.2));
  float groove = noise(vec2(h * 9.0, side * 7.0 + seed));
  vec3 col = mix(vec3(0.07, 0.045, 0.03), vec3(0.23, 0.145, 0.085), bark) * (0.6 + 0.7 * groove);
  col *= 0.35 + 0.65 * sqrt(1.0 - side * side * 0.96);
  col += col * (uSky * 0.9 + uSun) * max(-side, 0.0);
  col += col * FLAMELIGHT * light * smoothstep(0.35, 1.0, h) * 2.6;
  // the end resting in the fire is charred and glows
  float burnt = smoothstep(0.66, 0.86, h);
  col = mix(col, vec3(0.04, 0.032, 0.028) + col * 0.2, burnt);
  float crack = smoothstep(0.52, 0.76, noise(vec2(h * 28.0 + seed, side * 3.4 - t * 0.16)));
  col += vec3(1.0, 0.36, 0.05) * crack * smoothstep(0.74, 0.97, h) * glow * 1.3;
  col = mix(col, vec3(0.45, 0.43, 0.42) * (0.3 + uSky * 0.4 + light * 0.3), smoothstep(0.92, 1.0, h) * smoothstep(0.55, 0.75, noise(q * 26.0 + seed)));
  return vec4(col * cover, cover);
}

void main() {
  float R = uHearth.z;
  vec2 q = (vP - uHearth.xy) / R;
  float t = uTime * (1.0 - 0.55 * uCalm);
  float flicker = 0.88 + 0.08 * noise(vec2(t * 5.2, 0.5)) + 0.06 * noise(vec2(t * 12.0, 3.5));
  float fire = uFire * flicker;
  float breath = 0.62 + 0.38 * sin(t * 1.3 + 0.8 * sin(t * 0.37)) * (1.0 - 0.6 * uCalm);
  float glow = mix(breath * 0.9, 1.0, uFire);
  // what the embers or flames light around them
  float light = fire + (1.0 - uFire) * 0.16 * breath;
  vec3 ambient = vec3(0.22) + uSky * 0.7 + uSun * 0.7;
  vec4 acc = vec4(0.0);

  // the bank it sits on, sloping down to the water
  float edge = 0.2 + 0.18 * noise(vec2(q.x * 1.5, 4.0)) + 0.08 * noise(vec2(q.x * 4.6, 9.0)) + 0.025 * noise(vec2(q.x * 19.0, 2.0))
    + smoothstep(1.3, 2.9, q.x) * 1.7;
  float rockMask = smoothstep(-0.014, 0.014, q.y - edge) * (1.0 - smoothstep(2.2, 2.95, q.x));
  if (rockMask > 0.0) {
    float h0 = rockHeight(q);
    vec3 nrm = normalize(vec3((h0 - rockHeight(q + vec2(0.025, 0.0))) * 7.0, (h0 - rockHeight(q + vec2(0.0, 0.025))) * 7.0, 1.0));
    vec3 albedo = mix(vec3(0.05, 0.052, 0.068), vec3(0.16, 0.14, 0.135), smoothstep(0.3, 0.7, h0)) * (0.82 + 0.36 * noise(q * 26.0));
    vec2 fq = (q - vec2(0.0, 0.45)) * vec2(0.6, 1.05);
    float warm = light / (1.0 + dot(fq, fq) * 2.2);
    float ledge = exp(-(q.y - edge) / 0.045);
    float lit = max(dot(nrm, normalize(vec3(vec2(0.0, 0.15) - q, 0.5))), 0.0);
    vec3 rock = albedo * (0.25 + uSky * (0.8 + 1.4 * max(-nrm.y, 0.0)));
    rock += albedo * FLAMELIGHT * warm * lit * 6.0 + FLAMELIGHT * warm * ledge * 0.14;
    rock += uSky * ledge * 0.14 + albedo * uSun * max(dot(nrm, normalize(vec3(-0.5, -0.7, 0.5))), 0.0) * 1.4;
    rock *= 1.0 - smoothstep(0.6, 1.5, q.y) * 0.6;
    acc = over(acc, vec4(rock, 1.0) * rockMask);
  }
  acc = paint(acc, vec3(0.0), smoothstep(1.18, 0.55, ellipse(q, vec2(-0.05, 0.34), vec2(1.55, 0.46))) * 0.55);

  // trishul planted behind the kund
  vec2 tp = vec2(0.66, 0.0);
  float h;
  float d = seg(q, tp + vec2(0.0, 0.1), tp + vec2(0.0, -1.84), h) - 0.03;
  vec2 cu = q - tp - vec2(0.0, -2.03);
  d = min(d, max(abs(length(cu) - 0.235) - 0.03, -cu.y - 0.02));
  float s1 = seg(q, tp + vec2(-0.235, -2.02), tp + vec2(-0.275, -2.36), h);
  d = min(d, s1 - 0.038 * (1.0 - h));
  float s2 = seg(q, tp + vec2(0.235, -2.02), tp + vec2(0.275, -2.36), h);
  d = min(d, s2 - 0.038 * (1.0 - h));
  float s3 = seg(q, tp + vec2(0.0, -1.84), tp + vec2(0.0, -2.56), h);
  d = min(d, s3 - mix(0.04, 0.055, smoothstep(0.55, 0.75, h)) * (1.0 - smoothstep(0.75, 1.0, h)));
  d = min(d, max(abs(q.y + 1.8) - 0.035, abs(q.x - tp.x) - 0.075));
  d = min(d, length(q - tp - vec2(0.0, -1.69)) - 0.052);
  float iron = smoothstep(0.012, -0.012, d);
  if (iron > 0.0) {
    float across = clamp((q.x - tp.x) / 0.05, -1.0, 1.0);
    vec3 col = vec3(0.1, 0.085, 0.08) + ambient * 0.22 * smoothstep(0.3, -0.9, across) + uSun * 0.2 * smoothstep(0.0, -1.0, across);
    col += FLAMELIGHT * light * smoothstep(0.1, -1.0, across) * 0.5 + uSky * 0.18 * smoothstep(0.55, 1.0, across);
    acc = paint(acc, col, iron);
  }
  // the dhwaja
  vec2 f = q - vec2(tp.x + 0.03, -1.6);
  float u = f.x / 0.72;
  if (u > -0.05 && u < 1.05) {
    float phase = u * 7.0 - t * 2.9;
    float wave = sin(phase) * 0.075 * u + sin(u * 13.0 - t * 4.3) * 0.022 * u;
    float y = f.y - u * 0.2 - wave;
    float halfW = mix(0.17, 0.0, clamp(u, 0.0, 1.0));
    float cover = smoothstep(0.012, -0.012, abs(y - halfW * 0.2) - halfW) * smoothstep(-0.03, 0.01, u);
    if (cover > 0.0) {
      float fold = cos(phase) * u;
      vec3 cloth = vec3(0.95, 0.42, 0.04) * (0.8 + 0.24 * fold);
      cloth *= 0.3 + 0.55 * min(ambient, vec3(1.1)) + FLAMELIGHT * light * 0.25;
      acc = paint(acc, cloth, cover);
    }
  }

  // the earthen kund
  vec2 c = vec2(-0.06, 0.18);
  vec2 outer = vec2(1.2, 0.45), inner = vec2(0.99, 0.34);
  float eo = ellipse(q, c, outer), ei = ellipse(q, c, inner);
  float grain = noise(q * 33.0), mottle = noise(q * 6.0 + 4.0);
  vec3 clay = mix(vec3(0.2, 0.115, 0.075), vec3(0.36, 0.215, 0.135), mottle) * (0.85 + 0.3 * grain);
  if (q.y < c.y && eo < 1.02) {
    float ring = smoothstep(1.02, 0.985, eo) * smoothstep(0.97, 1.01, ei);
    acc = paint(acc, clay * (ambient * 0.75 + FLAMELIGHT * light * 1.0), ring);
  }

  // vibhuti ash heaped inside, highest in the middle
  float x = (q.x - c.x) / inner.x;
  if (abs(x) < 1.0 && q.y < c.y + inner.y + 0.02) {
    float rimY = c.y - inner.y * sqrt(1.0 - x * x);
    float top = rimY - 0.3 * exp(-sq((q.x + 0.1) / 0.46)) - 0.05 * noise(vec2(q.x * 8.0, 3.0));
    float ash = q.y < c.y ? smoothstep(-0.014, 0.014, q.y - top) : smoothstep(1.02, 0.97, ei);
    if (ash > 0.0) {
      float fine = noise(q * 61.0);
      float lump = noise(q * vec2(10.0, 16.0) + 7.0);
      vec3 grey = mix(vec3(0.21, 0.195, 0.19), vec3(0.6, 0.575, 0.555), lump * 0.62 + fine * 0.38);
      float centre = exp(-(sq((q.x + 0.1) / 0.52) + sq((q.y + 0.02) / 0.24)));
      float up = smoothstep(c.y + 0.2, top, q.y);
      vec3 col = grey * (ambient * 0.62 + up * 0.18) + grey * FLAMELIGHT * light * (0.18 + 1.1 * centre);
      // embers breathe in the cracks of the ash
      float crack = smoothstep(0.53, 0.7, noise(q * vec2(9.0, 15.0) + vec2(t * 0.04, 0.0)));
      float hot = noise(q * 6.5 + vec2(t * 0.11, -t * 0.08));
      float ember = clamp(crack * smoothstep(0.08, 0.7, centre) * (0.5 + 1.1 * hot) * glow * 1.35, 0.0, 0.95);
      col = mix(col, mix(vec3(0.55, 0.07, 0.01), vec3(1.0, 0.52, 0.1), smoothstep(0.3, 0.75, hot)), ember);
      col += vec3(1.0, 0.72, 0.36) * smoothstep(0.62, 0.9, hot) * centre * crack * (0.55 * uFire + 0.12);
      col *= 1.0 - smoothstep(0.8, 1.0, abs(x)) * 0.35;
      acc = paint(acc, col, ash);
    }
  }
  vec2 gq = (q - vec2(-0.1, -0.05)) / vec2(0.6, 0.3);
  acc.rgb += FLAMELIGHT * exp(-dot(gq, gq)) * (1.0 - uFire) * breath * 0.1;

  // long logs fed in from one side
  acc = over(acc, logPiece(q, vec2(-2.35, 0.22), vec2(-0.3, -0.06), 0.072, 5.0, glow, light, t));
  acc = over(acc, logPiece(q, vec2(-2.45, 0.62), vec2(-0.16, 0.05), 0.095, 1.0, glow, light, t));
  acc = over(acc, logPiece(q, vec2(-1.95, 0.98), vec2(0.0, 0.17), 0.085, 9.0, glow, light, t));

  if (uFire > 0.01) {
    float grow = 0.35 + 0.65 * uFire;
    float fl = tongue(q, vec2(-0.1, -0.06), 0.27, 1.32 * grow, 0.0, t * 0.82);
    fl = max(fl, tongue(q, vec2(-0.33, -0.01), 0.15, 0.74 * grow, 4.1, t * 0.9));
    fl = max(fl, tongue(q, vec2(0.14, -0.02), 0.14, 0.66 * grow, 9.3, t * 0.76));
    float bed = 1.0 - length((q - vec2(-0.1, -0.05)) * vec2(2.3, 6.2)) + (noise(q * 9.0 + vec2(0.0, t * 2.8)) - 0.5) * 0.8;
    fl = max(fl, bed * 0.72 * grow);
    fl *= 0.6 + 0.4 * flicker;
    vec3 fc = mix(vec3(0.6, 0.06, 0.01), vec3(1.0, 0.36, 0.02), smoothstep(0.05, 0.36, fl));
    fc = mix(fc, vec3(1.0, 0.66, 0.15), smoothstep(0.34, 0.66, fl));
    fc = mix(fc, vec3(1.0, 0.95, 0.74), smoothstep(0.66, 1.0, fl));
    float alpha = smoothstep(-0.02, 0.46, fl) * uFire;
    acc.rgb = fc * alpha * 1.06 + acc.rgb * (1.0 - alpha * 0.72);
    acc.a = alpha * 0.72 + acc.a * (1.0 - alpha * 0.72);
    vec2 bq = (q - vec2(-0.1, -0.06)) / vec2(0.3, 0.075);
    acc.rgb += vec3(0.12, 0.2, 0.62) * exp(-dot(bq, bq)) * 0.3 * uFire;
  }

  // front of the kund, marked with a tripundra of ash and a sindoor bindu
  if (q.y >= c.y) {
    float face = smoothstep(1.02, 0.98, ellipse(q, c + vec2(0.0, 0.15), outer)) * smoothstep(0.98, 1.02, eo);
    if (face > 0.0) {
      float xo = (q.x - c.x) / outer.x;
      vec3 col = clay * (ambient * 0.56 * (1.0 - 0.45 * smoothstep(0.35, 1.0, abs(xo))) + FLAMELIGHT * light * 0.05);
      float dy = q.y - (c.y + outer.y * sqrt(max(0.0, 1.0 - xo * xo)) + 0.078);
      float lines = 0.0;
      for (int i = -1; i <= 1; i++) lines = max(lines, smoothstep(0.013, 0.006, abs(dy - float(i) * 0.034)));
      lines *= smoothstep(0.2, 0.15, abs(q.x - c.x));
      col = mix(col, vec3(0.66, 0.63, 0.6) * ambient, lines * 0.8);
      col = mix(col, vec3(0.7, 0.09, 0.07) * (ambient + 0.25), smoothstep(0.036, 0.024, length(vec2(q.x - c.x, dy))));
      acc = paint(acc, col, face);
    }
    float ring = smoothstep(1.02, 0.985, eo) * smoothstep(0.97, 1.01, ei);
    if (ring > 0.0) {
      vec3 col = clay * (ambient * 1.0 + FLAMELIGHT * light * 0.34) + ambient * 0.07 * smoothstep(0.035, 0.0, abs(eo - 0.955));
      acc = paint(acc, col, ring);
    }
  }

  // smoke, a little more while banked
  float up = -q.y;
  if (up > 0.3 && up < 3.2) {
    float sx = q.x + 0.1 - sin(up * 1.7 - t * 0.5) * 0.14 * up - up * up * 0.04;
    float w = 0.1 + up * 0.18;
    float n = fbm(vec2(q.x * 2.3 - t * 0.08, q.y * 1.5 + t * 0.44));
    float body = smoothstep(w, w * 0.15, abs(sx)) * smoothstep(0.4, 0.82, n) * smoothstep(3.2, 1.3, up) * smoothstep(0.3, 0.95, up);
    float a = body * mix(0.5, 0.1, uFire);
    acc = over(acc, vec4((vec3(0.36, 0.37, 0.42) + uSky * 0.6) * a, a));
  }
  o = acc;
}
`,
};
