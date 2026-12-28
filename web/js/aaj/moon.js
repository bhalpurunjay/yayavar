// A moon painted on a canvas: maria, craters and ray systems where they really are on the near side,
// lit from the Sun's direction for the current phase (north up, as seen from India).
import { rng } from '../lok/dom.js';

const RAD = Math.PI / 180;

// [lat, lon, half-height, half-width (degrees), darkness]
const MARIA = [
  [33, -17, 16, 20, 0.95], [27, 18, 11, 11, 0.92], [9, 31, 12, 14, 0.96], [17, 59, 8, 9, 0.98], [-8, 52, 14, 10, 0.86],
  [-15, 35, 7, 7, 0.82], [20, -58, 24, 16, 0.78], [-1, -49, 18, 18, 0.74], [-21, -16, 11, 13, 0.76], [-24, -39, 7, 7, 0.88],
  [56, 1, 4.5, 36, 0.62], [13, 4, 4.5, 4.5, 0.8], [1, 1, 4, 5, 0.6], [-10, -23, 7, 7, 0.72], [45, -32, 4, 5, 0.82],
  [7, -31, 9, 10, 0.66], [13, 86, 6, 6, 0.5], [1, 87, 7, 6, 0.5], [27, -18, 10, 10, 0.5],
];

// [lat, lon, radius (degrees), depth, brightness, ray length (degrees), ray strength]
const CRATERS = [
  [-43.3, -11.2, 1.6, 1, 0.32, 75, 0.5], [9.6, -20.1, 1.7, 1, 0.24, 24, 0.32], [8.1, -38, 0.7, 0.8, 0.24, 13, 0.26], [23.7, -47.4, 0.8, 0.8, 0.4, 14, 0.3],
  [51.6, -9.3, 1.7, 0.4, -0.3, 0], [-58.4, -14.4, 3.6, 0.8, 0.04, 0], [-9.1, 61, 2.1, 0.8, 0.14, 12, 0.24], [-25.1, 60.4, 2.8, 0.7, 0.08, 0],
  [-5.4, -68.6, 3.2, 0.25, -0.28, 0], [-11.4, 26.4, 1.7, 0.9, 0.05, 0], [14.5, -11.3, 1, 0.8, 0.08, 0], [-9.2, -1.9, 2.6, 0.35, 0, 0],
  [-13.4, -2.8, 2, 0.5, 0.02, 0], [-18.2, -1.9, 1.7, 0.7, 0.02, 0], [16.1, 46.8, 0.7, 0.7, 0.36, 8, 0.28], [50.3, 17.4, 1.4, 0.8, 0.06, 0],
  [-44, -55, 2.4, 0.7, 0, 0], [-33, -4, 1.8, 0.7, 0, 0], [-50, 6, 2.2, 0.8, 0, 0], [73, -20, 1.6, 0.7, 0.05, 0],
];

/* ---------- 3D value noise ---------- */

function makeNoise(seed) {
  const random = rng(seed);
  const table = new Float32Array(4096);
  for (let i = 0; i < table.length; i++) table[i] = random();
  const at = (x, y, z) => table[(Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & 4095];
  const smooth = (t) => t * t * (3 - 2 * t);
  const noise = (x, y, z) => {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    const u = smooth(x - xi), v = smooth(y - yi), w = smooth(z - zi);
    const lerp = (a, b, t) => a + (b - a) * t;
    return lerp(
      lerp(lerp(at(xi, yi, zi), at(xi + 1, yi, zi), u), lerp(at(xi, yi + 1, zi), at(xi + 1, yi + 1, zi), u), v),
      lerp(lerp(at(xi, yi, zi + 1), at(xi + 1, yi, zi + 1), u), lerp(at(xi, yi + 1, zi + 1), at(xi + 1, yi + 1, zi + 1), u), v),
      w);
  };
  const fbm = (x, y, z, octaves) => {
    let sum = 0, amp = 0.5, f = 1;
    for (let o = 0; o < octaves; o++) {
      sum += amp * noise(x * f, y * f, z * f);
      f *= 2.03;
      amp *= 0.5;
    }
    return sum / (1 - 0.5 ** octaves);
  };
  return { noise, fbm };
}

const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function featureFrame(lat, lon) {
  const la = lat * RAD, lo = lon * RAD;
  return {
    c: [Math.cos(la) * Math.sin(lo), Math.sin(la), Math.cos(la) * Math.cos(lo)],
    e: [Math.cos(lo), 0, -Math.sin(lo)],
    n: [-Math.sin(la) * Math.sin(lo), Math.cos(la), -Math.sin(la) * Math.cos(lo)],
  };
}

/** Albedo and surface normals of the near side for a disc `size` pixels across. */
function surface(size) {
  const { noise, fbm } = makeNoise(1969);
  const R = size / 2;
  const count = size * size;
  const px = new Float32Array(count), py = new Float32Array(count), pz = new Float32Array(count);
  const albedo = new Float32Array(count), mare = new Float32Array(count), height = new Float32Array(count);
  const warp = new Float32Array(count), fine = new Float32Array(count);

  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const x = (i + 0.5 - R) / R, y = -(j + 0.5 - R) / R;
      const r2 = x * x + y * y;
      if (r2 > 1.02) continue;
      const k = j * size + i;
      const z = Math.sqrt(Math.max(0, 1 - Math.min(r2, 1)));
      px[k] = x; py[k] = y; pz[k] = z;
      fine[k] = fbm(x * 17, y * 17, z * 17, 3);
      warp[k] = (fbm(x * 6.5, y * 6.5, z * 6.5, 4) - 0.5) * 1.7 + (fine[k] - 0.5) * 0.5;
      albedo[k] = 0.68 + (fbm(x * 3.1 + 5, y * 3.1, z * 3.1, 4) - 0.5) * 0.3 + (fine[k] - 0.5) * 0.17;
      height[k] = fbm(x * 26, y * 26, z * 26, 3) * 0.006 + fbm(x * 9, y * 9, z * 9, 3) * 0.006;
    }
  }

  // Run `fn(pixel, u, v, dot)` over the pixels within `reach` radians of a point on the sphere.
  const around = ({ c, e, n }, reach, fn) => {
    const cx = R + c[0] * R, cy = R - c[1] * R, span = Math.sin(Math.min(reach, Math.PI / 2)) * R + 2;
    const cosReach = Math.cos(reach);
    for (let j = Math.max(0, Math.floor(cy - span)); j < Math.min(size, Math.ceil(cy + span)); j++) {
      for (let i = Math.max(0, Math.floor(cx - span)); i < Math.min(size, Math.ceil(cx + span)); i++) {
        const k = j * size + i;
        const x = px[k], y = py[k], z = pz[k];
        const dot = x * c[0] + y * c[1] + z * c[2];
        if (dot < cosReach) continue;
        fn(k, x * e[0] + y * e[1] + z * e[2], x * n[0] + y * n[1] + z * n[2], dot);
      }
    }
  };

  MARIA.forEach(([lat, lon, h, w, dark]) => {
    const a = Math.sin(w * RAD), b = Math.sin(h * RAD);
    around(featureFrame(lat, lon), Math.max(w, h) * RAD * 1.7, (k, u, v) => {
      const d = Math.hypot(u / a, v / b) + warp[k];
      const value = dark * smoothstep(1.2, 0.74, d) * (0.82 + fine[k] * 0.36);
      if (value > mare[k]) mare[k] = Math.min(1, value);
    });
  });

  const random = rng(311);
  const small = Array.from({ length: 1100 }, () => {
    const lat = Math.asin(random() * 2 - 1) / RAD;
    const lon = (random() * 2 - 1) * 90;
    return [lat, lon, 0.22 + random() ** 3.4 * 1.9, 0.35 + random() * 0.6, random() < 0.06 ? 0.22 : 0.02, 0];
  });

  [...CRATERS, ...small].forEach(([lat, lon, radius, depth, bright, rays, strength], index) => {
    const frame = featureFrame(lat, lon);
    const rad = radius * RAD;
    const centre = Math.min(size - 1, Math.max(0, Math.round(R - frame.c[1] * R))) * size + Math.min(size - 1, Math.max(0, Math.round(R + frame.c[0] * R)));
    const inMare = index >= CRATERS.length ? mare[centre] : 0;
    if (inMare > 0.5 && random() < 0.75) return; // maria are young and smooth
    around(frame, rad * 1.9, (k, u, v, dot) => {
      const d = Math.sqrt(Math.max(0, 2 - 2 * dot)) / rad;
      const bowl = d < 1 ? -(1 - d * d) : 0;
      const rim = Math.exp(-(((d - 1.02) / 0.24) ** 2)) * 0.55;
      height[k] += (bowl + rim) * depth * rad * 0.3 * (1 - inMare * 0.5);
      if (bright) albedo[k] += bright * smoothstep(1.5, 0.55, d);
    });
    if (rays) {
      const reach = rays * RAD;
      around(frame, reach, (k, u, v, dot) => {
        const ang = Math.acos(Math.min(1, dot));
        if (ang < rad * 1.2) return;
        const bearing = Math.atan2(v, u);
        const streak = noise(Math.cos(bearing) * 6 + index, Math.sin(bearing) * 6, ang * 3) ** 3;
        albedo[k] += streak * Math.exp(-ang / (reach * 0.42)) * strength * (0.4 + 1.2 * fine[k]);
      });
    }
  });

  const nx = new Float32Array(count), ny = new Float32Array(count), nz = new Float32Array(count);
  for (let j = 1; j < size - 1; j++) {
    for (let i = 1; i < size - 1; i++) {
      const k = j * size + i;
      const hx = ((height[k + 1] - height[k - 1]) * R) / 2;
      const hy = ((height[k - size] - height[k + size]) * R) / 2;
      const x = px[k] - hx * 0.9, y = py[k] - hy * 0.9, z = Math.max(pz[k], 0.05);
      const len = Math.hypot(x, y, z);
      nx[k] = x / len; ny[k] = y / len; nz[k] = z / len;
    }
  }
  return { px, py, pz, nx, ny, nz, albedo, mare };
}

/**
 * Lights the surface for an elongation of 0 (new) .. 180 (full) .. 360 degrees. Moonlight only adds
 * to the sky: dim parts are clear enough to let it through, and the earthshine fades by daylight.
 */
function paint(context, size, map, elongation, daylight) {
  const image = context.createImageData(size, size);
  const data = image.data;
  const e = elongation * RAD;
  const lx = Math.sin(e), lz = -Math.cos(e);
  const R = size / 2;
  const earthshine = (0.035 + 0.09 * ((1 + Math.cos(e)) / 2)) * (1 - 0.9 * daylight);
  for (let k = 0; k < size * size; k++) {
    const i = k % size, j = (k - i) / size;
    const r = Math.hypot(i + 0.5 - R, j + 0.5 - R);
    if (r > R + 0.5) continue;
    const mu0 = map.nx[k] * lx + map.nz[k] * lz;
    const mu = Math.max(map.nz[k], 0.06);
    const flat = map.px[k] * lx + map.pz[k] * lz;
    let light = 0;
    if (mu0 > 0) light = (0.62 * ((2 * mu0) / (mu0 + mu)) + 0.38 * mu0) * smoothstep(-0.015, 0.11, flat);
    const m = map.mare[k];
    const base = map.albedo[k] * (1 - m * 0.46);
    const night = earthshine * (0.55 + 0.45 * map.pz[k]) * (0.45 + base) * (1 - m * 0.45);
    const red = base * light * (1.1 - m * 0.1) + night * 0.8;
    const green = base * light * (1.065 - m * 0.075) + night * 0.9;
    const blue = base * light * (0.99 - m * 0.02) + night * 1.2;
    const alpha = Math.min(1, (0.3 * red + 0.6 * green + 0.1 * blue) / 0.5);
    const o = k * 4;
    if (alpha > 0.001) {
      data[o] = 255 * Math.min(1, red / alpha) ** 0.92;
      data[o + 1] = 255 * Math.min(1, green / alpha) ** 0.92;
      data[o + 2] = 255 * Math.min(1, blue / alpha) ** 0.92;
    }
    data[o + 3] = 255 * alpha * Math.min(1, Math.max(0, R + 0.5 - r));
  }
  context.putImageData(image, 0, 0);
}

export function createMoon(canvas) {
  const context = canvas.getContext('2d');
  let map = null;
  let size = 0;
  let last = null;
  return {
    /** Draws the phase; surface maps are rebuilt only when the canvas size changes noticeably. */
    draw(elongation, daylight = 0) {
      const css = canvas.clientWidth || 320;
      const wanted = Math.round(Math.min(720, css * Math.min(1.5, window.devicePixelRatio || 1)));
      if (!map || Math.abs(wanted - size) > 24) {
        size = wanted;
        canvas.width = canvas.height = size;
        map = surface(size);
        last = null;
      }
      if (last !== null && Math.abs(last[0] - elongation) < 0.4 && Math.abs(last[1] - daylight) < 0.05) return;
      last = [elongation, daylight];
      paint(context, size, map, elongation, daylight);
    },
  };
}
