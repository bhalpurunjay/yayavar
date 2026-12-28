// Chooses photographs for the hour, prepares them, and crossfades between them.
// When none can be had, the theme's painting (or the bare sky) stands in and media is tried again later.
import { createTexture } from './gl.js';
import { skyMask } from './mask.js';
import { createPainter } from './paint.js';

// open landscapes linger; crowded temple and town views move on sooner
const HOLD_SECONDS = 100;
const HOLD_BUSY_SECONDS = 60;
const DISSOLVE_SECONDS = 6;

// How far a photograph already carries the light of this hour (1 = leave it alone).
export function nativeness(times = [], band) {
  if (times.includes(band)) return 0.86;
  if (band === 'brahma' && times.includes('night')) return 0.72;
  if (band === 'night' && times.includes('brahma')) return 0.35;
  if ((band === 'dawn' && times.includes('dusk')) || (band === 'dusk' && times.includes('dawn'))) return 0.5;
  return 0;
}

// Towns and temple courts: much detail, or closed in with little sky. Shown less often and for less time.
const isCrowded = (detail, skyFraction) => detail > 0.04 || (detail > 0.025 && skyFraction < 0.16);

// createImageBitmap where it exists, otherwise an <img>; no resize options (Safari).
async function decode(blob) {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(blob);
    } catch { /* fall back to an image element */ }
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
function release(image) {
  if (!image) return;
  if (image.close) image.close();
  else if (image.getContext) image.width = image.height = 0;
}

/** Downscales by halves to at most `width` pixels wide. */
function shrink(image, width) {
  let source = image;
  let w = source.naturalWidth || source.width;
  let h = source.naturalHeight || source.height;
  while (w > width) {
    const next = Math.max(width, Math.ceil(w / 2));
    const canvas = document.createElement('canvas');
    canvas.width = next;
    canvas.height = Math.round((h * next) / w);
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

export function createGallery(gl, quad, ctx, blank, onShow, painting) {
  const painter = painting ? createPainter(gl, quad, painting) : null;
  const emptySlot = () => ({
    texture: blank, mask: blank, channel: new Float32Array([0, 0, 0, 1]), native: 0, strength: 1, meta: null,
    imageWidth: 16, imageHeight: 9, focalX: 0.5, focalY: 0.45, age: 0, painted: null, owned: false,
    gain: 1, tame: 1, stats: null, hold: HOLD_SECONDS,
  });
  let front = emptySlot();
  let back = emptySlot();
  let mix = 0;
  let duration = DISSOLVE_SECONDS;
  let fading = false;
  let photos = null;
  let failed = false;
  let retryIn = 0;
  let band = null;
  let queue = [];
  let cursor = 0;
  let held = 0;
  let ticket = 0;
  let busy = false;
  let view = { width: 1920, height: 1200, waterY: 960 };
  let wanted = null;
  let lastCrowded = true;
  let openSky = null;

  function dispose(slot) {
    if (!slot.owned) return;
    gl.deleteTexture(slot.texture);
    if (slot.mask !== slot.texture) gl.deleteTexture(slot.mask);
    slot.owned = false;
  }

  function photoSlot({ meta, bitmap, sky, detail, crowded }) {
    const slot = emptySlot();
    slot.texture = createTexture(gl, { source: bitmap });
    slot.mask = createTexture(gl, { data: sky.data, width: sky.width, height: sky.height, format: 'r8' });
    slot.channel.set([1, 0, 0, 0]);
    slot.meta = meta;
    slot.native = nativeness(meta.times, band);
    slot.strength = sky.strength;
    slot.stats = sky.stats;
    // hold very bright pictures back a little, lift very dark night ones, and quieten crowded ones
    const dim = (band === 'night' || band === 'brahma') && sky.stats.mean < 0.16;
    slot.gain = dim ? Math.min(1.45, 0.16 / Math.max(0.01, sky.stats.mean)) : Math.min(1, Math.max(0.78, 0.46 / sky.stats.mean));
    slot.tame = 1 - Math.min(0.18, Math.max(0, detail - 0.04) * 4);
    slot.hold = crowded ? HOLD_BUSY_SECONDS : HOLD_SECONDS;
    slot.imageWidth = bitmap.width;
    slot.imageHeight = bitmap.height;
    slot.focalX = meta.focal?.[0] ?? 0.5;
    slot.focalY = meta.focal?.[1] ?? 0.42;
    slot.owned = true;
    // the GPU holds the pixels now; keeping decoded copies costs memory (iOS caps canvas memory)
    release(bitmap);
    return slot;
  }

  function paintedSlot() {
    const slot = emptySlot();
    slot.painted = { band };
    // without a painting the frame stays open sky, coloured by the hour
    if (!painter) {
      openSky ??= createTexture(gl, { width: 1, height: 1, data: new Uint8Array([72, 76, 90, 255]) });
      slot.texture = slot.mask = openSky;
      return slot;
    }
    const ratio = view.width / Math.max(1, view.waterY);
    const width = Math.min(2048, Math.max(640, Math.round(view.width * Math.min(devicePixelRatio || 1, 1.5))));
    const height = Math.round(width / ratio);
    const painted = painter.paint(width, height, band);
    slot.texture = slot.mask = painted.texture;
    slot.native = 0.9;
    slot.imageWidth = width;
    slot.imageHeight = height;
    [slot.focalX, slot.focalY] = painter.focal;
    slot.owned = true;
    return slot;
  }

  function start(slot, seconds) {
    if (fading) finish();
    back = slot;
    duration = seconds;
    fading = true;
    mix = 0.001;
    held = 0;
    onShow(slot.meta);
  }

  function finish() {
    dispose(front);
    front = back;
    back = emptySlot();
    fading = false;
    mix = 0;
  }

  async function prepare(meta) {
    const response = await fetch(ctx.asset(meta.file));
    if (!response.ok) throw new Error(`${meta.file}: ${response.status}`);
    const image = /** @type {any} */ (await decode(await response.blob()));
    // as wide as it will be drawn (portrait screens crop the sides), within 1280..2560
    const aspect = (image.naturalWidth || image.width) / (image.naturalHeight || image.height);
    const drawn = Math.max(view.width, view.waterY * aspect) * Math.min(devicePixelRatio || 1, 1.5) * 1.12;
    const bitmap = shrink(image, Math.round(Math.min(2560, Math.max(1280, drawn))));
    const sky = skyMask(bitmap);
    const detail = sky.stats.busy.reduce((sum, v) => sum + v, 0) / sky.stats.busy.length;
    return { meta, bitmap, sky, detail, crowded: isCrowded(detail, sky.fraction) };
  }

  /** skips: how many crowded pictures may be passed over in favour of an open one. */
  async function show(meta, seconds = DISSOLVE_SECONDS, skips = 0) {
    const mine = ++ticket;
    busy = true;
    try {
      const ready = await prepare(meta);
      if (mine !== ticket || gl.isContextLost()) { release(ready.bitmap); return; }
      // open the view on a calm landscape, and never follow one crowded picture with another
      if (ready.crowded && lastCrowded && skips > 0 && queue.length > 2) {
        release(ready.bitmap);
        advance(seconds, skips - 1);
        return;
      }
      lastCrowded = ready.crowded;
      start(photoSlot(ready), seconds);
    } catch (error) {
      console.warn(error);
      if (mine !== ticket) return;
      queue = queue.filter((item) => item !== meta);
      if (queue.length) advance(seconds);
      else showPainted(seconds);
    } finally {
      if (mine === ticket) busy = false;
    }
  }

  function showPainted(seconds = DISSOLVE_SECONDS) {
    ticket++;
    busy = false;
    start(paintedSlot(), seconds);
  }

  function advance(seconds, skips = 3) {
    if (!queue.length) return showPainted(seconds);
    const meta = queue[cursor++ % queue.length];
    const current = fading ? back.meta : front.meta;
    if (queue.length > 1 && meta === current) return advance(seconds, skips);
    return show(meta, seconds, skips);
  }

  function buildQueue() {
    const scored = photos.map((photo) => ({ photo, fit: nativeness(photo.times, band), order: Math.random() }));
    let pool = scored.filter((s) => s.fit >= 0.45);
    if (pool.length < 3) pool = scored.filter((s) => s.fit >= 0.45 || s.photo.times?.includes('day'));
    if (!pool.length) pool = scored;
    pool.sort((a, b) => Number(b.fit >= 0.7) - Number(a.fit >= 0.7) || a.order - b.order);
    queue = pool.map((s) => s.photo);
    cursor = 0;
  }

  async function loadMedia(seconds) {
    try {
      const media = await ctx.load('media');
      photos = (media.photos || []).filter((p) => p && p.file);
      if (!photos.length) throw new Error('no photos');
      failed = false;
      buildQueue();
      if (wanted) applyWanted();
      else advance(seconds);
    } catch (error) {
      if (!failed && ctx.theme?.content?.media) console.warn(error);
      photos = null;
      failed = true;
      retryIn = 60;
      if (!front.painted && !(fading && back.painted)) showPainted(seconds);
    }
  }

  function applyWanted() {
    const query = wanted;
    const match = photos?.find((p) => (query.photo && p.id === query.photo))
      || photos?.filter((p) => query.place && p.place === query.place)
        .sort((a, b) => nativeness(b.times, band) - nativeness(a.times, band))[0];
    wanted = null;
    if (match) show(match, 3);
    else advance(3);
  }

  return {
    get front() { return front; },
    get back() { return back; },
    get mix() { return mix; },
    get fading() { return fading; },
    setView(width, height, waterY) {
      const reshape = Math.abs(width / waterY - view.width / view.waterY) > 0.05;
      view = { width, height, waterY };
      if (reshape && painter && (fading ? back : front).painted) showPainted(1.5);
    },
    setBand(next) {
      if (next === band) return;
      const first = band === null;
      band = next;
      if (first) loadMedia(2.6);
      else if (photos) {
        buildQueue();
        advance(DISSOLVE_SECONDS * 1.5);
      } else showPainted(DISSOLVE_SECONDS);
    },
    request(query) {
      wanted = query;
      if (photos) applyWanted();
    },
    update(dt) {
      front.age += dt;
      back.age += dt;
      if (fading) {
        mix += dt / duration;
        if (mix >= 1) finish();
        return;
      }
      held += dt;
      if (failed) {
        retryIn -= dt;
        if (retryIn <= 0) {
          retryIn = 60;
          loadMedia(DISSOLVE_SECONDS);
        }
        return;
      }
      if (held >= front.hold && !busy && photos && queue.length > 1) advance(DISSOLVE_SECONDS);
    },
    /** Drops pending loads; the context their textures belonged to is gone. */
    dispose() {
      ticket++;
    },
  };
}
