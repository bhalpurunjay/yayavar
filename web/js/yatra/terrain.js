// CPU side of the relief: tiles, overview + feathered detail, close-up patches, lakes, climate, rivers.
import { clamp, createProjection, smoothstep, mercX, mercY } from './geo.js';
import { createDecoder } from './decoder.js';

const FEATHER = 48; // z10 pixels blended into the overview at the edge of detail coverage
const PATCH_FEATHER = 96; // close-up pixels blended into detail at a patch edge
const PATCH_CACHE = 3;
export const GUTTER = 2;

async function pool(items, size, task, signal) {
  let next = 0;
  const run = async () => {
    while (next < items.length && !signal?.aborted) await task(items[next++]);
  };
  await Promise.all(Array.from({ length: size }, run));
}

/**
 * `lite` halves both resolutions (about a quarter of the memory) and skips close-up patches, for phones.
 * @param {string} metaUrl
 * @param {any} meta
 * @param {{ signal?: AbortSignal, lite?: boolean }} [options]
 */
export async function createTerrain(metaUrl, meta, { signal, lite = false } = {}) {
  const base = metaUrl.slice(0, metaUrl.lastIndexOf('/') + 1);
  const decoder = createDecoder();
  signal?.addEventListener('abort', () => decoder.release());
  const { overview } = meta;
  const proj = createProjection(overview, meta.refPoint?.[0]);
  const nx = overview.x1 - overview.x0 + 1, ny = overview.y1 - overview.y0 + 1;
  const Q = lite ? 128 : 256; // overview pixels per overview tile
  const R = lite ? 128 : 256; // pixels per detail tile
  const SH = Math.log2(R);
  const perTile = 2 ** (10 - overview.z); // detail tiles across one overview tile
  const fine = (perTile * R) / Q; // detail pixels per overview pixel
  const detailScale = R / 256; // detail pixels per z10 source pixel
  proj.texel8 = proj.tile / Q;
  proj.texel10 = proj.tile / perTile / R;
  proj.tile10 = proj.tile / perTile;
  const OW = nx * Q, OH = ny * Q;
  const heights = new Float32Array(OW * OH);
  const gw = nx * perTile, gh = ny * perTile; // detail tile grid over the overview
  const detail = new Array(gw * gh).fill(null);
  let lakes_ = null;

  const tileUrl = (z, x, y) => base + meta.tiles.replace('{z}', z).replace('{x}', x).replace('{y}', y);
  async function loadTile(z, x, y, size) {
    const res = await fetch(tileUrl(z, x, y), { signal });
    if (!res.ok) return null;
    return decoder.decode(await res.arrayBuffer(), size);
  }

  async function loadOverview(onProgress) {
    const tiles = [];
    for (let y = overview.y0; y <= overview.y1; y++) for (let x = overview.x0; x <= overview.x1; x++) tiles.push([x, y]);
    let done = 0, loaded = 0;
    await pool(tiles, 12, async ([x, y]) => {
      const data = await loadTile(overview.z, x, y, Q).catch(() => null);
      if (data) {
        loaded++;
        for (let row = 0; row < Q; row++) {
          heights.set(data.subarray(row * Q, row * Q + Q), ((y - overview.y0) * Q + row) * OW + (x - overview.x0) * Q);
        }
      }
      onProgress?.(++done / tiles.length);
    }, signal);
    if (!loaded) throw new Error('no terrain tiles');
  }

  /* ---------- sampling ---------- */

  function sample8(u, v) {
    // u, v in overview pixel units with centres at integers
    const x = clamp(u, 0, OW - 1.001), y = clamp(v, 0, OH - 1.001);
    const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, i = y0 * OW + x0;
    const a = heights[i] + (heights[i + 1] - heights[i]) * fx;
    const b = heights[i + OW] + (heights[i + OW + 1] - heights[i + OW]) * fx;
    return a + (b - a) * fy;
  }

  const upsampled = (px, py) => sample8((px + 0.5) / fine - 0.5, (py + 0.5) / fine - 0.5);

  function getDetail(px, py) {
    const gx = px >> SH, gy = py >> SH;
    const tile = gx >= 0 && gy >= 0 && gx < gw && gy < gh ? detail[gy * gw + gx] : null;
    return tile ? tile.data[((py & (R - 1)) << SH) | (px & (R - 1))] : upsampled(px, py);
  }

  /** Elevation without close-up patches. */
  function baseHeightAt(x, z) {
    const px = proj.px10X(x) * detailScale - 0.5, py = proj.px10Z(z) * detailScale - 0.5;
    const ix = Math.floor(px), iy = Math.floor(py);
    const gx = ix >> SH, gy = iy >> SH;
    if (gx >= 0 && gy >= 0 && gx < gw && gy < gh && detail[gy * gw + gx]) {
      const fx = px - ix, fy = py - iy;
      const h00 = getDetail(ix, iy), h01 = getDetail(ix, iy + 1);
      const a = h00 + (getDetail(ix + 1, iy) - h00) * fx;
      const b = h01 + (getDetail(ix + 1, iy + 1) - h01) * fx;
      return a + (b - a) * fy;
    }
    return sample8((x - proj.minX) / proj.texel8 - 0.5, (z - proj.minZ) / proj.texel8 - 0.5);
  }

  let closeUp = null; // the patch the renderer currently shows

  /** Elevation in metres at a world position (km). */
  function heightAt(x, z) {
    const p = closeUp;
    if (p) {
      const u = (x - p.x0) / p.texel - 0.5, v = (z - p.z0) / p.texel - 0.5;
      if (u >= 0 && v >= 0 && u < p.w - 1 && v < p.h - 1) {
        const x0 = u | 0, y0 = v | 0, fx = u - x0, fy = v - y0, i = y0 * p.w + x0;
        const a = p.data[i] + (p.data[i + 1] - p.data[i]) * fx;
        const b = p.data[i + p.w] + (p.data[i + p.w + 1] - p.data[i + p.w]) * fx;
        return a + (b - a) * fy;
      }
    }
    return baseHeightAt(x, z);
  }

  /* ---------- min / max pyramid for culling ---------- */

  const DEPTHS = 4; // node depth 0..3 have their own bounds
  const bounds = [];
  for (let d = 0; d < DEPTHS; d++) {
    const w = nx << d, h = ny << d;
    bounds.push({ w, min: new Float32Array(w * h).fill(1e9), max: new Float32Array(w * h).fill(-1e9) });
  }
  const LEAF = Q >> (DEPTHS - 1); // overview pixels per finest bounds cell

  function updateBounds(x0, y0, x1, y1, value) {
    // x, y in overview pixels
    const leaf = bounds[DEPTHS - 1];
    for (let by = Math.floor(y0 / LEAF); by <= Math.floor((y1 - 1) / LEAF); by++) {
      for (let bx = Math.floor(x0 / LEAF); bx <= Math.floor((x1 - 1) / LEAF); bx++) {
        const i = by * leaf.w + bx;
        leaf.min[i] = Math.min(leaf.min[i], value[0]);
        leaf.max[i] = Math.max(leaf.max[i], value[1]);
      }
    }
  }

  function foldBounds() {
    for (let d = DEPTHS - 2; d >= 0; d--) {
      const up = bounds[d], down = bounds[d + 1];
      for (let i = 0; i < up.min.length; i++) {
        const x = i % up.w, y = (i / up.w) | 0;
        const c = [y * 2 * down.w + x * 2, y * 2 * down.w + x * 2 + 1, (y * 2 + 1) * down.w + x * 2, (y * 2 + 1) * down.w + x * 2 + 1];
        up.min[i] = Math.min(...c.map((k) => down.min[k]));
        up.max[i] = Math.max(...c.map((k) => down.max[k]));
      }
    }
  }

  function buildOverviewBounds() {
    for (let by = 0; by < ny << (DEPTHS - 1); by++) {
      for (let bx = 0; bx < nx << (DEPTHS - 1); bx++) {
        let lo = 1e9, hi = -1e9;
        for (let y = by * LEAF; y <= Math.min(OH - 1, (by + 1) * LEAF); y++) {
          for (let x = bx * LEAF; x <= Math.min(OW - 1, (bx + 1) * LEAF); x++) {
            const h = heights[y * OW + x];
            if (h < lo) lo = h;
            if (h > hi) hi = h;
          }
        }
        updateBounds(bx * LEAF, by * LEAF, (bx + 1) * LEAF, (by + 1) * LEAF, [lo, hi]);
      }
    }
    foldBounds();
  }

  /* ---------- detail tiles ---------- */

  const listDetail = () => {
    const tiles = new Map();
    for (const patch of meta.patches || []) {
      for (let x = patch.x0; x <= patch.x1; x++) {
        for (let y = patch.y0; y <= patch.y1; y++) {
          const gx = x - overview.x0 * perTile, gy = y - overview.y0 * perTile;
          if (gx >= 0 && gy >= 0 && gx < gw && gy < gh) tiles.set(gy * gw + gx, { z: patch.z, x, y, gx, gy });
        }
      }
    }
    return [...tiles.values()];
  };

  /** Blends a tile into the overview wherever a neighbouring tile is missing (in place). */
  function feather(tile, data, present) {
    const { gx, gy } = tile;
    const has = (dx, dy) => present.has((gy + dy) * gw + gx + dx) && gx + dx >= 0 && gx + dx < gw;
    const [w, e, n, s, nw, ne, sw, se] = [has(-1, 0), has(1, 0), has(0, -1), has(0, 1), has(-1, -1), has(1, -1), has(-1, 1), has(1, 1)];
    if (w && e && n && s && nw && ne && sw && se) return;
    const baseX = gx * R, baseY = gy * R, band = FEATHER * detailScale;
    for (let j = 0; j < R; j++) {
      const top = j + 0.5, bottom = R - top;
      let row = band;
      if (!n && top < row) row = top;
      if (!s && bottom < row) row = bottom;
      for (let i = 0; i < R; i++) {
        const left = i + 0.5, right = R - left;
        let d = row;
        if (!w && left < d) d = left;
        if (!e && right < d) d = right;
        if (!nw && left < d && top < d) d = Math.min(d, Math.sqrt(left * left + top * top));
        if (!ne && right < d && top < d) d = Math.min(d, Math.sqrt(right * right + top * top));
        if (!sw && left < d && bottom < d) d = Math.min(d, Math.sqrt(left * left + bottom * bottom));
        if (!se && right < d && bottom < d) d = Math.min(d, Math.sqrt(right * right + bottom * bottom));
        if (d >= band) continue;
        const k = j * R + i;
        const under = upsampled(baseX + i, baseY + j);
        data[k] = under + (data[k] - under) * smoothstep(0, band, d);
      }
    }
  }

  /** Min and max of each quadrant, for culling. */
  function quadrantRanges(data) {
    const half = R / 2;
    return [0, 1, 2, 3].map((q) => {
      let lo = 1e9, hi = -1e9;
      const ox = (q & 1) * half, oy = (q >> 1) * half;
      for (let y = oy; y < oy + half; y++) {
        for (let x = ox; x < ox + half; x++) {
          const h = data[y * R + x];
          if (h < lo) lo = h;
          if (h > hi) hi = h;
        }
      }
      return [lo, hi];
    });
  }

  async function loadDetail(onProgress) {
    const tiles = listDetail();
    const present = new Set(tiles.map((t) => t.gy * gw + t.gx));
    let done = 0;
    await pool(tiles, 8, async (t) => {
      const data = await loadTile(t.z, t.x, t.y, R).catch(() => null);
      if (data) {
        feather(t, data, present);
        t.data = data;
        t.ranges = quadrantRanges(data);
      }
      onProgress?.(++done / tiles.length);
    }, signal);
    if (signal?.aborted) return;
    const span = Q / perTile;
    for (const t of tiles) {
      if (!t.data) continue;
      detail[t.gy * gw + t.gx] = t;
      for (let q = 0; q < 4; q++) {
        const px = t.gx * span + (q & 1) * span / 2, py = t.gy * span + (q >> 1) * span / 2;
        updateBounds(px, py, px + span / 2, py + span / 2, t.ranges[q]);
      }
    }
    foldBounds();
  }

  /** Packs detail tiles into an atlas with gutters; returns layout, page table and tile uploads. */
  function buildAtlas() {
    const tiles = detail.filter(Boolean);
    const slot = R + GUTTER * 2;
    const cols = Math.max(1, Math.ceil(Math.sqrt(tiles.length)));
    const rows = Math.max(1, Math.ceil(tiles.length / cols));
    const page = new Uint8Array(gw * gh * 4);
    const slots = tiles.map((tile, index) => {
      const sx = index % cols, sy = (index / cols) | 0;
      page.set([sx, sy, 0, 255], (tile.gy * gw + tile.gx) * 4);
      return { tile, sx, sy, originX: tile.gx * proj.tile10 + proj.minX, originZ: tile.gy * proj.tile10 + proj.minZ };
    });
    const pixels = ({ tile: { gx, gy, data } }) => {
      const out = new Float32Array(slot * slot);
      for (let j = 0; j < slot; j++) {
        const y = j - GUTTER;
        if (y >= 0 && y < R) out.set(data.subarray(y * R, y * R + R), j * slot + GUTTER);
        for (let i = 0; i < slot; i++) {
          const x = i - GUTTER;
          if (x >= 0 && x < R && y >= 0 && y < R) continue;
          out[j * slot + i] = getDetail(gx * R + x, gy * R + y);
        }
      }
      return out;
    };
    return { width: cols * slot, height: rows * slot, slot, gridW: gw, gridH: gh, page, slots, pixels };
  }

  /* ---------- close-up patches ---------- */

  const hiZ = meta.closeUps?.z || 12;
  const perHi = 2 ** (hiZ - overview.z); // close-up tiles across one overview tile
  const patches = lite ? [] : (meta.closeUps?.patches || []).map((p) => {
    const size = proj.tile / perHi;
    const x0 = (p.x0 - overview.x0 * perHi) * size + proj.minX, z0 = (p.y0 - overview.y0 * perHi) * size + proj.minZ;
    return { ...p, x0w: x0, z0w: z0, x1w: x0 + (p.x1 - p.x0 + 1) * size, z1w: z0 + (p.y1 - p.y0 + 1) * size };
  });
  const cache = new Map();

  /** The patch for a place, or the one a world point falls well inside. */
  function patchFor(x, z, placeId) {
    const inside = (p, m) => x > p.x0w + m && x < p.x1w - m && z > p.z0w + m && z < p.z1w - m;
    return patches.find((p) => placeId && p.places?.includes(placeId)) || patches.find((p) => inside(p, 3)) || null;
  }

  async function composePatch(patch) {
    const cols = patch.x1 - patch.x0 + 1, rows = patch.y1 - patch.y0 + 1;
    const w = cols * 256, h = rows * 256;
    const texel = proj.tile / perHi / 256;
    const data = new Float32Array(w * h).fill(NaN);
    const tiles = [];
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) tiles.push([x, y]);
    await pool(tiles, 6, async ([x, y]) => {
      const tile = await loadTile(hiZ, patch.x0 + x, patch.y0 + y, 256).catch(() => null);
      if (!tile) return;
      for (let row = 0; row < 256; row++) data.set(tile.subarray(row * 256, row * 256 + 256), (y * 256 + row) * w + x * 256);
    }, signal);
    // Feather the rim into the detail data (and fill any missing tile), yielding to keep frames smooth.
    let slice = performance.now(), lo = 1e9, hi = -1e9;
    for (let j = 0; j < h; j++) {
      const dj = Math.min(j + 0.5, h - j - 0.5), wz = patch.z0w + (j + 0.5) * texel;
      for (let i = 0; i < w; i++) {
        const k = j * w + i, d = Math.min(dj, i + 0.5, w - i - 0.5);
        const value = data[k];
        if (d < PATCH_FEATHER || Number.isNaN(value)) {
          const under = baseHeightAt(patch.x0w + (i + 0.5) * texel, wz);
          data[k] = Number.isNaN(value) ? under : under + (value - under) * smoothstep(0, PATCH_FEATHER, d);
        }
        if (data[k] < lo) lo = data[k];
        if (data[k] > hi) hi = data[k];
      }
      if (performance.now() - slice > 7) {
        await new Promise((r) => setTimeout(r, 0));
        slice = performance.now();
      }
    }
    // Widen the culling bounds under the patch.
    updateBounds((patch.x0w - proj.minX) / proj.texel8, (patch.z0w - proj.minZ) / proj.texel8,
      (patch.x1w - proj.minX) / proj.texel8, (patch.z1w - proj.minZ) / proj.texel8, [lo, hi]);
    foldBounds();
    return { id: patch.id, data, w, h, texel, x0: patch.x0w, z0: patch.z0w, width: w * texel, depth: h * texel, lo, hi };
  }

  function loadPatch(patch) {
    let entry = cache.get(patch.id);
    if (entry) cache.delete(patch.id);
    else entry = composePatch(patch).catch((error) => { cache.delete(patch.id); throw error; });
    cache.set(patch.id, entry);
    for (const key of cache.keys()) {
      if (cache.size <= PATCH_CACHE) break;
      if (key !== closeUp?.id) cache.delete(key);
    }
    return entry;
  }

  /* ---------- lakes and climate ---------- */

  /** Red channel: how far into the dry side of the theme's rain-shadow line (shading only, never drawn). */
  function climate() {
    const w = 384, h = 288;
    const data = new Uint8Array(w * h * 2);
    const shadow = (meta.rainShadow || []).map(([lat, lon]) => [mercX(lon, overview.z), mercY(lat, overview.z)]);
    if (shadow.length < 2) return { width: w, height: h, data };
    const shadowY = (mx) => {
      for (let i = 1; i < shadow.length; i++) {
        if (mx <= shadow[i][0] || i === shadow.length - 1) {
          const [ax, ay] = shadow[i - 1], [bx, by] = shadow[i];
          return ay + (by - ay) * ((mx - ax) / (bx - ax));
        }
      }
      return shadow[0][1];
    };
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        const mx = overview.x0 + ((i + 0.5) / w) * nx;
        const my = overview.y0 + ((j + 0.5) / h) * ny;
        const north = (shadowY(mx) - my) * proj.tile; // km north of the rain shadow line
        data[(j * w + i) * 2] = Math.round(smoothstep(-22, 30, north) * 255);
      }
    }
    return { width: w, height: h, data };
  }

  function lakeMask(lakes) {
    const per = (256 * perTile) / Q; // z10 source pixels per overview pixel
    const cover = new Float32Array(OW * OH);
    for (const lake of lakes || []) {
      const { runs, s } = lake;
      for (let k = 0; k < runs.length; k += 3) {
        for (let row = runs[k]; row < runs[k] + s; row++) {
          const oy = Math.floor(row / per);
          if (oy < 0 || oy >= OH) continue;
          for (let col = runs[k + 1]; col < runs[k + 2]; col++) {
            const ox = Math.floor(col / per);
            if (ox >= 0 && ox < OW) cover[oy * OW + ox] += 1 / (per * per);
          }
        }
      }
    }
    const data = new Uint8Array(OW * OH);
    for (let i = 0; i < data.length; i++) data[i] = Math.min(255, Math.round(cover[i] * 255));
    lakes_ = data;
    return data;
  }

  function lakeAt(x, z) {
    if (!lakes_) return false;
    const i = Math.floor((x - proj.minX) / proj.texel8), j = Math.floor((z - proj.minZ) / proj.texel8);
    return i >= 0 && j >= 0 && i < OW && j < OH && lakes_[j * OW + i] > 110;
  }

  async function loadRivers() {
    if (!meta.rivers) return { lines: [], lakes: [] };
    const res = await fetch(base + meta.rivers, { signal });
    if (!res.ok) return { lines: [], lakes: [] };
    const json = await res.json();
    const lines = json.rivers.map((r) => {
      const stride = json.stride || 3;
      const n = (r.length - 2) / stride;
      const points = new Float32Array(n * 3); // x, z, sqrt(catchment km2)
      for (let i = 0; i < n; i++) {
        const [x, z] = proj.worldFromPx10(r[2 + i * stride] / 4, r[3 + i * stride] / 4);
        points.set([x, z, r[4 + i * stride]], i * 3);
      }
      return { max: r[0], points };
    });
    return { lines, lakes: json.lakes };
  }

  return {
    meta, proj, OW, OH, heights,
    attribution: meta.attribution,
    gridW: gw, gridH: gh, bounds, depths: DEPTHS,
    loadOverview, loadDetail, loadRivers, buildAtlas, buildOverviewBounds, climate, lakeMask,
    heightAt, lakeAt,
    patchFor, loadPatch,
    /** Must match what the renderer shows, so labels, paths and the camera sit on the same ground. */
    setCloseUp(patch) { closeUp = patch; },
    get closeUp() { return closeUp; },
    hasDetail(x, z) {
      const gx = Math.floor(proj.px10X(x) / 256), gy = Math.floor(proj.px10Z(z) / 256);
      return gx >= 0 && gy >= 0 && gx < gw && gy < gh && !!detail[gy * gw + gx];
    },
    /** CPU mip chain of the overview for filtered GPU sampling. */
    mips() {
      const chain = [{ w: OW, h: OH, data: heights }];
      let { w, h, data } = chain[0];
      while (w > 1 || h > 1) {
        const nw = Math.max(1, w >> 1), nh = Math.max(1, h >> 1);
        const next = new Float32Array(nw * nh);
        for (let y = 0; y < nh; y++) {
          for (let x = 0; x < nw; x++) {
            const x0 = Math.min(w - 1, x * 2), x1 = Math.min(w - 1, x * 2 + 1);
            const y0 = Math.min(h - 1, y * 2), y1 = Math.min(h - 1, y * 2 + 1);
            next[y * nw + x] = (data[y0 * w + x0] + data[y0 * w + x1] + data[y1 * w + x0] + data[y1 * w + x1]) / 4;
          }
        }
        chain.push({ w: nw, h: nh, data: next });
        w = nw; h = nh; data = next;
      }
      return chain;
    },
  };
}
