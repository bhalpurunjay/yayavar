// The hour of the sky, and plain pictures for a theme that brings no art for the Today view.
import { s, rng } from '../lok/dom.js';
import { PLAIN_ART as LOK_ART } from '../lok/art.js';

export function timeBand(date) {
  const minutes = date.getHours() * 60 + date.getMinutes();
  if (minutes >= 210 && minutes < 330) return 'brahma';
  if (minutes >= 330 && minutes < 480) return 'dawn';
  if (minutes >= 480 && minutes < 990) return 'day';
  if (minutes >= 990 && minutes < 1140) return 'dusk';
  return 'night';
}

const SKIES = {
  brahma: { stops: ['#04061a', '#29244a', '#2a2244'], stars: 1 },
  dawn: { stops: ['#0c1334', '#8a5f7e', '#d08a6c'], stars: 0.35 },
  day: { stops: ['#0b2650', '#3f76a8', '#7fa6c2'], stars: 0 },
  dusk: { stops: ['#0f1136', '#7c3a68', '#c46a52'], stars: 0.4 },
  night: { stops: ['#02030b', '#111b3d', '#0f1632'], stars: 1 },
};
const PAGE = '11, 15, 30';

/** A plain sky for the hour, melting into the page below. */
function paintSky(canvas, w, h, band) {
  const sky = SKIES[band] || SKIES.night;
  const dpr = Math.min(1.5, window.devicePixelRatio || 1);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const context = canvas.getContext('2d');
  context.setTransform(dpr, 0, 0, dpr, 0, 0);
  const horizon = Math.min(h, window.innerHeight) * 0.86;
  const gradient = context.createLinearGradient(0, 0, 0, horizon);
  sky.stops.forEach((color, i) => { gradient.addColorStop(i / (sky.stops.length - 1), color); });
  context.fillStyle = gradient;
  context.fillRect(0, 0, w, h);
  const random = rng(1008);
  context.fillStyle = '#ffffff';
  for (let i = 0; i < Math.round((w * horizon) / 4200) * sky.stars; i++) {
    context.globalAlpha = 0.25 + random() * 0.65;
    context.beginPath();
    context.arc(random() * w, random() ** 1.4 * horizon * 0.66, 0.3 + random() ** 4 * 1.2, 0, Math.PI * 2);
    context.fill();
  }
  context.globalAlpha = 1;
  const fade = context.createLinearGradient(0, horizon * 0.8, 0, horizon * 1.15);
  fade.addColorStop(0, `rgba(${PAGE}, 0)`);
  fade.addColorStop(1, `rgb(${PAGE})`);
  context.fillStyle = fade;
  context.fillRect(0, horizon * 0.8, w, h);
}

/** The way from the higher place down to the lower one. */
function descent(highAlt, lowAlt) {
  const ratio = highAlt && lowAlt ? Math.min(0.9, lowAlt / highAlt) : 0.45;
  const endY = 30 + (1 - ratio) * 58;
  return s('svg', { viewBox: '0 0 300 110', class: 'aaj-descent', 'aria-hidden': 'true' },
    s('path', { d: `M100 30C160 30 170 ${endY + 6} 240 ${endY + 4}`, class: 'aaj-way' }),
    s('circle', { cx: 100, cy: 30, r: 5, class: 'aaj-way-start' }),
    s('circle', { cx: 240, cy: endY + 4, r: 5, class: 'aaj-way-start' }),
    s('path', { d: 'M0 98h300', class: 'aaj-ground' }));
}

export const PLAIN_ART = {
  paintSky,
  descent,
  patternArt: LOK_ART.patternArt,
  placeIcon: 'M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21zM9.5 9.5a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0',
};
