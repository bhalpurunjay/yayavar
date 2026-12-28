// Terrarium PNG tiles to elevations (metres). Shared by the main thread and decode.worker.js.

/** Unfilters 8-bit RGB/RGBA scanlines straight into elevations. */
function toElevation(raw, channels) {
  const stride = 256 * channels;
  const out = new Float32Array(65536);
  let prev = new Uint8Array(stride), line = new Uint8Array(stride);
  for (let y = 0, s = 0; y < 256; y++) {
    const filter = raw[s++];
    line.set(raw.subarray(s, s + stride));
    s += stride;
    if (filter === 1) for (let i = channels; i < stride; i++) line[i] += line[i - channels];
    else if (filter === 2) for (let i = 0; i < stride; i++) line[i] += prev[i];
    else if (filter === 3) {
      for (let i = 0; i < channels; i++) line[i] += prev[i] >> 1;
      for (let i = channels; i < stride; i++) line[i] += (line[i - channels] + prev[i]) >> 1;
    } else if (filter === 4) {
      for (let i = 0; i < channels; i++) line[i] += prev[i];
      for (let i = channels; i < stride; i++) {
        const a = line[i - channels], b = prev[i], c = prev[i - channels];
        const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c);
        line[i] += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
    }
    for (let x = 0, k = 0; x < 256; x++, k += channels) out[y * 256 + x] = line[k] * 256 + line[k + 1] + line[k + 2] / 256 - 32768;
    [prev, line] = [line, prev];
  }
  return out;
}

/** Returns null for PNG layouts it does not handle (the caller falls back to a canvas). */
export async function decodePng(buffer) {
  const bytes = new Uint8Array(buffer), view = new DataView(buffer);
  let channels = 0;
  const idat = [];
  for (let p = 8; p + 8 <= bytes.length;) {
    const length = view.getUint32(p);
    const type = String.fromCharCode(...bytes.subarray(p + 4, p + 8));
    if (type === 'IHDR') {
      const supported = view.getUint32(p + 8) === 256 && view.getUint32(p + 12) === 256 && bytes[p + 16] === 8 && bytes[p + 20] === 0;
      channels = supported ? { 2: 3, 6: 4 }[bytes[p + 17]] || 0 : 0;
    } else if (type === 'IDAT') idat.push(bytes.subarray(p + 8, p + 8 + length));
    else if (type === 'IEND') break;
    p += 12 + length;
  }
  if (!channels) return null;
  const stream = new Blob(idat).stream().pipeThrough(new DecompressionStream('deflate'));
  return toElevation(new Uint8Array(await new Response(stream).arrayBuffer()), channels);
}

/** Box-filters a 256x256 tile down to size x size (for low-memory devices). */
export function shrink(data, size) {
  if (size === 256) return data;
  const step = 256 / size, out = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let sum = 0;
      for (let j = 0; j < step; j++) for (let i = 0; i < step; i++) sum += data[(y * step + j) * 256 + x * step + i];
      out[y * size + x] = sum / (step * step);
    }
  }
  return out;
}
