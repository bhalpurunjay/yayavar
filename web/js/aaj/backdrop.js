// The hero's backdrop: the sky of the chosen moment, the place's real skyline painted from the theme's
// terrain (or the theme's painting when there is none), stars, mist and snow when it is snowing there.
import { h, rng } from '../lok/dom.js';
import { skyPositions, ridgeSun, civilKey } from './panchang.js';
import { createTerrain } from './terrain.js';
import { createGround } from './ground.js';
import { paintSkyBehind, lift } from './sky.js';

const DOTS = Array.from({ length: 34 }, (_, i) => ({ x: (i * 61.8) % 100, y: (i * 37.7) % 46, d: (i % 9) * 0.7, s: 1 + (i % 3) }));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const SWEEP = 2200; // ms for the light to cross the mountains from the east

export function createBackdrop({ ctx, art, A, onView }) {
  const terrain = createTerrain(ctx);
  const sky = h('canvas', { class: 'aaj-sky', 'aria-hidden': 'true' });
  const dots = DOTS.map((dot) => h('i', { vars: { '--x': `${dot.x}%`, '--y': `${dot.y}%`, '--d': `${dot.d}s`, '--s': `${dot.s}px` } }));
  const twinkle = h('div', { class: 'aaj-twinkle', 'aria-hidden': 'true', hidden: true }, dots);
  const land = h('canvas', { class: 'aaj-land', 'aria-hidden': 'true' });
  const mist = h('div', { class: 'aaj-mist', 'aria-hidden': 'true', hidden: !(ctx.theme?.effects?.mist > 0) });
  const snowCanvas = h('canvas', { class: 'aaj-snow', 'aria-hidden': 'true', hidden: true });
  const scrim = h('div', { class: 'aaj-scrim', 'aria-hidden': 'true' });
  const ground = terrain.available ? createGround(land, () => { landKey = ''; draw(); }) : null;

  let site = null;
  let view = ground ? undefined : null; // undefined while loading, null when there is none
  let landKey = '';
  let paintKey = '';
  let scene = null; // the last frame and light, for redrawing
  let sweep = { start: 0, frame: 0 };
  let ridge = { key: '', value: null };

  function fit(canvas, width, height) {
    if (canvas.width === width && canvas.height === height) return false;
    canvas.width = width;
    canvas.height = height;
    return true;
  }

  const reveal = () => (sweep.start ? Math.min(1, (performance.now() - sweep.start) / SWEEP) : 1);

  /** Fades the twinkling dots with the night, and takes them out by day so nothing animates unseen. */
  function setStars(hero, amount) {
    hero.style.setProperty('--stars', amount.toFixed(2));
    twinkle.hidden = amount < 0.005;
  }

  /** Paints the ground if the light has moved enough since the last time. */
  function draw() {
    if (!view || !scene) return;
    const { frame, light } = scene;
    const lit = reveal();
    const key = [view.place.id, land.width, land.height, Math.round(frame.y0), frame.k.toFixed(2), frame.from,
      Math.round(light.sun.alt * 8), Math.round(light.sun.az * 2), Math.round(light.moon.alt * 2), Math.round(light.moon.az),
      light.month, lit.toFixed(3)].join('|');
    if (key === landKey) return;
    try {
      if (!ground.draw(view, frame, light, lit)) return;
    } catch (error) {
      console.warn(error);
      view = null;
      onView(view);
      return;
    }
    landKey = key;
    land.classList.add('is-in');
  }

  function animate() {
    sweep.frame = 0;
    draw();
    if (reveal() >= 1) { sweep.start = 0; return; }
    if (running && !document.hidden) sweep.frame = requestAnimationFrame(animate);
    else sweep.start = 0;
  }

  /** The light arrives from the east, like a sunrise, across the mountains. */
  function playSweep() {
    if (ctx.reducedMotion() || !view) return;
    cancelAnimationFrame(sweep.frame);
    sweep = { start: performance.now(), frame: requestAnimationFrame(animate) };
  }

  function render({ hero, when, observer, moonPhase, moonLit, month, series, hole, horizon, narrow, band, bar }) {
    const width = hero.clientWidth;
    const height = hero.clientHeight;
    if (!width || !height) return;
    if (view === null || !A || !observer) {
      // no terrain: the theme's painting (or the plain sky) for this hour
      const key = `${band}|${width}x${height}`;
      land.hidden = true;
      scene = null;
      if (key !== paintKey) {
        paintKey = key;
        art.paintSky(sky, width, height, band);
      }
      setStars(hero, band === 'night' || band === 'brahma' ? 1 : band === 'dawn' || band === 'dusk' ? 0.35 : 0);
      hero.style.setProperty('--day', band === 'day' ? 1 : band === 'dawn' || band === 'dusk' ? 0.5 : 0);
      return;
    }
    paintKey = '';
    const scale = Math.min(1.5, window.devicePixelRatio || 1);
    const w = Math.round(width * scale);
    const tall = Math.round(height * scale);
    fit(sky, w, tall);
    const positions = skyPositions(A, when, observer);
    const [from, to] = narrow ? [100, 260] : [60, 300];
    const highest = Math.max(8, lift(view ? view.highest(from, to) : 18));
    const k = clamp(((horizon - bar - 30) * (narrow ? 0.36 : 0.54)) / highest, 2, narrow ? 7 : 12);
    const paths = series && {
      sun: series.map((p) => ({ az: p.sunAz, alt: p.sun })),
      moon: series.map((p) => ({ az: p.moonAz, alt: p.moon })),
    };
    paintSkyBehind(sky, { y0: horizon, k, from, to }, { sun: positions.sun, moon: positions.moon, moonPhase, paths, hole, random: rng(1008), scale });
    // the shade over the scene opens around the Sun, so it stays bright
    const up = positions.sun.alt > -1.5;
    hero.style.setProperty('--sun-x', `${up ? Math.round(((positions.sun.az - from) / (to - from)) * width) : -400}px`);
    hero.style.setProperty('--sun-y', `${up ? Math.round(horizon - k * lift(positions.sun.alt)) : -400}px`);
    land.hidden = !view;
    if (view) {
      if (fit(land, w, tall)) landKey = '';
      scene = { frame: { y0: horizon * scale, k: k * scale, from, to }, light: { sun: positions.sun, moon: positions.moon, moonLit, month } };
      draw();
    }
    setStars(hero, clamp((-4 - positions.sun.alt) / 8, 0, 1));
    hero.style.setProperty('--day', clamp((positions.sun.alt + 4) / 14, 0, 1).toFixed(2));
    dots.forEach((node, i) => {
      const x = (DOTS[i].x / 100) * width;
      const y = (DOTS[i].y / 100) * height;
      node.hidden = Boolean(hole) && (x - hole.x) ** 2 + (y - hole.y) ** 2 < (hole.r + 4) ** 2;
    });
  }

  /* ---------- snow ---------- */

  const flakeSprite = document.createElement('canvas');
  flakeSprite.width = flakeSprite.height = 32;
  const soft = flakeSprite.getContext('2d');
  const glow = soft.createRadialGradient(16, 16, 0, 16, 16, 16);
  glow.addColorStop(0, 'rgba(250, 248, 244, 1)');
  glow.addColorStop(0.45, 'rgba(245, 241, 232, .9)');
  glow.addColorStop(1, 'rgba(245, 241, 232, 0)');
  soft.fillStyle = glow;
  soft.fillRect(0, 0, 32, 32);

  let snowing = false;
  let running = false;
  let frame = 0;
  let last = 0;
  let flakes = [];
  function fall(time) {
    frame = 0;
    if (!snowing || !running || document.hidden) return;
    frame = requestAnimationFrame(fall);
    if (time - last < 32) return;
    last = time;
    const width = snowCanvas.clientWidth;
    const height = snowCanvas.clientHeight;
    if (fit(snowCanvas, width, height)) {
      // mostly small flakes far off, a few large soft ones close by
      flakes = Array.from({ length: Math.round(width / 11) }, () => ({ x: Math.random() * width, y: Math.random() * height, r: 0.8 + Math.random() ** 4 * 3, v: 0.5 + Math.random() * 1.1, p: Math.random() * 6 }));
    }
    const context = snowCanvas.getContext('2d');
    context.clearRect(0, 0, width, height);
    for (const flake of flakes) {
      flake.y += flake.v * (0.4 + flake.r / 4);
      flake.x += Math.sin((flake.y + flake.p * 40) / 46) * 0.5;
      if (flake.y > height) { flake.y = -8; flake.x = Math.random() * width; }
      context.globalAlpha = 0.35 + (flake.r < 2.2 ? flake.r / 6 : 0.05);
      context.drawImage(flakeSprite, flake.x - flake.r * 2, flake.y - flake.r * 2, flake.r * 4, flake.r * 4);
    }
    context.globalAlpha = 1;
  }
  const wake = () => { if (snowing && running && !frame) frame = requestAnimationFrame(fall); };

  return {
    nodes: [sky, twinkle, land, mist, snowCanvas, scrim],
    land,
    sky,
    get view() { return view; },
    /** Looks out from a new place; `onView` is called once its terrain is ready. */
    setSite(place) {
      if (site === place) return;
      site = place;
      if (!ground) return;
      view = undefined;
      landKey = '';
      scene = null;
      land.classList.remove('is-in');
      terrain.view(place).then((found) => {
        if (site !== place) return;
        view = found;
        onView(found);
        playSweep();
      });
    },
    render,
    sweep: playSweep,
    /** When the Sun first and last shows over the skyline on this day, or null. */
    ridge(day) {
      if (!view || !A) return null;
      const key = `${view.place.id}|${civilKey(day.civil)}`;
      if (ridge.key !== key) ridge = { key, value: ridgeSun(A, day, view.horizonAt) };
      return ridge.value;
    },
    snow(on) {
      snowing = on && !ctx.reducedMotion();
      snowCanvas.hidden = !snowing;
      wake();
    },
    resume() { running = true; wake(); },
    pause() {
      running = false;
      cancelAnimationFrame(frame);
      cancelAnimationFrame(sweep.frame);
      sweep = { start: 0, frame: 0 };
      frame = 0;
    },
  };
}
