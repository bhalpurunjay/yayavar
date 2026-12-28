// Time bands, the day-long colour grade and the moon.

export function bandOf(date) {
  const minutes = date.getHours() * 60 + date.getMinutes();
  if (minutes >= 210 && minutes < 330) return 'brahma';
  if (minutes >= 330 && minutes < 480) return 'dawn';
  if (minutes >= 480 && minutes < 990) return 'day';
  if (minutes >= 990 && minutes < 1140) return 'dusk';
  return 'night';
}

// Keyframes by local hour. Colours are linear-ish display RGB.
const NIGHT = {
  top: [0.018, 0.028, 0.082], mid: [0.043, 0.068, 0.165], low: [0.105, 0.145, 0.285], tint: [0.56, 0.68, 1.04],
  alpenCol: [0.9, 0.95, 1.1], mistCol: [0.15, 0.2, 0.35], deep: [0.01, 0.026, 0.055], light: [0.72, 0.8, 1.0],
  exposure: 0.54, sat: 0.55, contrast: 1.08, night: 1, alpen: 0, stars: 1, mist: 0.55, sun: 0, moon: 1, rays: 0, lightX: 0.72, lightY: 0.22,
};
const DAY = {
  top: [0.16, 0.38, 0.72], mid: [0.4, 0.62, 0.89], low: [0.76, 0.86, 0.95], tint: [1.0, 1.0, 1.01],
  alpenCol: [1.1, 1.0, 0.92], mistCol: [0.84, 0.89, 0.95], deep: [0.03, 0.15, 0.18], light: [1.0, 0.95, 0.84],
  exposure: 1.02, sat: 1.06, contrast: 1.04, night: 0, alpen: 0, stars: 0, mist: 0.4, sun: 0.22, moon: 0, rays: 0, lightX: 0.74, lightY: 0.08,
};
/** @type {[number, any][]} */
const KEYS = [
  [0, NIGHT],
  [3.5, {
    ...NIGHT, top: [0.028, 0.038, 0.115], mid: [0.078, 0.082, 0.225], low: [0.23, 0.17, 0.37], tint: [0.62, 0.66, 1.04],
    mistCol: [0.19, 0.19, 0.37], deep: [0.014, 0.028, 0.066], exposure: 0.56, sat: 0.6, night: 0.95, stars: 0.95, mist: 0.65,
    lightX: 0.3, lightY: 0.3,
  }],
  [4.85, {
    ...NIGHT, top: [0.05, 0.075, 0.19], mid: [0.18, 0.16, 0.36], low: [0.55, 0.3, 0.43], tint: [0.72, 0.68, 1.0],
    alpenCol: [0.95, 0.55, 0.62], mistCol: [0.33, 0.27, 0.45], deep: [0.02, 0.04, 0.08], light: [0.95, 0.66, 0.68],
    exposure: 0.63, sat: 0.72, night: 0.72, alpen: 0.14, stars: 0.62, mist: 0.72, sun: 0.12, moon: 0.75, lightX: 0.2, lightY: 0.55,
  }],
  [5.75, {
    ...DAY, top: [0.15, 0.21, 0.44], mid: [0.46, 0.36, 0.55], low: [0.99, 0.56, 0.44], tint: [0.93, 0.83, 0.94],
    alpenCol: [1.15, 0.57, 0.47], mistCol: [0.7, 0.49, 0.56], deep: [0.05, 0.07, 0.11], light: [1.0, 0.66, 0.46],
    exposure: 0.8, sat: 0.97, night: 0.18, alpen: 0.85, stars: 0.16, mist: 0.74, sun: 0.75, moon: 0.3, rays: 0.55, lightX: 0.18, lightY: 0.52,
  }],
  [6.6, {
    ...DAY, top: [0.24, 0.37, 0.65], mid: [0.62, 0.57, 0.69], low: [1.0, 0.73, 0.5], tint: [1.04, 0.95, 0.9],
    alpenCol: [1.26, 0.72, 0.45], mistCol: [0.92, 0.74, 0.66], deep: [0.05, 0.1, 0.13], light: [1.0, 0.74, 0.48],
    exposure: 0.93, sat: 1.06, alpen: 1.0, mist: 0.68, sun: 0.95, rays: 0.75, lightX: 0.2, lightY: 0.42,
  }],
  [7.7, {
    ...DAY, top: [0.27, 0.46, 0.79], mid: [0.55, 0.7, 0.9], low: [0.96, 0.86, 0.71], tint: [1.04, 1.0, 0.94],
    alpenCol: [1.2, 0.9, 0.66], mistCol: [0.86, 0.85, 0.86], deep: [0.04, 0.13, 0.17], light: [1.0, 0.88, 0.66],
    exposure: 1.0, sat: 1.07, alpen: 0.38, mist: 0.55, sun: 0.55, rays: 0.35, lightX: 0.24, lightY: 0.24,
  }],
  [9, DAY],
  [15.5, DAY],
  [16.6, {
    ...DAY, top: [0.21, 0.37, 0.65], mid: [0.55, 0.61, 0.77], low: [0.99, 0.8, 0.55], tint: [1.05, 0.98, 0.9],
    alpenCol: [1.26, 0.85, 0.5], mistCol: [0.9, 0.8, 0.7], deep: [0.05, 0.12, 0.14], light: [1.0, 0.82, 0.52],
    exposure: 0.98, sat: 1.08, alpen: 0.45, mist: 0.46, sun: 0.65, rays: 0.3, lightX: 0.8, lightY: 0.3,
  }],
  [17.7, {
    ...DAY, top: [0.21, 0.25, 0.5], mid: [0.72, 0.46, 0.55], low: [1.0, 0.6, 0.3], tint: [1.08, 0.9, 0.8],
    alpenCol: [1.32, 0.7, 0.36], mistCol: [0.9, 0.58, 0.45], deep: [0.07, 0.075, 0.11], light: [1.0, 0.62, 0.3],
    exposure: 0.9, sat: 1.1, alpen: 1.0, mist: 0.56, sun: 0.95, rays: 0.7, lightX: 0.82, lightY: 0.48,
  }],
  [18.45, {
    ...NIGHT, top: [0.11, 0.12, 0.32], mid: [0.36, 0.22, 0.45], low: [0.92, 0.42, 0.37], tint: [0.9, 0.74, 0.92],
    alpenCol: [1.12, 0.5, 0.52], mistCol: [0.47, 0.3, 0.45], deep: [0.04, 0.04, 0.1], light: [1.0, 0.5, 0.42],
    exposure: 0.75, sat: 0.95, night: 0.25, alpen: 0.75, stars: 0.14, mist: 0.66, sun: 0.45, moon: 0.45, rays: 0.3,
    lightX: 0.84, lightY: 0.62,
  }],
  [19.25, {
    ...NIGHT, top: [0.038, 0.05, 0.145], mid: [0.092, 0.108, 0.265], low: [0.25, 0.19, 0.39], tint: [0.62, 0.68, 1.02],
    mistCol: [0.19, 0.21, 0.39], deep: [0.015, 0.028, 0.064], exposure: 0.58, sat: 0.6, night: 0.9, stars: 0.78, mist: 0.6,
  }],
  [20.6, NIGHT],
  [24, NIGHT],
];

const COLOURS = ['top', 'mid', 'low', 'tint', 'alpenCol', 'mistCol', 'deep', 'light'];
const NUMBERS = ['exposure', 'sat', 'contrast', 'night', 'alpen', 'stars', 'mist', 'sun', 'moon', 'rays', 'lightX', 'lightY'];

export function createGrade() {
  const grade = {};
  for (const key of COLOURS) grade[key] = new Float32Array(3);
  for (const key of NUMBERS) grade[key] = 0;
  return grade;
}

/** Writes the interpolated grade for `date` into `out`. */
export function gradeAt(date, out) {
  const hour = date.getHours() + date.getMinutes() / 60 + date.getSeconds() / 3600;
  let i = 0;
  while (i < KEYS.length - 2 && hour >= KEYS[i + 1][0]) i++;
  const [h0, a] = KEYS[i];
  const [h1, b] = KEYS[i + 1];
  let t = h1 > h0 ? Math.min(Math.max((hour - h0) / (h1 - h0), 0), 1) : 0;
  t = t * t * (3 - 2 * t);
  for (const key of COLOURS) for (let c = 0; c < 3; c++) out[key][c] = a[key][c] + (b[key][c] - a[key][c]) * t;
  for (const key of NUMBERS) out[key] = a[key] + (b[key] - a[key]) * t;
  return out;
}

const RAD = Math.PI / 180;
const wrap = (deg) => ((deg % 360) + 360) % 360;

/**
 * Low-precision lunar and solar longitudes (after Meeus): good to well under a degree,
 * so the tithi and phase match what the sky shows today.
 */
export function moonAt(date) {
  const d = date.getTime() / 86400000 + 2440587.5 - 2451545.0;
  const g = wrap(357.529 + 0.98560028 * d) * RAD;
  const sun = wrap(280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g));
  const L = wrap(218.316 + 13.176396 * d);
  const M = wrap(134.963 + 13.064993 * d) * RAD;
  const F = wrap(93.272 + 13.22935 * d) * RAD;
  const D = wrap(297.85 + 12.190749 * d) * RAD;
  const moon = L + 6.289 * Math.sin(M) + 1.274 * Math.sin(2 * D - M) + 0.658 * Math.sin(2 * D)
    + 0.214 * Math.sin(2 * M) - 0.186 * Math.sin(g) - 0.114 * Math.sin(2 * F);
  const elongation = wrap(moon - sun);
  const tithi = Math.min(30, Math.floor(elongation / 12) + 1);
  return {
    elongation: elongation * RAD,
    illumination: (1 - Math.cos(elongation * RAD)) / 2,
    waxing: elongation < 180,
    tithi,
    paksha: tithi <= 15 ? 'shukla' : 'krishna',
    phase: Math.floor(wrap(elongation + 22.5) / 45) % 8,
  };
}
