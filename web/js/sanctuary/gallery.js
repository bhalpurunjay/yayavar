// Chooses photographs for the hour and changes between them behind a cloud: it closes over one picture
// and parts from the next, summit first. When no photograph can be had, the theme's painting (or the bare
// sky) stands in and media is tried again later.
import { createTexture } from './gl.js';
import { release } from './prepare.js';
import { createPainter } from './paint.js';

// open landscapes linger; crowded temple and town views move on sooner
const HOLD_SECONDS = 100;
const HOLD_BUSY_SECONDS = 60;
// seconds for the cloud to close over a picture and to part from the next
const PACE = { auto: [1.8, 3.4], user: [0.6, 1.8], first: [0, 1], quick: [0.4, 0.9] };
// under reduced motion the cloud is an even veil that fades instead of moving
const CALM_PACE = [0.5, 0.7];

// How far a photograph already carries the light of this hour (1 = leave it alone).
export function nativeness(times = [], band) {
  if (times.includes(band)) return 0.86;
  if (band === 'brahma' && times.includes('night')) return 0.72;
  if (band === 'night' && times.includes('brahma')) return 0.35;
  if ((band === 'dawn' && times.includes('dusk')) || (band === 'dusk' && times.includes('dawn'))) return 0.5;
  return 0;
}

/**
 * events.leave() is called as cloud begins to cover the picture, events.show(meta) as the next one
 * starts to appear. preparer decodes and analyses photographs off the main thread.
 */
export function createGallery(gl, quad, ctx, blank, events, painting, preparer) {
  const painter = painting ? createPainter(gl, quad, painting) : null;
  const emptySlot = () => ({
    texture: blank, mask: blank, channel: new Float32Array([0, 0, 0, 1]), native: 0, strength: 1, meta: null,
    imageWidth: 16, imageHeight: 9, focalX: 0.5, focalY: 0.45, age: 0, painted: null, owned: false,
    gain: 1, tame: 1, stats: null, hold: HOLD_SECONDS, water: true,
  });
  let front = { ...emptySlot(), blank: true };
  let back = null;
  let phase = 'covered';
  let veil = 1;
  let pace = PACE.first;
  let photos = null;
  let failed = false;
  let retryIn = 0;
  let band = null;
  let queue = [];
  let position = -1;
  let held = 0;
  let holding = false;
  let ticket = 0;
  let loading = false;
  let calm = false;
  let view = { width: 1920, height: 1200, waterY: 960 };
  let wanted = null;
  let lastCrowded = true;
  let openSky = null;

  function dispose(slot) {
    if (!slot?.owned) return;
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
    slot.water = meta.water !== false;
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

  function close(nextPace) {
    pace = nextPace;
    if (phase === 'covered' || phase === 'closing') return;
    phase = 'closing';
    events.leave();
  }

  function receive(slot, nextPace) {
    dispose(back);
    back = slot;
    held = 0;
    close(nextPace);
  }

  async function prepare(meta) {
    const response = await fetch(ctx.asset(meta.file));
    if (!response.ok) throw new Error(`${meta.file}: ${response.status}`);
    const dpr = Math.min(devicePixelRatio || 1, 1.5);
    const result = await preparer.run(await response.blob(), { width: view.width, waterY: view.waterY, dpr });
    return { meta, ...result };
  }

  /** skips: how many crowded pictures may be passed over in favour of an open one. */
  async function show(meta, nextPace, skips = 0) {
    const mine = ++ticket;
    loading = true;
    try {
      const ready = await prepare(meta);
      if (mine !== ticket || gl.isContextLost()) { release(ready.bitmap); return; }
      // open the view on a calm landscape, and never follow one crowded picture with another
      if (ready.crowded && lastCrowded && skips > 0 && queue.length > 2) {
        release(ready.bitmap);
        advance(1, nextPace, skips - 1);
        return;
      }
      lastCrowded = ready.crowded;
      receive(photoSlot(ready), nextPace);
    } catch (error) {
      console.warn(error);
      if (mine !== ticket) return;
      queue = queue.filter((item) => item !== meta);
      if (queue.length) advance(1, nextPace);
      else showPainted(nextPace);
    } finally {
      if (mine === ticket) loading = false;
    }
  }

  function showPainted(nextPace) {
    ticket++;
    loading = false;
    receive(paintedSlot(), nextPace);
  }

  function advance(direction, nextPace, skips = 3) {
    if (!queue.length) return showPainted(nextPace);
    position = (position + direction + queue.length) % queue.length;
    const meta = queue[position];
    if (queue.length > 1 && meta === (back || front).meta) return advance(direction, nextPace, skips);
    return show(meta, nextPace, skips);
  }

  function buildQueue() {
    const scored = photos.map((photo) => ({ photo, fit: nativeness(photo.times, band), order: Math.random() }));
    let pool = scored.filter((s) => s.fit >= 0.45);
    if (pool.length < 3) pool = scored.filter((s) => s.fit >= 0.45 || s.photo.times?.includes('day'));
    if (!pool.length) pool = scored;
    pool.sort((a, b) => Number(b.fit >= 0.7) - Number(a.fit >= 0.7) || a.order - b.order);
    queue = pool.map((s) => s.photo);
    position = -1;
  }

  async function loadMedia(nextPace) {
    try {
      const media = await ctx.load('media');
      photos = (media.photos || []).filter((p) => p && p.file);
      if (!photos.length) throw new Error('no photos');
      failed = false;
      buildQueue();
      if (wanted) applyWanted(nextPace);
      else advance(1, nextPace);
    } catch (error) {
      if (!failed && ctx.theme?.content?.media) console.warn(error);
      photos = null;
      failed = true;
      retryIn = 60;
      if (!front.painted && !back?.painted) showPainted(nextPace);
    }
  }

  function applyWanted(nextPace) {
    const query = wanted;
    const match = photos?.find((p) => (query.photo && p.id === query.photo))
      || photos?.filter((p) => query.place && p.place === query.place)
        .sort((a, b) => nativeness(b.times, band) - nativeness(a.times, band))[0];
    wanted = null;
    if (!match) return advance(1, nextPace);
    if (match === (back || front).meta) return undefined;
    const index = queue.indexOf(match);
    if (index >= 0) position = index;
    return show(match, nextPace);
  }

  return {
    get front() { return front; },
    /** The picture on screen, or the one about to replace it. */
    get focus() { return back || front; },
    /** How much cloud covers the scene, 0..1. */
    get veil() { return veil; },
    setView(width, height, waterY) {
      const reshape = Math.abs(width / waterY - view.width / view.waterY) > 0.05;
      view = { width, height, waterY };
      if (reshape && painter && (back || front).painted) showPainted(PACE.quick);
    },
    setBand(next) {
      if (next === band) return;
      const first = band === null;
      band = next;
      if (first) loadMedia(PACE.first);
      else if (photos) {
        buildQueue();
        if (!holding) advance(1, PACE.auto);
      } else showPainted(PACE.auto);
    },
    request(query) {
      wanted = query;
      if (photos) applyWanted(PACE.user);
    },
    /** The viewer asks for the next (1) or previous (-1) picture. */
    step(direction) {
      if (!photos || queue.length < 2) return false;
      close(PACE.user);
      advance(direction, PACE.user, 0);
      return true;
    },
    /** While held, the picture stays until the viewer moves on. */
    hold(on) {
      holding = on;
      held = 0;
    },
    update(dt, reduced) {
      calm = reduced;
      front.age += dt;
      if (back) back.age += dt;
      const [closing, opening] = calm ? CALM_PACE : pace;
      if (phase === 'closing') {
        veil = Math.min(1, veil + dt / closing);
        if (veil >= 1) phase = 'covered';
      } else if (phase === 'covered') {
        if (back) {
          dispose(front);
          front = back;
          back = null;
          phase = 'opening';
          events.show(front.meta);
        } else if (!loading && !front.blank) phase = 'opening';
      } else if (phase === 'opening') {
        veil = Math.max(0, veil - dt / opening);
        if (veil <= 0) phase = 'clear';
      }
      if (failed) {
        retryIn -= dt;
        if (retryIn <= 0) {
          retryIn = 60;
          loadMedia(PACE.auto);
        }
        return;
      }
      if (phase !== 'clear') return;
      held += dt;
      if (!holding && held >= front.hold && !loading && photos && queue.length > 1) advance(1, PACE.auto);
    },
    /** Drops pending loads; the context their textures belonged to is gone. */
    dispose() {
      ticket++;
    },
  };
}
