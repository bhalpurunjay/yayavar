// The ground of the view, drawn with WebGL2: a polar mesh around the viewer, shaped by the elevation
// data with rock detail finer than it, lit by the Sun and Moon with cast shadows, then hazed by
// distance. It draws only when asked, so it costs nothing while the light stands still.
import { mix, skyAt, smooth } from './sky.js';

const RAD = Math.PI / 180;
const CURVE = (1 - 0.13) / (2 * 6371000); // the earth falls away, less the usual refraction
const RINGS = 390;
const PAGE = [11, 15, 30];

const COMMON = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform sampler2D uFine, uCoarse;
uniform vec2 uFinePos, uCoarsePos;   // the viewer, in texels
uniform float uFineMpp, uCoarseMpp, uEye, uPixelAngle, uSnowline, uTreeline;
const float CURVE = ${CURVE.toExponential(6)};

float bilinear(sampler2D t, vec2 p) {
  vec2 q = p - 0.5;
  ivec2 i = ivec2(floor(q));
  vec2 f = q - vec2(i);
  ivec2 hi = textureSize(t, 0) - 1;
  float a = texelFetch(t, clamp(i, ivec2(0), hi), 0).r;
  float b = texelFetch(t, clamp(i + ivec2(1, 0), ivec2(0), hi), 0).r;
  float c = texelFetch(t, clamp(i + ivec2(0, 1), ivec2(0), hi), 0).r;
  float d = texelFetch(t, clamp(i + ivec2(1, 1), ivec2(0), hi), 0).r;
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
// Height of the measured ground, metres east and north of the viewer.
float ground(vec2 en) {
  vec2 off = vec2(en.x, -en.y);
  vec2 pf = uFinePos + off / uFineMpp;
  vec2 size = vec2(textureSize(uFine, 0));
  float edge = min(min(pf.x, pf.y), min(size.x - pf.x, size.y - pf.y));
  if (edge > 24.0) return bilinear(uFine, pf);
  float wide = bilinear(uCoarse, uCoarsePos + off / uCoarseMpp);
  return edge <= 0.0 ? wide : mix(wide, bilinear(uFine, pf), edge / 24.0);
}

float hash(ivec2 p) {
  uvec2 q = uvec2(p) * uvec2(1597334677u, 3812015801u);
  return float((q.x ^ q.y) * 1597334677u) * (1.0 / 4294967296.0);
}
// Value noise with its derivative.
vec3 noised(vec2 x) {
  ivec2 i = ivec2(floor(x));
  vec2 f = fract(x);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec2 du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
  float a = hash(i), b = hash(i + ivec2(1, 0)), c = hash(i + ivec2(0, 1)), d = hash(i + ivec2(1, 1));
  float k = a - b - c + d;
  return vec3(a + (b - a) * u.x + (c - a) * u.y + k * u.x * u.y,
    du * vec2(b - a + k * u.y, c - a + k * u.x));
}

float rugged(float h) { return mix(0.3, 1.0, smoothstep(uTreeline - 900.0, uSnowline + 600.0, h)); }

// Ridged rock detail: x is metres of relief, yz its slope. Octaves finer than the footprint fade out.
vec3 relief(vec2 p, float footprint, float amount) {
  float h = 0.0;
  vec2 g = vec2(0.0), damp = vec2(0.0);
  float wave = 900.0, amp = 72.0;
  mat2 m = mat2(1.0);
  const mat2 turn = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 6; i++) {
    float fade = clamp(wave / (footprint * 3.0) - 0.6, 0.0, 1.0);
    if (fade <= 0.0) break;
    vec3 n = noised(m * p / wave + float(i) * 17.3);
    float s = 2.0 * n.x - 1.0;
    float soft = sqrt(s * s + 0.02);   // a rounded crease, so near slopes do not look scaly
    float ridge = 1.0 - soft;
    vec2 slope = transpose(m) * (-4.0 * (s / soft) * ridge * n.yz);
    damp += slope * 0.22;
    float weight = amp * fade / (1.0 + dot(damp, damp) * 0.3);
    h += weight * (ridge * ridge - 0.4);
    g += weight * slope / wave;
    m = turn * m;
    wave *= 0.5;
    amp *= 0.52;
  }
  return vec3(h, g) * amount;
}
`;

const VERTEX = `${COMMON}
uniform float uFrom, uTo, uY0, uK;
uniform vec2 uSize;
uniform int uCols;
out vec2 vPos;
out float vDist;
out float vHeight;
out float vCrest;

float ringDistance(int r) { return r < 64 ? 120.0 + 45.0 * float(r) : 3000.0 * pow(1.012, float(r - 64)); }
float elevation(float h, float d) { return degrees(atan(h - uEye - d * d * CURVE, d)); }

void main() {
  int col = gl_VertexID / 2;
  int ring = gl_InstanceID + gl_VertexID % 2;
  float t = float(col) / float(uCols);
  float az = mix(uFrom, uTo, t);
  float d = ringDistance(ring);
  vec2 dir = vec2(sin(az), cos(az));
  vec2 en = d * dir;
  float base = ground(en);
  float h = base + relief(en, max(d * uPixelAngle * 1.6, 8.0), rugged(base)).x * smoothstep(150.0, 1500.0, d);
  float angle = elevation(h, d);
  // how sharply the ground beyond falls away: the crest of a ridge standing against what is behind it
  float near = ringDistance(ring + 3), far = ringDistance(ring + 9);
  vCrest = elevation(base, d) - max(elevation(ground(dir * near), near), elevation(ground(dir * far), far));
  float y = uY0 - uK * (angle <= 28.0 ? angle : 28.0 + (angle - 28.0) * 0.42);
  if (ring == 0) y = uSize.y + 8.0;   // a skirt, so the nearest ground reaches the bottom edge
  gl_Position = vec4(t * 2.0 - 1.0, 1.0 - 2.0 * y / uSize.y, clamp(d / 160000.0, 0.0, 1.0) * 2.0 - 1.0, 1.0);
  vPos = en;
  vDist = d;
  vHeight = h;
}
`;

const FRAGMENT = `${COMMON}
uniform vec2 uSize, uFade;
uniform float uY0, uReveal, uGreen, uHazeLength, uMist, uMistTop, uShadowed, uAlpen;
uniform vec3 uSun, uMoon, uSunColor, uMoonColor, uSkyLight, uBounce, uZenith, uMiddle, uHorizon, uGlow, uMistColor, uRim, uAlpenColor;
in vec2 vPos;
in float vDist;
in float vHeight;
in float vCrest;
out vec4 color;

const vec3 PAGE = vec3(${PAGE.map((v) => (v / 255).toFixed(5)).join(', ')});

vec3 toLinear(vec3 c) { return pow(c, vec3(2.2)); }

// The painted sky behind, at this height on the screen, so distance melts into it.
vec3 skyColor(float yTop) {
  float t = clamp(yTop / uY0, 0.0, 1.0);
  return t < 0.58 ? mix(uZenith, uMiddle, t / 0.58) : mix(uMiddle, uHorizon, (t - 0.58) / 0.42);
}

float shadow(vec2 p, float h) {
  float run = max(length(uSun.xy), 1e-4);
  vec2 dir = uSun.xy / run;
  float rise = uSun.z / run;
  float lit = 1.0;
  float s = 90.0;
  for (int i = 0; i < 20; i++) {
    float gap = h + 25.0 + s * rise + s * s * CURVE - ground(p + dir * s);
    lit = min(lit, clamp(gap * 10.0 / s + 0.4, 0.0, 1.0));
    if (lit <= 0.01) break;
    s *= 1.27;
  }
  return lit;
}

// Fluting down the fall line, blended from four directions so it turns smoothly with the slope.
vec3 flutes(vec2 p, vec2 fall, float footprint) {
  float fade = clamp(70.0 / (footprint * 3.0) - 0.4, 0.0, 1.0);
  if (fade <= 0.0) return vec3(0.5, 0.0, 0.0);
  float total = 0.0;
  vec3 sum = vec3(0.0);
  for (int k = 0; k < 4; k++) {
    float a = float(k) * 0.7853981634;
    vec2 dir = vec2(cos(a), sin(a));
    float w = pow(abs(dot(fall, dir)), 14.0);
    if (w < 0.003) continue;
    vec2 across = vec2(-dir.y, dir.x);
    vec3 n = noised(vec2(dot(p, across) / 62.0, dot(p, dir) / 520.0) + float(k) * 31.7);
    sum += w * vec3(n.x, across * n.y / 62.0 + dir * n.z / 520.0);
    total += w;
  }
  return mix(vec3(0.5, 0.0, 0.0), sum / max(total, 1e-4), fade);
}

void main() {
  float footprint = clamp(length(fwidth(vPos)), 6.0, 600.0);
  float e = max(uFineMpp * 0.75, footprint);
  float west = ground(vPos - vec2(e, 0.0)), east = ground(vPos + vec2(e, 0.0));
  float south = ground(vPos - vec2(0.0, e)), north = ground(vPos + vec2(0.0, e));
  vec2 g = vec2(east - west, north - south) / (2.0 * e);
  float base = 0.25 * (west + east + south + north);
  float rough = rugged(base);
  vec3 detail = relief(vPos, max(footprint, 9.0), rough);
  g += detail.yz;
  float steep = length(g);
  vec2 fall = steep > 1e-4 ? -g / steep : vec2(0.0, -1.0);
  vec3 flute = flutes(vPos, fall, footprint);
  g += flute.yz * 34.0 * smoothstep(0.3, 1.0, steep) * rough;
  vec3 n = normalize(vec3(-g, 1.0));
  float h = vHeight;

  // what covers the ground: snow above the winter line, rock on the cliffs, forest below the trees
  float patchy = noised(vPos / 240.0).x - 0.5 + (noised(vPos / 41.0).x - 0.5) * 0.5 * clamp(60.0 / footprint, 0.0, 1.0);
  float snow = smoothstep(uSnowline - 320.0, uSnowline + 420.0, h + patchy * 650.0 + (flute.x - 0.5) * 380.0);
  // bare rock breaks through on the steep faces, in ribs down the fall line and ledged bands
  float fine = clamp(40.0 / footprint, 0.0, 1.0);
  float speckle = (noised(vPos / 13.0 + 5.3).x - 0.5) * clamp(14.0 / footprint, 0.0, 1.0);
  float crags = noised(vPos / vec2(170.0, 130.0) + 7.3).x - 0.5 + (noised(vPos / 38.0 + 1.9).x - 0.5) * 0.8 * fine + speckle * 0.6;
  float bands = noised(vec2(h / 70.0, (vPos.x - vPos.y) / 1400.0) + 4.2).x - 0.5;
  float rocky = steep + crags * 0.45 + bands * 0.3 + (0.5 - flute.x) * 0.8;
  float edge = 0.11 + 0.1 * (1.0 - fine);
  float warp = noised(vPos / 75.0 + 8.8).x;
  float ledge = smoothstep(0.58, 0.8, noised(vec2((h + warp * 46.0) / 17.0, (vPos.x + 0.6 * vPos.y) / 170.0 + warp * 2.0)).x) * fine;
  float bare = smoothstep(1.02 - edge, 1.02 + edge, rocky) * (1.0 - 0.5 * ledge);
  snow *= 1.0 - 0.86 * bare;
  float forest = (1.0 - smoothstep(uTreeline - 300.0, uTreeline + 150.0, h + patchy * 900.0)) * (1.0 - smoothstep(0.95, 1.5, steep));
  float strata = noised(vec2((h + warp * 60.0) / 38.0, (vPos.x + vPos.y) / 900.0)).x;
  vec3 albedo = mix(vec3(0.13, 0.112, 0.108), vec3(0.3, 0.25, 0.21), strata) * (0.7 + 0.6 * (0.5 + speckle)) * (0.8 + 0.4 * warp);
  albedo = mix(albedo, mix(vec3(0.19, 0.135, 0.07), vec3(0.07, 0.12, 0.045), uGreen), (1.0 - smoothstep(0.6, 1.0, steep)) * 0.8);
  albedo = mix(albedo, vec3(0.84, 0.87, 0.93), snow);
  // trees stand in clumps, with the snow showing between them
  float grain = clamp(30.0 / footprint, 0.0, 1.0);
  float trees = mix(0.5, noised(vPos / 19.0).x, grain);
  float clumps = smoothstep(0.3, 0.62, noised(vPos / 140.0 + 3.1).x + (trees - 0.5) * 0.5);
  albedo = mix(albedo, mix(vec3(0.036, 0.036, 0.028), vec3(0.014, 0.042, 0.022), uGreen) * (0.5 + 1.1 * trees), forest * (0.35 + 0.55 * clumps));

  // light
  float reveal = clamp((uReveal * 1.45 - gl_FragCoord.x / uSize.x) / 0.45, 0.0, 1.0);
  float sunlit = uShadowed > 0.0 ? shadow(vPos, max(h, base)) : 0.0;
  // hollows of the rock sit in shade, and a soft fill from the near side gives shadowed faces their form
  float hollow = clamp(1.0 + detail.x / 200.0, 0.84, 1.07);
  float fill = max(dot(n, vec3(0.53, 0.6, 0.6)), 0.0);
  vec3 light = mix(uBounce, uSkyLight, 0.5 + 0.5 * n.z) * (0.62 + 0.62 * fill) * hollow * mix(0.55, 1.0, reveal);
  // snow scatters light within itself, so it stays soft where it turns from the Sun
  float facing = max(mix(dot(n, uSun), (dot(n, uSun) + 0.4) / 1.4, snow * 0.7), 0.0);
  light += uSunColor * facing * sunlit * reveal + uMoonColor * max(dot(n, uMoon), 0.0) * reveal;
  vec3 col = albedo * light;

  // alpenglow: around sunrise and sunset the high snow turns rose and gold
  float towards = max(dot(normalize(n.xy + 1e-5), normalize(uSun.xy + 1e-5)), 0.0);
  col += uAlpenColor * uAlpen * snow * smoothstep(3000.0, 4300.0, h) * (0.25 + 0.75 * towards) * (0.55 + 0.45 * sunlit) * reveal;

  // a thread of light along every crest that stands against farther ground or the sky
  float behind = smoothstep(-0.2, 0.9, dot(normalize(vPos), normalize(uSun.xy + 1e-5)));
  float crest = smoothstep(0.08, 0.7, vCrest) * smoothstep(1500.0, 5000.0, vDist);
  col += uRim * crest * (0.45 + 0.55 * behind) * (0.45 + 0.55 * snow) * reveal;

  // distance: the near ground stays dark, the far melts into the sky, mist lies in the low valleys
  col *= mix(0.58, 1.0, smoothstep(250.0, 6000.0, vDist));
  float yTop = uSize.y - gl_FragCoord.y;
  float toSun = max(dot(normalize(vPos), normalize(uSun.xy + 1e-5)), 0.0);
  vec3 haze = toLinear(mix(skyColor(yTop), uGlow, pow(toSun, 6.0) * 0.6));
  col = mix(col, haze, (1.0 - exp(-max(vDist - 1500.0, 0.0) / uHazeLength)) * 0.93);
  float mist = smoothstep(uMistTop + 600.0, uMistTop - 500.0, h + patchy * 500.0) * smoothstep(2500.0, 17000.0, vDist) * uMist;
  col = mix(col, uMistColor, mist);

  col = col / (1.0 + max(col - 0.75, 0.0));
  vec3 srgb = pow(max(col, 0.0), vec3(1.0 / 2.2));
  srgb += (hash(ivec2(gl_FragCoord.xy)) - 0.5) / 255.0;
  // the valley floor melts into the page below
  color = vec4(mix(srgb, PAGE, smoothstep(uFade.x, uFade.y, yTop)), 1.0);
}
`;

const toLinear = (c) => c.map((v) => (v / 255) ** 2.2);
const direction = (az, alt) => [Math.sin(az * RAD) * Math.cos(alt * RAD), Math.cos(az * RAD) * Math.cos(alt * RAD), Math.sin(alt * RAD)];

/** The light of one moment, from the Sun and Moon and the season, as shader values. */
/** @param {{ sun: any, moon: any, moonLit: number, month: number, climate?: any }} input */
function lightFor({ sun, moon, moonLit, month, climate = {} }) {
  const alt = sun.alt;
  const day = smooth(-8, 14, alt);
  const night = 1 - smooth(-12, -4, alt);
  const [zenith, middle, horizon] = skyAt(alt);
  // below the horizon the high snow still catches a rose light (alpenglow)
  const sunPower = smooth(-6, 1.5, alt) * (0.95 + 0.55 * smooth(2, 26, alt));
  const sunColor = mix(mix([1, 0.3, 0.3], [1, 0.55, 0.3], smooth(-2, 4, alt)), [1, 0.93, 0.83], smooth(4, 24, alt));
  const moonUp = smooth(-1, 12, moon.alt);
  const moonPower = night * moonUp * (0.2 + 0.8 * moonLit) * 0.85;
  const moonColor = [0.54, 0.68, 1];
  // light from the whole sky, paler than the sky itself since the snow around throws it back
  const sky = mix(toLinear(middle), toLinear(zenith), 0.3);
  const grey = sky[0] * 0.3 + sky[1] * 0.55 + sky[2] * 0.15;
  const skyLight = sky.map((v, i) => (v * 0.6 + grey * 0.4) * (1.25 + 0.85 * day) + [0.016, 0.024, 0.055][i] * (1 + moonUp * moonLit));
  const winter = climate.winterMonths?.includes(month);
  const monsoon = climate.monsoonMonths?.includes(month);
  const mistTop = climate.mistTop?.[winter ? 'winter' : monsoon ? 'monsoon' : 'other'] ?? 0;
  const glow = mix(horizon, [255, 184, 128], smooth(-10, -2, alt) * (1 - smooth(5, 20, alt)));
  const rim = sunColor.map((v, i) => v * sunPower * 0.26 * (1 - smooth(8, 30, alt) * 0.55) + moonColor[i] * moonPower * 0.16 + skyLight[i] * 0.12);
  return {
    uSun: direction(sun.az, Math.max(alt, 1.6)),
    uShadowed: sunPower > 0.001 ? 1 : 0,
    uMoon: direction(moon.az, Math.max(moon.alt, 8)),
    uSunColor: sunColor.map((v) => v * sunPower * 1.25),
    uAlpen: smooth(-5, -0.5, alt) * (1 - smooth(5, 13, alt)),
    uAlpenColor: mix([0.78, 0.16, 0.18], [0.85, 0.38, 0.1], smooth(-2, 6, alt)),
    uMoonColor: moonColor.map((v) => v * moonPower),
    uSkyLight: skyLight,
    uBounce: toLinear(horizon).map((v, i) => v * 0.22 + skyLight[i] * 0.3),
    uZenith: zenith.map((v) => v / 255),
    uMiddle: middle.map((v) => v / 255),
    uHorizon: horizon.map((v) => v / 255),
    uGlow: glow.map((v) => v / 255),
    uRim: rim,
    uHazeLength: 42e3 + 58e3 * day,
    uMist: mistTop ? (monsoon ? 0.7 : 0.55) * (1 - 0.45 * smooth(2, 25, alt)) : 0,
    uMistTop: mistTop,
    uMistColor: toLinear(mix(horizon, middle, 0.35)).map((v, i) => v * 0.9 + skyLight[i] * 0.25),
    uSnowline: climate.snowline?.[month - 1] ?? 5200,
    uTreeline: climate.treeline?.[month - 1] ?? 3700,
    uGreen: climate.green?.[month - 1] ?? 0.6,
  };
}

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(shader));
  return shader;
}

function link(gl) {
  const program = gl.createProgram();
  gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERTEX));
  gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAGMENT));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(program));
  const uniforms = {};
  for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
    const { name, type } = gl.getActiveUniform(program, i);
    uniforms[name] = { at: gl.getUniformLocation(program, name), type };
  }
  return { program, uniforms };
}

function texture(gl, unit, { data, width, height }) {
  const handle = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, handle);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, width, height, 0, gl.RED, gl.FLOAT, data);
  return handle;
}

/** A WebGL2 ground painter on `canvas`, or null where WebGL2 is unavailable. */
export function createGround(canvas, onRestore) {
  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: true, powerPreference: 'low-power' });
  if (!gl) return null;
  let shader = null;
  let textures = [];
  let loaded = null;

  canvas.addEventListener('webglcontextlost', (event) => event.preventDefault());
  canvas.addEventListener('webglcontextrestored', () => {
    shader = null;
    textures = [];
    loaded = null;
    onRestore?.();
  });

  function load(view) {
    if (loaded === view) return;
    for (const handle of textures) gl.deleteTexture(handle);
    textures = [texture(gl, 0, view.maps.fine), texture(gl, 1, view.maps.wide)];
    loaded = view;
  }

  function set(name, value) {
    const uniform = shader.uniforms[name];
    if (!uniform) return;
    const { at, type } = uniform;
    if (type === gl.FLOAT) gl.uniform1f(at, value);
    else if (type === gl.FLOAT_VEC2) gl.uniform2fv(at, value);
    else if (type === gl.FLOAT_VEC3) gl.uniform3fv(at, value);
    else gl.uniform1i(at, value);
  }

  return {
    /** Draws `view` into the canvas for a frame { from, to, y0, k } (canvas pixels) and one moment. */
    draw(view, frame, state, reveal = 1) {
      if (gl.isContextLost()) return false;
      shader ||= link(gl);
      load(view);
      const { width, height } = canvas;
      const cols = Math.min(1440, Math.max(480, Math.round(width / 2)));
      gl.viewport(0, 0, width, height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.useProgram(shader.program);
      const span = (frame.to - frame.from) * RAD;
      const values = {
        ...lightFor({ ...state, climate: view.climate }),
        uFine: 0,
        uCoarse: 1,
        uFinePos: view.maps.fine.viewer,
        uCoarsePos: view.maps.wide.viewer,
        uFineMpp: view.maps.fine.mpp,
        uCoarseMpp: view.maps.wide.mpp,
        uEye: view.eye,
        uPixelAngle: span / width,
        uFrom: frame.from * RAD,
        uTo: frame.to * RAD,
        uY0: frame.y0,
        uK: frame.k,
        uSize: [width, height],
        uCols: cols,
        uReveal: reveal,
        uFade: [frame.y0 + height * 0.015, frame.y0 + height * 0.15],
      };
      for (const [name, value] of Object.entries(values)) set(name, value);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 2 * (cols + 1), RINGS - 1);
      return true;
    },
  };
}
