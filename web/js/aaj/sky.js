// The sky behind the skyline: colours by the Sun's height, stars and the Milky Way, today's paths of
// the Sun and Moon and the two of them where they are now.

const RAD = Math.PI / 180;

const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const css = (c, alpha = 1) => `rgba(${c[0] | 0}, ${c[1] | 0}, ${c[2] | 0}, ${alpha})`;

/** Heights above the horizon are squeezed past 28 degrees, so a high noon sun still fits. */
export const lift = (angle) => (angle <= 28 ? angle : 28 + (angle - 28) * 0.42);

/** Sky by the sun's height: [altitude, zenith, middle, horizon].
 * @type {[number, number[], number[], number[]][]} */
const SKY = [
  [-18, [4, 6, 21], [9, 13, 38], [20, 27, 60]],
  [-10, [7, 11, 35], [22, 29, 70], [52, 44, 90]],
  [-4, [15, 25, 66], [56, 56, 110], [182, 108, 110]],
  [0, [27, 43, 90], [108, 90, 138], [236, 156, 100]],
  [6, [36, 66, 122], [112, 136, 184], [234, 190, 146]],
  [18, [18, 58, 110], [66, 120, 172], [160, 192, 216]],
  [60, [13, 50, 104], [50, 110, 168], [150, 186, 214]],
];

export function skyAt(altitude) {
  let i = SKY.findIndex(([a]) => a > altitude);
  if (i === 0) return SKY[0].slice(1);
  if (i < 0) return SKY.at(-1).slice(1);
  const [a0, ...low] = SKY[i - 1];
  const [a1, ...high] = SKY[i];
  const t = (altitude - a0) / (a1 - a0);
  return low.map((color, k) => mix(color, high[k], t));
}

/** A faint river of stars across the upper sky, broken by dark dust lanes. */
function milkyWay(context, width, height, random, amount) {
  const at = (t) => [width * (-0.04 + t * 1.08), height * (0.66 - t * 0.74 + Math.sin(t * 5) * 0.03)];
  for (let i = 0; i < 28; i++) {
    const [x, y] = at(i / 28 + random() * 0.03);
    const r = height * (0.06 + random() * 0.1);
    const glow = context.createRadialGradient(x, y, 0, x, y, r);
    glow.addColorStop(0, `rgba(170, 166, 228, ${0.05 * amount})`);
    glow.addColorStop(1, 'rgba(170, 166, 228, 0)');
    context.fillStyle = glow;
    context.fillRect(x - r, y - r, r * 2, r * 2);
  }
  context.fillStyle = '#e6e2ff';
  for (let i = 0; i < Math.round((width * height) / 700); i++) {
    const t = random();
    const [x, y] = at(t);
    const spread = (random() + random() + random() - 1.5) * height * 0.09;
    const lane = Math.abs(spread - Math.sin(t * 17) * height * 0.025) < height * 0.014;
    context.globalAlpha = (0.1 + random() * 0.34) * amount * (lane ? 0.25 : 1);
    context.fillRect(x + spread * 0.5, y + spread, 0.9, 0.9);
  }
  context.globalAlpha = 1;
}

/**
 * Paints the sky of one moment. Stars are kept off `hole`, the moon portrait, and nothing of the Sun
 * or Moon is drawn behind its ring.
 */
export function paintSkyBehind(canvas, frame, { sun, moon, moonPhase, paths, hole, random, scale = 1 }) {
  const context = canvas.getContext('2d');
  const width = canvas.width / scale;
  const height = canvas.height / scale;
  const { y0, k, from, to } = frame;
  const x = (az) => ((az - from) / (to - from)) * width;
  const y = (alt) => y0 - k * lift(alt);
  const occluded = (px, py, margin) => hole && (px - hole.x) ** 2 + (py - hole.y) ** 2 < ((hole.ring || hole.r) + margin) ** 2;
  context.setTransform(scale, 0, 0, scale, 0, 0);

  const [zenith, middle, horizon] = skyAt(sun.alt);
  const gradient = context.createLinearGradient(0, 0, 0, y0);
  gradient.addColorStop(0, css(zenith));
  gradient.addColorStop(0.58, css(middle));
  gradient.addColorStop(1, css(horizon));
  context.fillStyle = gradient;
  context.fillRect(0, 0, width, height);
  const floor = context.createLinearGradient(0, y0 + height * 0.02, 0, y0 + height * 0.16);
  floor.addColorStop(0, 'rgba(11, 15, 30, 0)');
  floor.addColorStop(1, '#0b0f1e');
  context.fillStyle = floor;
  context.fillRect(0, y0, width, height - y0);

  // warmth along the horizon on the side of the sun
  const warm = smooth(-12, -2, sun.alt) * (1 - smooth(6, 22, sun.alt));
  if (warm > 0) {
    const gx = x(clamp(sun.az, from - 30, to + 30));
    const glow = context.createRadialGradient(gx, y(Math.max(0, sun.alt)), 0, gx, y(0), width * 0.45);
    glow.addColorStop(0, `rgba(255, 172, 104, ${0.62 * warm})`);
    glow.addColorStop(0.45, `rgba(236, 120, 110, ${0.2 * warm})`);
    glow.addColorStop(1, 'rgba(236, 120, 110, 0)');
    context.fillStyle = glow;
    context.fillRect(0, 0, width, height);
  }

  const starry = 1 - smooth(-12, -4, sun.alt);
  if (starry > 0) {
    const bright = moon.alt > 0 ? 0.6 : 1;
    context.save();
    if (hole) {
      // the Milky Way, too, stays behind the moon rather than showing through its dark side
      context.beginPath();
      context.rect(0, 0, width, height);
      context.arc(hole.x, hole.y, hole.r, 0, Math.PI * 2);
      context.clip('evenodd');
    }
    milkyWay(context, width, y0, random, starry * bright);
    context.restore();
    const count = Math.round((width * y0) / 2300);
    for (let i = 0; i < count; i++) {
      const sx = random() * width;
      const sy = random() ** 1.25 * y0;
      const size = 0.28 + random() ** 4 * 1.25;
      const tone = random();
      const alpha = (0.25 + random() * 0.72) * starry;
      if (hole && (sx - hole.x) ** 2 + (sy - hole.y) ** 2 < hole.r ** 2) continue;
      context.globalAlpha = alpha;
      context.fillStyle = tone < 0.12 ? '#ffe3b8' : tone < 0.2 ? '#bcd0ff' : '#ffffff';
      context.beginPath();
      context.arc(sx, sy, size, 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
  }

  const path = (points, style) => {
    context.strokeStyle = style;
    context.lineWidth = 1.4;
    context.setLineDash([2, 7]);
    context.beginPath();
    let drawing = false;
    for (const p of points) {
      const inside = p.alt > -2 && p.az > from - 5 && p.az < to + 5 && !occluded(x(p.az), y(p.alt), 6);
      if (inside) context[drawing ? 'lineTo' : 'moveTo'](x(p.az), y(p.alt));
      drawing = inside;
    }
    context.stroke();
    context.setLineDash([]);
  };
  if (paths) {
    // clear by day, when they explain the Sun; only a whisper at night
    path(paths.sun, `rgba(246, 193, 91, ${0.34 - 0.24 * starry})`);
    path(paths.moon, `rgba(201, 211, 227, ${0.2 - 0.08 * starry})`);
  }

  // the Sun behind the moon portrait still lights the sky around it; only its disc is left out
  if (sun.alt > -1.5) {
    const sx = x(sun.az);
    const sy = y(sun.alt);
    const behind = occluded(sx, sy, 14);
    const low = 1 - smooth(2, 18, sun.alt);
    const radius = behind ? (hole.ring || hole.r) * 1.7 : 150;
    const bloom = context.createRadialGradient(sx, sy, 0, sx, sy, radius);
    bloom.addColorStop(0, `rgba(255, ${236 - 60 * low | 0}, ${196 - 90 * low | 0}, ${behind ? 0.42 : 0.95})`);
    bloom.addColorStop(behind ? 0.5 : 0.1, `rgba(255, ${220 - 50 * low | 0}, ${164 - 70 * low | 0}, ${behind ? 0.2 : 0.55})`);
    if (!behind) bloom.addColorStop(0.4, `rgba(255, ${206 - 50 * low | 0}, ${140 - 60 * low | 0}, .16)`);
    bloom.addColorStop(1, 'rgba(255, 190, 120, 0)');
    context.fillStyle = bloom;
    context.fillRect(sx - radius, sy - radius, radius * 2, radius * 2);
    if (!behind) {
      context.fillStyle = low > 0.5 ? '#ffc37a' : '#fff8e2';
      context.shadowColor = context.fillStyle;
      context.shadowBlur = 18;
      context.beginPath();
      context.arc(sx, sy, 13, 0, Math.PI * 2);
      context.fill();
      context.shadowBlur = 0;
    }
  }

  if (moon.alt > -1.5 && !occluded(x(moon.az), y(moon.alt), 12)) {
    drawSmallMoon(context, x(moon.az), y(moon.alt), 9, moonPhase, sun.alt);
  }
  context.setTransform(1, 0, 0, 1, 0, 0);
}

/** A little moon with its phase (0..360 degrees of elongation, waxing lit on the right). */
function drawSmallMoon(context, cx, cy, r, phase, sunAlt) {
  const glow = context.createRadialGradient(cx, cy, r, cx, cy, r * 5);
  glow.addColorStop(0, `rgba(220, 228, 255, ${sunAlt < -4 ? 0.3 : 0.08})`);
  glow.addColorStop(1, 'rgba(220, 228, 255, 0)');
  context.fillStyle = glow;
  context.fillRect(cx - r * 5, cy - r * 5, r * 10, r * 10);
  context.fillStyle = 'rgba(200, 208, 232, .16)';
  context.beginPath();
  context.arc(cx, cy, r, 0, Math.PI * 2);
  context.fill();
  const waxing = phase < 180;
  const squash = Math.cos(phase * RAD);
  context.fillStyle = '#f4efdc';
  context.beginPath();
  context.arc(cx, cy, r, -Math.PI / 2, Math.PI / 2, !waxing);
  context.ellipse(cx, cy, Math.abs(squash) * r, r, 0, Math.PI / 2, -Math.PI / 2, (squash > 0) === waxing);
  context.fill();
}
