// Decodes a picture, sizes it for the screen and finds its sky. Runs in prepare.worker.js,
// or on the main thread where workers or OffscreenCanvas are missing.
import { skyMask } from './mask.js';

// createImageBitmap where it exists, otherwise an <img>; no resize options (Safari).
async function decode(blob) {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(blob);
    } catch (error) {
      if (typeof Image !== 'function') throw error;
    }
  }
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Frees a decoded image; canvases are emptied at once because iOS limits canvas memory. */
export function release(image) {
  if (!image) return;
  if (image.close) image.close();
  else if (image.getContext) image.width = image.height = 0;
}

const canvasOf = (width, height) => (typeof OffscreenCanvas === 'function'
  ? new OffscreenCanvas(width, height)
  : Object.assign(document.createElement('canvas'), { width, height }));

/** Downscales by halves to at most `width` pixels wide. */
function shrink(image, width) {
  let source = image;
  let w = source.naturalWidth || source.width;
  let h = source.naturalHeight || source.height;
  while (w > width) {
    const next = Math.max(width, Math.ceil(w / 2));
    const canvas = canvasOf(next, Math.round((h * next) / w));
    // CPU-backed: GPU canvas copies into WebGL occasionally arrive black
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.imageSmoothingQuality = 'high';
    context.drawImage(source, 0, 0, canvas.width, canvas.height);
    release(source);
    source = canvas;
    w = canvas.width;
    h = canvas.height;
  }
  return source;
}

// Towns and temple courts: much detail, or closed in with little sky. Shown less often and for less time.
const isCrowded = (detail, skyFraction) => detail > 0.04 || (detail > 0.025 && skyFraction < 0.16);

/** view: {width, waterY, dpr} of the screen the picture will fill. */
export async function prepareImage(blob, view) {
  const image = /** @type {any} */ (await decode(blob));
  // as wide as it will be drawn (portrait screens crop the sides), within 1280..2560
  const aspect = (image.naturalWidth || image.width) / (image.naturalHeight || image.height);
  const drawn = Math.max(view.width, view.waterY * aspect) * view.dpr * 1.12;
  const bitmap = shrink(image, Math.round(Math.min(2560, Math.max(1280, drawn))));
  const sky = skyMask(bitmap);
  const detail = sky.stats.busy.reduce((sum, v) => sum + v, 0) / sky.stats.busy.length;
  return { bitmap, sky, detail, crowded: isCrowded(detail, sky.fraction) };
}
