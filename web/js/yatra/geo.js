// Projection, sun, season and time-band helpers for the Yatra relief.
export const EXAG = 2.0; // vertical exaggeration
export const DEG = Math.PI / 180;
const EARTH_KM = 40075.016686;

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export const mercX = (lon, z) => ((lon + 180) / 360) * 2 ** z;
export const mercY = (lat, z) => {
  const r = lat * DEG;
  return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z;
};

/** World space is in kilometres (true distance near the reference latitude), x east, z south, centred on the overview. */
export function createProjection(overview, refLat) {
  const { z, x0, x1, y0, y1 } = overview;
  const centre = Math.atan(Math.sinh(Math.PI * (1 - (y0 + y1 + 1) / 2 ** z))) / DEG;
  const tile = (EARTH_KM * Math.cos((refLat ?? centre) * DEG)) / 2 ** z;
  const width = (x1 - x0 + 1) * tile;
  const depth = (y1 - y0 + 1) * tile;
  const fine = 2 ** (10 - z);
  return {
    tile,
    width,
    depth,
    minX: -width / 2,
    minZ: -depth / 2,
    texel8: tile / 256,
    texel10: tile / 256 / fine,
    // z10 pixel coordinates relative to the overview origin
    px10X: (x) => ((x + width / 2) / tile) * fine * 256,
    px10Z: (z_) => ((z_ + depth / 2) / tile) * fine * 256,
    worldFromPx10: (px, py) => [(px / (fine * 256)) * tile - width / 2, (py / (fine * 256)) * tile - depth / 2],
    world(lat, lon) {
      return [(mercX(lon, z) - x0) * tile - width / 2, (mercY(lat, z) - y0) * tile - depth / 2];
    },
    latLon(x, z_) {
      const lon = ((x + width / 2) / tile + x0) / 2 ** z * 360 - 180;
      const my = (z_ + depth / 2) / tile + y0;
      const lat = Math.atan(Math.sinh(Math.PI * (1 - (2 * my) / 2 ** z))) / DEG;
      return [lat, lon];
    },
  };
}

/** Solar elevation and azimuth (from north, clockwise) in radians. */
export function sunPosition(date, lat, lon) {
  const d = date.getTime() / 86400000 - 10957.5;
  const g = ((357.529 + 0.98560028 * d) % 360) * DEG;
  const q = (280.459 + 0.98564736 * d) % 360;
  const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * DEG;
  const e = (23.439 - 0.00000036 * d) * DEG;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
  const dec = Math.asin(Math.sin(e) * Math.sin(L));
  const gmst = ((18.697374558 + 24.06570982441908 * d) % 24) * 15;
  const h = (gmst + lon) * DEG - ra;
  const phi = lat * DEG;
  const elevation = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(h));
  const azimuth = Math.atan2(Math.sin(h), Math.cos(h) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi)) + Math.PI;
  return { elevation, azimuth };
}

export const sunVector = (elevation, azimuth) => [
  Math.sin(azimuth) * Math.cos(elevation),
  Math.sin(elevation),
  -Math.cos(azimuth) * Math.cos(elevation),
];

/** Local sunrise and sunset (astronomical horizon, -0.833 deg) for the calendar day of `date`. */
export function sunTimes(date, lat, lon) {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  let rise = null, set = null;
  let prev = sunPosition(start, lat, lon).elevation;
  for (let m = 6; m <= 1440; m += 6) {
    const t = new Date(start.getTime() + m * 60000);
    const el = sunPosition(t, lat, lon).elevation;
    const edge = -0.833 * DEG;
    if (prev < edge && el >= edge) rise = new Date(t.getTime() - ((el - edge) / (el - prev)) * 360000);
    if (prev >= edge && el < edge) set = new Date(t.getTime() - ((edge - el) / (prev - el)) * 360000);
    prev = el;
  }
  return { rise, set };
}

export function timeBand(date) {
  const m = date.getHours() * 60 + date.getMinutes();
  if (m >= 210 && m < 330) return 'brahma';
  if (m >= 330 && m < 480) return 'dawn';
  if (m >= 480 && m < 990) return 'day';
  if (m >= 990 && m < 1140) return 'dusk';
  return 'night';
}

function byMonth(table, date) {
  const m = date.getMonth() + (date.getDate() - 15) / 30;
  const i = Math.floor(m);
  return lerp(table[(i + 12) % 12], table[(i + 13) % 12], m - i);
}

/** Seasonal snowline (m) and vegetation lushness (0..1) from a theme's monthly tables; no snow without one. */
export const season = (date, climate) => ({
  snowline: climate?.snowline ? byMonth(climate.snowline, date) : 1e5,
  green: climate?.green ? byMonth(climate.green, date) : 0.5,
});
