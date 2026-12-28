// The ground around a place, from the theme's terrain tiles (theme.json "terrain"): elevation grids for
// the painter and the angle of the real skyline on every bearing, for when the Sun clears the ridges.
const RAD = Math.PI / 180;
const TILE = 256;
const CURVE = (1 - 0.13) / (2 * 6371000); // the earth falls away, less the usual refraction
const MAX_DIST = 140e3;

function mercator(lat, lon, z) {
  const n = TILE * 2 ** z;
  return [((lon + 180) / 360) * n, ((1 - Math.asinh(Math.tan(lat * RAD)) / Math.PI) / 2) * n];
}

const loadImage = (url) => new Promise((resolve) => {
  const image = new Image();
  image.onload = () => resolve(image);
  image.onerror = () => resolve(null);
  image.src = url;
});

/** Terrarium tiles stitched into one grid of metres (NaN where a tile is missing). */
async function mosaic(base, pattern, z, range) {
  const [x0, x1, y0, y1] = range;
  const width = (x1 - x0 + 1) * TILE;
  const height = (y1 - y0 + 1) * TILE;
  const data = new Float32Array(width * height).fill(NaN);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = TILE;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  const tiles = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) tiles.push([x, y]);
  const images = await Promise.all(tiles.map(([x, y]) => loadImage(base + pattern.replace('{z}', z).replace('{x}', x).replace('{y}', y))));
  images.forEach((image, i) => {
    if (!image) return;
    const [x, y] = tiles[i];
    context.clearRect(0, 0, TILE, TILE);
    context.drawImage(image, 0, 0);
    const px = context.getImageData(0, 0, TILE, TILE).data;
    for (let row = 0; row < TILE; row++) {
      let out = ((y - y0) * TILE + row) * width + (x - x0) * TILE;
      for (let k = row * TILE * 4, end = k + TILE * 4; k < end; k += 4) data[out++] = px[k] * 256 + px[k + 1] + px[k + 2] / 256 - 32768;
    }
  });
  return { data, width, height, ox: x0 * TILE, oy: y0 * TILE, z };
}

function bilinear(m, x, y) {
  const fx = x - m.ox - 0.5;
  const fy = y - m.oy - 0.5;
  const ix = Math.floor(fx);
  const iy = Math.floor(fy);
  if (ix < 0 || iy < 0 || ix >= m.width - 1 || iy >= m.height - 1) return NaN;
  const tx = fx - ix;
  const ty = fy - iy;
  const k = iy * m.width + ix;
  const a = m.data[k], b = m.data[k + 1], c = m.data[k + m.width], d = m.data[k + m.width + 1];
  return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
}

const around = (region, gx, gy, reach) => {
  const x = Math.floor(gx / TILE);
  const y = Math.floor(gy / TILE);
  return [Math.max(region.x0, x - reach), Math.min(region.x1, x + reach), Math.max(region.y0, y - reach), Math.min(region.y1, y + reach)];
};

/** The detailed patch in which the place sits deepest, with the wide overview behind it. */
async function gridsAt(base, meta, place) {
  const patch = (meta.patches || []).map((p) => {
    const [gx, gy] = mercator(place.lat, place.lon, p.z);
    const margin = Math.min(gx / TILE - p.x0, p.x1 + 1 - gx / TILE, gy / TILE - p.y0, p.y1 + 1 - gy / TILE);
    return { p, gx, gy, margin };
  }).filter((c) => c.margin > 0).sort((a, b) => b.margin - a.margin)[0];
  const wide = meta.overview;
  let fine = null;
  let coarse = null;
  if (wide) {
    const [gx, gy] = mercator(place.lat, place.lon, wide.z);
    const range = around(wide, gx, gy, 1);
    if (range[0] <= range[1] && range[2] <= range[3]) coarse = mosaic(base, meta.tiles, wide.z, range);
  }
  if (patch) fine = mosaic(base, meta.tiles, patch.p.z, around(patch.p, patch.gx, patch.gy, 2));
  [fine, coarse] = await Promise.all([fine, coarse]);
  return { fine: fine || coarse, coarse: coarse || fine };
}

/** A grid as the painter needs it: gaps filled, the viewer in texels and metres per texel. */
function paintMap(grid, fallback, place) {
  const [gx, gy] = mercator(place.lat, place.lon, grid.z);
  const { data, width, height, ox, oy } = grid;
  const scale = fallback ? 2 ** (fallback.z - grid.z) : 1;
  for (let k = 0; k < data.length; k++) {
    if (!Number.isNaN(data[k])) continue;
    const v = fallback ? bilinear(fallback, (ox + (k % width) + 0.5) * scale, (oy + Math.floor(k / width) + 0.5) * scale) : NaN;
    data[k] = Number.isNaN(v) ? 0 : v;
  }
  return { data, width, height, ox: 0, oy: 0, viewer: [gx - ox, gy - oy], mpp: (40075016.686 * Math.cos(place.lat * RAD)) / (TILE * 2 ** grid.z) };
}

/** Metres above the sea `east` and `south` metres from the viewer: the detailed grid first, then the wide one. */
function sampler(grids) {
  return (east, south) => {
    for (const grid of grids) {
      const h = bilinear(grid, grid.viewer[0] + east / grid.mpp, grid.viewer[1] + south / grid.mpp);
      if (!Number.isNaN(h)) return h;
    }
    return NaN;
  };
}

/** The angle of the skyline on every whole degree, seen from `eye` metres above the sea. */
function horizonOf(height, eye) {
  const profile = new Float32Array(360);
  for (let a = 0; a < 360; a++) {
    const east = Math.sin(a * RAD);
    const south = -Math.cos(a * RAD);
    let top = -90;
    for (let d = 260; d < MAX_DIST; d += Math.max(120, d * 0.012)) {
      const h = height(east * d, south * d);
      if (Number.isNaN(h)) break;
      top = Math.max(top, Math.atan2(h - eye - d * d * CURVE, d) / RAD);
    }
    profile[a] = top;
  }
  return profile;
}

export function createTerrain(ctx) {
  const path = ctx.theme?.terrain;
  let meta = null;
  const views = new Map();

  async function build(place) {
    meta ||= fetch(ctx.asset(path)).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`terrain: ${r.status}`))));
    const info = await meta;
    const { fine, coarse } = await gridsAt(ctx.asset(path).replace(/[^/]*$/, ''), info, place);
    if (!fine) return null;
    const wide = paintMap(coarse, null, place);
    const near = coarse === fine ? wide : paintMap(fine, coarse, place);
    const height = sampler(near === wide ? [near] : [near, wide]);
    const ground = height(0, 0);
    if (Number.isNaN(ground)) return null;
    // standing a little above the ground, so the nearest slope does not fill the view
    const eye = Math.max(ground, place.alt || 0) + 30;
    let profile = null;
    const horizonAt = (az) => {
      profile ||= horizonOf(height, eye);
      const a = ((az % 360) + 360) % 360;
      const i = Math.floor(a);
      return profile[i] + (profile[(i + 1) % 360] - profile[i]) * (a - i);
    };
    return {
      place,
      eye,
      maps: { fine: near, wide },
      climate: info.climate,
      credit: info.attribution?.short || '',
      horizonAt,
      /** The highest angle of the skyline between two bearings. */
      highest(from, to) {
        let top = -90;
        for (let az = from; az <= to; az++) top = Math.max(top, horizonAt(az));
        return top;
      },
    };
  }

  return {
    available: Boolean(path),
    /** The ground around a place, or null when the terrain does not reach it. Kept per place. */
    view(place) {
      if (!path) return Promise.resolve(null);
      const key = `${place.id}@${place.lat},${place.lon}`;
      if (!views.has(key)) {
        views.set(key, build(place).catch((error) => { console.warn(error); return null; }));
        // Only the last few places keep their elevation grids.
        if (views.size > 3) views.delete(views.keys().next().value);
      }
      return views.get(key);
    },
  };
}
