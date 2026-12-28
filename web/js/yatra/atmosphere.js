// Sun-driven light, sky and weather mood. Colours are linear unless noted.
import { clamp, lerp, smoothstep, sunPosition, sunVector, season, DEG } from './geo.js';

const KEYS = [
  { e: -16, zenith: [0.0035, 0.0055, 0.019], horizon: [0.020, 0.034, 0.082], abyss: [0.0065, 0.011, 0.030], glow: [0, 0, 0],
    light: [0.24, 0.31, 0.50], skyAmb: [0.065, 0.088, 0.175], groundAmb: [0.026, 0.027, 0.042], mist: [0.055, 0.075, 0.14], stars: 1, exposure: 1.45 },
  { e: -9, zenith: [0.011, 0.019, 0.066], horizon: [0.085, 0.065, 0.165], abyss: [0.017, 0.023, 0.062], glow: [0.10, 0.035, 0.06],
    light: [0.25, 0.27, 0.50], skyAmb: [0.115, 0.15, 0.31], groundAmb: [0.045, 0.04, 0.062], mist: [0.12, 0.13, 0.25], stars: 0.7, exposure: 1.6 },
  { e: -4, zenith: [0.028, 0.048, 0.155], horizon: [0.40, 0.18, 0.24], abyss: [0.060, 0.055, 0.125], glow: [0.62, 0.22, 0.14],
    light: [0.62, 0.28, 0.27], skyAmb: [0.15, 0.17, 0.33], groundAmb: [0.055, 0.045, 0.06], mist: [0.27, 0.19, 0.29], stars: 0.3, exposure: 1.3 },
  { e: 1, zenith: [0.075, 0.145, 0.36], horizon: [0.92, 0.46, 0.29], abyss: [0.20, 0.16, 0.24], glow: [1.15, 0.50, 0.20],
    light: [1.75, 0.80, 0.43], skyAmb: [0.21, 0.24, 0.43], groundAmb: [0.09, 0.07, 0.07], mist: [0.76, 0.53, 0.47], stars: 0, exposure: 1.1 },
  { e: 8, zenith: [0.12, 0.25, 0.55], horizon: [0.80, 0.62, 0.46], abyss: [0.30, 0.31, 0.40], glow: [0.75, 0.45, 0.2],
    light: [2.2, 1.45, 0.9], skyAmb: [0.24, 0.31, 0.50], groundAmb: [0.12, 0.10, 0.08], mist: [0.86, 0.73, 0.66], stars: 0, exposure: 1.0 },
  { e: 22, zenith: [0.11, 0.31, 0.70], horizon: [0.50, 0.64, 0.83], abyss: [0.22, 0.32, 0.50], glow: [0.30, 0.26, 0.18],
    light: [2.05, 1.76, 1.44], skyAmb: [0.25, 0.35, 0.57], groundAmb: [0.13, 0.11, 0.09], mist: [0.74, 0.77, 0.85], stars: 0, exposure: 0.95 },
  { e: 55, zenith: [0.09, 0.27, 0.68], horizon: [0.45, 0.61, 0.86], abyss: [0.19, 0.30, 0.50], glow: [0.2, 0.2, 0.18],
    light: [1.95, 1.82, 1.64], skyAmb: [0.26, 0.38, 0.62], groundAmb: [0.13, 0.115, 0.09], mist: [0.70, 0.76, 0.86], stars: 0, exposure: 0.95 },
];

const mix3 = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
const normalize = (v) => {
  const l = Math.hypot(...v) || 1;
  return v.map((x) => x / l);
};

function palette(e) {
  let i = 0;
  while (i < KEYS.length - 2 && e > KEYS[i + 1].e) i++;
  const a = KEYS[i], b = KEYS[i + 1];
  const t = smoothstep(0, 1, clamp((e - a.e) / (b.e - a.e), 0, 1));
  const out = {};
  for (const key of Object.keys(a)) {
    if (key === 'e') continue;
    out[key] = Array.isArray(a[key]) ? mix3(a[key], b[key], t) : lerp(a[key], b[key], t);
  }
  return out;
}

const toSrgb = (c, exposure) => c.map((v) => {
  const x = v * exposure;
  return Math.pow(clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0, 1), 1 / 2.2);
});

/**
 * @param {Date} date
 * @param {{ mistAmount?: number, ref?: number[], climate?: any }} [options]
 */
export function atmosphere(date, { mistAmount = 0.3, ref = [0, 0], climate } = {}) {
  const sun = sunPosition(date, ref[0], ref[1]);
  const e = sun.elevation / DEG;
  const p = palette(e);
  const evening = sun.azimuth > Math.PI;
  if (evening && e < 12) {
    const w = smoothstep(12, 0, e);
    p.horizon = mix3(p.horizon, p.horizon.map((v, i) => v * [1.06, 0.86, 1.04][i]), w);
    p.light = mix3(p.light, p.light.map((v, i) => v * [1.04, 0.9, 0.95][i]), w);
  }
  const sunPos = sunVector(sun.elevation, sun.azimuth);
  // By day, lean the light toward east (morning) or west (afternoon) and keep it lowish so ridges stay sculpted.
  const bend = smoothstep(6, 24, e) * 0.65;
  const side = (evening ? 262 : 98) * DEG;
  const az = sun.azimuth + Math.atan2(Math.sin(side - sun.azimuth), Math.cos(side - sun.azimuth)) * bend;
  const sunLight = sunVector(clamp(sun.elevation, 5.5 * DEG, 33 * DEG), az);
  const moon = sunVector(40 * DEG, 138 * DEG);
  const night = 1 - smoothstep(-9, -3, e);
  const light = normalize(mix3(sunLight, moon, night));
  const fill = normalize([-light[0], 0.55, -light[2]]);

  const alpen = smoothstep(-10, -3, e) * (1 - smoothstep(2, 10, e));
  const alpenDir = normalize([sunPos[0], 0.35, sunPos[2]]);

  const hour = date.getHours() + date.getMinutes() / 60;
  const month = date.getMonth() + 1;
  const winter = !!climate?.winterMonths?.includes(month);
  const monsoon = !!climate?.monsoonMonths?.includes(month);
  const morning = smoothstep(3.5, 5.5, hour) * (1 - smoothstep(8.8, 11.5, hour));
  const evenMist = smoothstep(17.5, 19.5, hour) * 0.45 + (hour < 3.5 ? 0.45 : hour >= 19.5 ? 0.1 : 0);
  const mist = mistAmount * Math.max(morning * (winter ? 1.3 : monsoon ? 1.2 : 0.95), evenMist, monsoon ? 0.5 : 0.12);
  const mistTop = climate?.mistTop?.[monsoon ? 'monsoon' : winter ? 'winter' : 'other'] ?? 2000;
  const { snowline, green } = season(date, climate);

  return {
    elevation: e,
    azimuth: sun.azimuth,
    morning: !evening,
    sunPos,
    light,
    lightColor: p.light,
    skyAmb: p.skyAmb,
    groundAmb: p.groundAmb,
    zenith: p.zenith,
    horizon: p.horizon,
    abyss: p.abyss,
    glow: p.glow,
    disk: e > -1 ? mix3([1.6, 0.6, 0.25], [1.5, 1.35, 1.15], smoothstep(0, 25, e)) : [0, 0, 0],
    mistColor: p.mist,
    fill,
    alpen: [0.75 * alpen * 0.55, 0.26 * alpen * 0.55, 0.24 * alpen * 0.55],
    alpenDir,
    stars: p.stars,
    exposure: p.exposure,
    mist: clamp(mist, 0, 0.92),
    mistTop,
    cloud: lerp(monsoon ? 0.42 : 0.3, 0.16, night),
    night,
    snowline,
    green,
    river: mix3(mix3([0.46, 0.70, 0.80], [0.74, 0.62, 0.62], smoothstep(14, 0, e) * (1 - night)), [0.27, 0.38, 0.62], night),
    fogSrgb: toSrgb(p.horizon, p.exposure),
  };
}
