// Finds the open sky in a photograph, so the hour's sky, stars and moon stay behind the ridgeline.

const WIDTH = 640;

// 3x3 box blur of the RGB channels: removes stars and grain (canvas filters are missing in Safari).
function soften(rgba, w, h) {
  const out = new Uint8ClampedArray(rgba.length);
  const row = new Float32Array(w * 3);
  const rows = new Float32Array(w * h * 3);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      for (let c = 0; c < 3; c++) {
        const i = (y * w + x) * 4 + c;
        row[x * 3 + c] = (rgba[x > 0 ? i - 4 : i] + rgba[i] + rgba[x < w - 1 ? i + 4 : i]) / 3;
      }
    }
    rows.set(row, y * w * 3);
  }
  for (let y = 0; y < h; y++) {
    const up = (y > 0 ? y - 1 : y) * w * 3;
    const mid = y * w * 3;
    const down = (y < h - 1 ? y + 1 : y) * w * 3;
    for (let x = 0; x < w; x++) {
      for (let c = 0; c < 3; c++) out[(y * w + x) * 4 + c] = (rows[up + x * 3 + c] + rows[mid + x * 3 + c] + rows[down + x * 3 + c]) / 3;
    }
  }
  return out;
}

// Mean over a (2r+1) square window.
function boxMean(src, w, h, r) {
  const sum = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const k = (y + 1) * (w + 1) + x + 1;
      sum[k] = src[y * w + x] + sum[k - 1] + sum[k - w - 1] - sum[k - w - 2];
    }
  }
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r);
    const y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(w, x + r + 1);
      const area = (x1 - x0) * (y1 - y0);
      out[y * w + x] = (sum[y1 * (w + 1) + x1] - sum[y0 * (w + 1) + x1] - sum[y1 * (w + 1) + x0] + sum[y0 * (w + 1) + x0]) / area;
    }
  }
  return out;
}

export function skyMask(image) {
  const w = WIDTH;
  const h = Math.max(2, Math.round((WIDTH * image.height) / image.width));
  const canvas = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.drawImage(image, 0, 0, w, h);
  const px = soften(context.getImageData(0, 0, w, h).data, w, h);
  canvas.width = canvas.height = 0;
  const n = w * h;

  const diff = (i, j) => Math.max(
    Math.abs(px[i * 4] - px[j * 4]),
    Math.abs(px[i * 4 + 1] - px[j * 4 + 1]),
    Math.abs(px[i * 4 + 2] - px[j * 4 + 2]),
  ) / 255;

  // texture: rock and snow keep a grain that open sky does not, even in shadow
  const gradient = new Float32Array(n);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      gradient[i] = Math.max(x < w - 1 ? diff(i, i + 1) : 0, y < h - 1 ? diff(i, i + w) : 0);
    }
  }
  const texture = boxMean(gradient, w, h, 2);
  // step detector: a faint ridge shows as a difference between the means 3px either side of it
  const step = new Float32Array(n);
  const channel = new Float32Array(n);
  for (let c = 0; c < 3; c++) {
    for (let i = 0; i < n; i++) channel[i] = px[i * 4 + c] / 255;
    const mean = boxMean(channel, w, h, 1);
    for (let y = 0; y < h; y++) {
      const up = Math.max(0, y - 2) * w;
      const down = Math.min(h - 1, y + 2) * w;
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const across = Math.abs(mean[y * w + Math.min(w - 1, x + 2)] - mean[y * w + Math.max(0, x - 2)]);
        step[i] = Math.max(step[i], across, Math.abs(mean[down + x] - mean[up + x]));
      }
    }
  }
  const topCount = w * Math.max(3, Math.round(h * 0.04));
  const median = (values) => values.sort()[Math.floor(values.length / 2)];
  const limitT = Math.min(0.05, Math.max(0.011, median(texture.slice(0, topCount)) * 2.4 + 0.004));
  const limitS = Math.min(0.09, Math.max(0.028, median(step.slice(0, topCount)) * 2.6 + 0.01));
  const luminance = (i) => (0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2]) / 255;
  // a night sky is dark and never warm overhead (a shaded cliff is): let it brighten much further
  // (Milky Way) and keep its green airglow
  const overhead = median(Float32Array.from({ length: topCount }, (_, i) => luminance(i)));
  const blueness = median(Float32Array.from({ length: topCount }, (_, i) => (px[i * 4 + 2] - px[i * 4]) / 255));
  const night = overhead < 0.3 && (blueness > 0.04 || overhead < 0.06);
  const reach = night ? 0.7 : 0.36;
  const leafy = (i) => !night && px[i * 4 + 1] > 45 && px[i * 4 + 1] > px[i * 4 + 2] * 1.05 && px[i * 4 + 1] > px[i * 4] * 1.02;

  const sky = new Uint8Array(n);
  const queue = new Int32Array(n);
  const origin = new Int32Array(n);
  let head = 0;
  let tail = 0;
  for (let x = 0; x < w; x++) {
    if (texture[x] < limitT * 1.3 && !leafy(x)) {
      sky[x] = 1;
      origin[x] = x;
      queue[tail++] = x;
    }
  }
  const limit = Math.floor(h * 0.9) * w;
  const grow = (from, to) => {
    if (to < 0 || to >= limit || sky[to] || texture[to] > limitT || step[to] > limitS || leafy(to)) return;
    if (diff(from, to) > 0.04 || diff(origin[from], to) > reach) return;
    sky[to] = 1;
    origin[to] = origin[from];
    queue[tail++] = to;
  };
  while (head < tail) {
    const i = queue[head++];
    const x = i % w;
    if (x > 0) grow(i, i - 1);
    if (x < w - 1) grow(i, i + 1);
    grow(i, i - w);
    grow(i, i + w);
  }
  // both detectors stop a few pixels short of the ridge: step up to it through sky-coloured pixels
  for (let pass = 0; pass < 4; pass++) {
    const added = [];
    for (let i = w; i < limit; i++) {
      if (sky[i] || leafy(i)) continue;
      const x = i % w;
      const from = sky[i - w] ? i - w : x > 0 && sky[i - 1] ? i - 1 : x < w - 1 && sky[i + 1] ? i + 1 : -1;
      if (from >= 0 && diff(from, i) < 0.08) added.push(i);
    }
    for (const i of added) sky[i] = 1;
  }

  // Anything enclosed by sky (clouds, stars) is sky too: flood the ground from the bottom edge.
  const ground = new Uint8Array(n);
  head = tail = 0;
  const seed = (i) => {
    if (!sky[i] && !ground[i]) {
      ground[i] = 1;
      queue[tail++] = i;
    }
  };
  for (let x = 0; x < w; x++) seed((h - 1) * w + x);
  for (let y = Math.floor(h * 0.45); y < h; y++) {
    seed(y * w);
    seed(y * w + w - 1);
  }
  while (head < tail) {
    const i = queue[head++];
    const x = i % w;
    if (x > 0) seed(i - 1);
    if (x < w - 1) seed(i + 1);
    if (i >= w) seed(i - w);
    if (i + w < n) seed(i + w);
  }
  let count = 0;
  for (let i = 0; i < n; i++) {
    if (!sky[i] && !ground[i]) sky[i] = 1;
    count += sky[i];
  }

  let edge = 0;
  let edges = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (sky[i] && (!sky[i + 1] || !sky[i + w] || !sky[i - 1])) {
        edge += Math.max(gradient[i], gradient[i - 1], gradient[i + 1], gradient[i + w]);
        edges++;
      }
    }
  }
  const crisp = edges ? edge / edges : 0;
  const fraction = count / n;

  // coarse map of brightness, detail and open sky, used to keep words off busy, bright areas
  const GW = 24;
  const GH = 16;
  const lum = new Float32Array(GW * GH);
  const busy = new Float32Array(GW * GH);
  const open = new Float32Array(GW * GH);
  const cells = new Float32Array(GW * GH);
  let mean = 0;
  for (let y = 0; y < h - 1; y++) {
    const gy = Math.floor((y * GH) / h);
    for (let x = 0; x < w - 1; x++) {
      const k = gy * GW + Math.floor((x * GW) / w);
      const i = (y * w + x) * 4;
      const l = (0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]) / 255;
      lum[k] += l;
      busy[k] += gradient[y * w + x];
      open[k] += sky[y * w + x];
      cells[k]++;
      mean += l;
    }
  }
  for (let k = 0; k < GW * GH; k++) {
    lum[k] /= cells[k] || 1;
    busy[k] /= cells[k] || 1;
    open[k] /= cells[k] || 1;
  }

  // Dark land under a dark sky can let the flood run right down: then trust only the upper sky.
  let sunk = 0;
  for (let x = 0; x < w; x++) sunk += sky[Math.floor(h * 0.86) * w + x];
  const fade = (y) => {
    if (sunk <= w / 2) return 1;
    const t = Math.min(1, Math.max(0, (y / h - 0.58) / 0.14));
    return 1 - t * t * (3 - 2 * t);
  };

  // Soften the boundary so the grade never shows a cut-out edge.
  const data = new Uint8Array(n);
  for (let y = 0; y < h; y++) {
    const keep = fade(y);
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = Math.min(h - 1, Math.max(0, y + dy)) * w;
        for (let dx = -1; dx <= 1; dx++) sum += sky[yy + Math.min(w - 1, Math.max(0, x + dx))];
      }
      data[y * w + x] = Math.round((sum / 9) * 255 * keep);
    }
  }
  return {
    data,
    width: w,
    height: h,
    fraction,
    strength: fraction < 0.004 ? 0 : Math.min(1, Math.max(0.35, (crisp - 0.025) / 0.07)),
    stats: { columns: GW, rows: GH, lum, busy, open, mean: mean / ((w - 1) * (h - 1)) },
  };
}
