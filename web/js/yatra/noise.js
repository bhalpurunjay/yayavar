// A small tileable noise texture: R = 4-octave fbm, G = value noise, BA = value-noise gradient.
export function noiseData(size = 512) {
  let seed = 1;
  const random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const lattice = (cells) => Float32Array.from({ length: cells * cells }, random);
  const octaves = [32, 64, 128, 256].map((cells) => ({ cells, grid: lattice(cells) }));
  const value = { cells: 32, grid: lattice(32) };
  const slope = { cells: 64, grid: lattice(64) };
  const sample = ({ cells, grid }, u, v, out) => {
    const x = u * cells, y = v * cells;
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    const x0 = ix % cells, x1 = (ix + 1) % cells, y0 = iy % cells, y1 = (iy + 1) % cells;
    const a = grid[y0 * cells + x0], b = grid[y0 * cells + x1], c = grid[y1 * cells + x0], d = grid[y1 * cells + x1];
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    if (out) {
      out[0] = 6 * fx * (1 - fx) * (b - a + (a - b - c + d) * uy);
      out[1] = 6 * fy * (1 - fy) * (c - a + (a - b - c + d) * ux);
    }
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  };
  const data = new Uint8Array(size * size * 4);
  const grad = [0, 0];
  for (let j = 0; j < size; j++) {
    const v = (j + 0.5) / size;
    for (let i = 0; i < size; i++) {
      const u = (i + 0.5) / size;
      let f = 0, amp = 0.5;
      for (const o of octaves) {
        f += amp * sample(o, u, v);
        amp *= 0.5;
      }
      sample(slope, u, v, grad);
      const k = (j * size + i) * 4;
      data[k] = Math.round(f * 255);
      data[k + 1] = Math.round(sample(value, u, v) * 255);
      data[k + 2] = Math.round(Math.max(0, Math.min(1, 0.5 + grad[0] * 0.25)) * 255);
      data[k + 3] = Math.round(Math.max(0, Math.min(1, 0.5 + grad[1] * 0.25)) * 255);
    }
  }
  return data;
}
