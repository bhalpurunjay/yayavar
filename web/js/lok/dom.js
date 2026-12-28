// Small DOM and SVG helpers shared by the Lok and Today views.
export const SVG_NS = 'http://www.w3.org/2000/svg';

export function h(tag, attrs, ...children) {
  return build(document.createElement(tag), attrs, children);
}

export function s(tag, attrs, ...children) {
  return build(document.createElementNS(SVG_NS, tag), attrs, children);
}

function build(node, attrs, children) {
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value == null || value === false) continue;
    if (key === 'text') node.textContent = value;
    else if (key === 'vars') for (const [name, v] of Object.entries(value)) node.style.setProperty(name, v);
    else if (key === 'on') for (const [type, fn] of Object.entries(value)) node.addEventListener(type, fn);
    else node.setAttribute(key, value === true ? '' : String(value));
  }
  for (const child of children.flat(Infinity)) {
    if (child != null && child !== false) node.append(child);
  }
  return node;
}

/** Stable 32-bit hash of a string, for seeding generative art. */
export function hash(text) {
  let h1 = 2166136261;
  for (let i = 0; i < text.length; i++) h1 = Math.imul(h1 ^ text.charCodeAt(i), 16777619);
  return h1 >>> 0;
}

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The content files may be missing or still being written; treat that as "no data". */
export const loadOptional = (ctx, name) => ctx.load(name).catch(() => null);

/** A view's words: the plain defaults, overridden key by key by the theme's content/<name>.json. */
export async function loadWords(ctx, name, defaults) {
  return { ...defaults, ...await loadOptional(ctx, name) };
}

/** The theme's art module, when its ui file names one ("art"); callers keep their plain versions otherwise. */
export async function loadArt(ctx, path) {
  if (!path) return {};
  try {
    return (await import(new URL(ctx.asset(path), document.baseURI).href)).default || {};
  } catch (error) {
    console.warn(error);
    return {};
  }
}

export function asList(data, key) {
  const list = Array.isArray(data) ? data : data?.[key];
  return Array.isArray(list) ? list.filter((item) => item && typeof item === 'object') : [];
}

/** An <img> for a media.json entry that quietly gives way to `fallback` if the file is missing. */
export function mediaImage(ctx, entry, fallback, attrs = {}) {
  const img = h('img', { src: ctx.asset(entry.file), alt: '', loading: 'lazy', decoding: 'async', ...attrs });
  const [fx, fy] = Array.isArray(entry.focal) ? entry.focal : [0.5, 0.5];
  img.style.objectPosition = `${fx * 100}% ${fy * 100}%`;
  img.addEventListener('error', () => img.replaceWith(fallback()), { once: true });
  return img;
}

export const creditText = (entry) => [entry.title, entry.author, entry.license].filter(Boolean).join(' · ');

/** The `lang` of a word shown beside the chosen language, so Devanagari is never letter-spaced. */
export const scriptLang = (text) => (/[\u0900-\u097F]/.test(text) ? 'hi' : 'en');

/** The same breakpoint at which the shell moves its tabs to the bottom. */
export const phoneQuery = () => window.matchMedia('(max-width: 700px)');

/** Lets a bottom sheet be pulled down by its handle (the handle needs `touch-action: none`). */
export function swipeDown(handle, panel, close) {
  let start = null;
  handle.addEventListener('pointerdown', (event) => {
    start = { y: event.clientY, time: event.timeStamp };
    handle.setPointerCapture?.(event.pointerId);
    panel.style.transition = 'none';
  });
  handle.addEventListener('pointermove', (event) => {
    if (start) panel.style.transform = `translateY(${Math.max(0, event.clientY - start.y)}px)`;
  });
  const end = (event) => {
    if (!start) return;
    const dy = event.clientY - start.y;
    const speed = dy / Math.max(1, event.timeStamp - start.time);
    start = null;
    panel.style.transition = '';
    if (event.type === 'pointerup' && (dy > 110 || (dy > 30 && speed > 0.6))) close();
    else panel.style.transform = '';
  };
  handle.addEventListener('pointerup', end);
  handle.addEventListener('pointercancel', end);
}
