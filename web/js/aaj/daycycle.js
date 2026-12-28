// The Sun's and Moon's path through the day: night, brahma muhurta, the ridge the Sun has to clear
// (from the real skyline), rise and set, and "now". Labels are placed so they never collide.
import { s } from '../lok/dom.js';
import { istMidnight } from './panchang.js';

const DAY = 864e5;
const MIN = 60e3;

export function drawCycle(box, { day, series, now, labels, time, ridge, horizonAt, scrubAt, onScrub }) {
  const width = Math.max(300, box.clientWidth);
  const height = Math.max(92, box.clientHeight);
  const top = 20;
  const floor = height - 14; // the hour labels sit below this
  const horizon = Math.round(height * 0.64);
  const highest = Math.max(40, ...series.map((p) => Math.max(p.sun, p.moon)));
  const up = (horizon - top + 4) / highest;
  const down = (floor - horizon - 4) / 70;
  const start = istMidnight(day.civil).getTime();
  const x = (t) => ((t - start) / DAY) * width;
  const y = (alt) => (alt >= 0 ? horizon - alt * up : horizon - Math.max(alt, -70) * down);
  const at = (t, key) => {
    const position = ((t - start) / DAY) * (series.length - 1);
    const i = Math.min(series.length - 2, Math.max(0, Math.floor(position)));
    return series[i][key] + (series[i + 1][key] - series[i][key]) * (position - i);
  };
  const line = (key) => series.map((p, i) => `${i ? 'L' : 'M'}${x(p.t.getTime()).toFixed(1)} ${y(p[key]).toFixed(1)}`).join('');

  const svg = s('svg', {
    width, height, viewBox: `0 0 ${width} ${height}`, class: 'aaj-cycle-svg', tabindex: '0', role: 'slider',
    'aria-label': labels.title, 'aria-valuemin': '0', 'aria-valuemax': '1439',
  });
  svg.append(s('defs', {},
    s('linearGradient', { id: 'aaj-sunfill', x1: 0, y1: 0, x2: 0, y2: 1 },
      s('stop', { offset: 0, 'stop-color': '#f6c15b', 'stop-opacity': 0.5 }),
      s('stop', { offset: 1, 'stop-color': '#f28a1f', 'stop-opacity': 0.02 })),
    s('linearGradient', { id: 'aaj-nightfill', x1: 0, y1: 0, x2: 0, y2: 1 },
      s('stop', { offset: 0, 'stop-color': '#03040e', 'stop-opacity': 0.15 }),
      s('stop', { offset: 1, 'stop-color': '#03040e', 'stop-opacity': 0.6 })),
    s('linearGradient', { id: 'aaj-ridgefill', x1: 0, y1: 0, x2: 0, y2: 1 },
      s('stop', { offset: 0, 'stop-color': '#5d74ad', 'stop-opacity': 0.78 }),
      s('stop', { offset: 1, 'stop-color': '#1b2446', 'stop-opacity': 0.9 })),
    s('linearGradient', { id: 'aaj-brahmafill', x1: 0, y1: 0, x2: 0, y2: 1 },
      s('stop', { offset: 0, 'stop-color': '#9b7ee8', 'stop-opacity': 0.34 }),
      s('stop', { offset: 1, 'stop-color': '#9b7ee8', 'stop-opacity': 0.06 })),
    s('clipPath', { id: 'aaj-above' }, s('rect', { x: 0, y: 0, width, height: horizon })),
    s('clipPath', { id: 'aaj-below' }, s('rect', { x: 0, y: horizon, width, height: height - horizon })),
  ));

  const span = (from, to, attrs) => svg.append(s('rect', { x: x(from), y: top - 6, width: Math.max(0, x(to) - x(from)), height: floor - top + 6, ...attrs }));
  span(start, day.sunrise.getTime(), { fill: 'url(#aaj-nightfill)' });
  span(day.sunset.getTime(), start + DAY, { fill: 'url(#aaj-nightfill)' });
  span(day.brahma[0].getTime(), day.brahma[1].getTime(), { fill: 'url(#aaj-brahmafill)', rx: 6 });

  for (let hour = 0; hour <= 24; hour += 3) {
    const hx = (hour / 24) * width;
    svg.append(s('line', { x1: hx, x2: hx, y1: floor - 2, y2: floor + 1, class: 'aaj-c-tick' }));
    svg.append(s('text', {
      x: hx, y: height - 1, class: 'aaj-c-hour', 'text-anchor': hour === 0 ? 'start' : hour === 24 ? 'end' : 'middle',
    }, String(hour % 24).padStart(2, '0')));
  }

  svg.append(s('path', { d: `${line('sun')}L${width} ${horizon}L0 ${horizon}Z`, fill: 'url(#aaj-sunfill)', 'clip-path': 'url(#aaj-above)' }));
  svg.append(s('path', { d: line('sun'), class: 'aaj-c-sun', 'clip-path': 'url(#aaj-above)', pathLength: 1 }));
  svg.append(s('path', { d: line('sun'), class: 'aaj-c-sun below', 'clip-path': 'url(#aaj-below)' }));

  // The mountain the Sun has to climb over: the skyline's height on the Sun's bearing, hour by hour.
  let crest = null;
  if (horizonAt) {
    const fromT = day.sunrise.getTime() - 50 * MIN;
    const toT = day.sunset.getTime() + 50 * MIN;
    const points = [];
    for (let t = fromT; t <= toT + 1; t += 6 * MIN) {
      const edge = Math.min(1, (t - fromT) / (60 * MIN), (toT - t) / (60 * MIN));
      const alt = Math.max(0, horizonAt(at(t, 'sunAz'))) * Math.max(0, edge);
      points.push([x(t), y(alt), t, alt]);
    }
    const path = points.map(([px, py], i) => `${i ? 'L' : 'M'}${px.toFixed(1)} ${py.toFixed(1)}`).join('');
    svg.append(s('path', { d: `${path}L${points.at(-1)[0].toFixed(1)} ${horizon}L${points[0][0].toFixed(1)} ${horizon}Z`, fill: 'url(#aaj-ridgefill)' }));
    svg.append(s('path', { d: path, class: 'aaj-c-crest' }));
    // the highest point of the silhouette in the morning half, for the label
    const morning = points.filter(([, , t]) => t < day.sunrise.getTime() + 0.35 * (day.sunset - day.sunrise));
    crest = morning.reduce((best, p) => (p[3] > (best?.[3] ?? 0) ? p : best), null);
  }

  svg.append(s('line', { x1: 0, x2: width, y1: horizon, y2: horizon, class: 'aaj-c-horizon' }));
  svg.append(s('path', { d: line('moon'), class: 'aaj-c-moon' }));

  const obstacles = [];
  const dot = (cx, cy, cls, r) => {
    svg.append(s('circle', { cx, cy, r, class: cls }));
    obstacles.push([cx - r, cy - r, cx + r, cy + r]);
  };

  const t = now.getTime();
  const nx = x(t);
  const nowShown = nx >= 0 && nx <= width;
  const texts = [];
  const rise = (when, text, kind, priority, rows) => {
    if (!when) return;
    const mx = x(when.getTime());
    if (mx < 0 || mx > width) return;
    dot(mx, horizon, `aaj-c-dot ${kind}`, 3.4);
    // beside the dot, or if "now" stands there, on whichever side of its line the label fits
    const candidates = rows.flatMap((ry) => [[mx, ry, 'middle'], [mx - 4, ry, 'start'], [mx + 4, ry, 'end'], [mx - 7, ry, 'end'], [mx + 7, ry, 'start']]);
    if (nowShown && Math.abs(nx - mx) < 60) candidates.push(...rows.flatMap((ry) => [[nx - 6, ry, 'end'], [nx + 6, ry, 'start'], [nx - 13, ry, 'end'], [nx + 13, ry, 'start']]));
    texts.push({ text: `${text} ${time(when)}`, cls: `aaj-c-mark ${kind}`, priority, candidates });
  };
  const below = [horizon + 17, horizon - 9, horizon + 31];
  const above = [horizon - 9, horizon - 25, horizon + 17];
  rise(day.sunrise, '↑', 'sun', 8, below);
  rise(day.sunset, '↓', 'sun', 8, below);
  const within = (when) => when && when.getTime() >= start && when.getTime() < start + DAY;
  rise(within(day.moonrise) ? day.moonrise : null, '☾↑', 'moon', 5, above);
  rise(within(day.moonset) ? day.moonset : null, '☾↓', 'moon', 5, above);
  if (ridge?.first && ridge?.last) {
    for (const when of [ridge.first, ridge.last]) dot(x(when.getTime()), y(at(when.getTime(), 'sun')), 'aaj-c-clear', 3);
  }

  const bx0 = x(day.brahma[0].getTime());
  const bx1 = x(day.brahma[1].getTime());
  texts.push({
    text: labels.brahma, cls: 'aaj-c-brahma-text', priority: 6,
    candidates: [top + 6, top + 22, top + 38].flatMap((ry) => [[(bx0 + bx1) / 2, ry, 'middle'], [bx1 - 2, ry, 'end'], [bx0 + 2, ry, 'start'], [bx1 + 6, ry, 'start'], [bx0 - 6, ry, 'end']]),
  });
  if (crest && crest[3] > 4) {
    const [px, py] = crest;
    texts.push({
      text: labels.ridge, cls: 'aaj-c-ridge-text', priority: 2,
      candidates: [[px, py - 5, 'middle'], [px, (py + horizon) / 2 + 4, 'middle'], [px + 10, py - 5, 'start']],
    });
  }

  if (nowShown) {
    svg.append(s('line', { x1: nx, x2: nx, y1: top - 8, y2: floor, class: 'aaj-c-now' }));
    obstacles.push([nx - 2, top - 8, nx + 2, floor]);
    dot(nx, y(at(t, 'moon')), 'aaj-c-moon-now', 6);
    svg.append(s('circle', { cx: nx, cy: y(at(t, 'sun')), r: 14, class: 'aaj-c-sun-halo' }));
    dot(nx, y(at(t, 'sun')), 'aaj-c-sun-now', 7);
    texts.push({
      text: `${labels.now} ${time(now)}`, cls: 'aaj-c-now-text', priority: 10,
      candidates: [top - 6, top + 8, top + 22, horizon + 17, horizon - 9].flatMap((ry) => [[nx + 11, ry, 'start'], [nx - 11, ry, 'end']]),
    });
  }

  // Touch, point or use the arrow keys to travel through the day.
  const scrubLine = s('line', { y1: top - 8, y2: floor, class: 'aaj-c-scrub-line' });
  const sunDot = s('circle', { r: 5.5, class: 'aaj-c-sun-now' });
  const moonDot = s('circle', { r: 4.5, class: 'aaj-c-moon-now' });
  const readout = s('text', { y: top - 8, class: 'aaj-c-scrub-text' });
  const scrubber = s('g', { class: 'aaj-c-scrub', visibility: 'hidden' }, scrubLine, moonDot, sunDot, readout);
  svg.append(scrubber);

  let current = scrubAt ? scrubAt.getTime() : null;
  let hide = 0;
  const describe = (ms) => {
    const degrees = (key) => `${Math.round(at(ms, key)) || 0}°`;
    return `${time(new Date(ms))} · ${labels.sun} ${degrees('sun')} · ${labels.moon} ${degrees('moon')}`;
  };
  const show = (ms) => {
    clearTimeout(hide);
    current = Math.min(start + DAY - MIN, Math.max(start, ms));
    const px = x(current);
    scrubLine.setAttribute('x1', px);
    scrubLine.setAttribute('x2', px);
    for (const [node, key] of [[sunDot, 'sun'], [moonDot, 'moon']]) {
      node.setAttribute('cx', px);
      node.setAttribute('cy', y(at(current, key)));
    }
    readout.textContent = describe(current);
    readout.setAttribute('x', Math.min(width - 4, Math.max(4, px)));
    readout.setAttribute('text-anchor', px < width * 0.22 ? 'start' : px > width * 0.78 ? 'end' : 'middle');
    scrubber.setAttribute('visibility', 'visible');
    svg.classList.add('scrubbing');
    svg.setAttribute('aria-valuenow', String(Math.round((current - start) / MIN)));
    svg.setAttribute('aria-valuetext', readout.textContent);
    onScrub?.(new Date(current));
  };
  const leave = (delay) => {
    clearTimeout(hide);
    hide = setTimeout(() => {
      current = null;
      scrubber.setAttribute('visibility', 'hidden');
      svg.classList.remove('scrubbing');
      onScrub?.(null);
    }, delay);
  };
  const pointer = (event) => {
    const rect = svg.getBoundingClientRect();
    show(start + ((event.clientX - rect.left) / rect.width) * DAY);
  };
  svg.addEventListener('pointerdown', pointer);
  svg.addEventListener('pointermove', pointer);
  svg.addEventListener('pointerup', (event) => { if (event.pointerType !== 'mouse') leave(2400); });
  svg.addEventListener('pointerleave', (event) => leave(event.pointerType === 'mouse' ? 0 : 2400));
  svg.addEventListener('blur', () => { if (current !== null) leave(0); });
  svg.addEventListener('keydown', (event) => {
    const step = { ArrowRight: 15, ArrowUp: 15, ArrowLeft: -15, ArrowDown: -15, PageUp: 60, PageDown: -60 }[event.key];
    if (step) show(Math.round((current ?? t) / (15 * MIN)) * 15 * MIN + step * MIN);
    else if (event.key === 'Home') show(start);
    else if (event.key === 'End') show(start + DAY);
    else if (event.key === 'Escape') leave(0);
    else return;
    event.preventDefault();
    event.stopPropagation();
  });

  const focused = box.contains(document.activeElement);
  box.replaceChildren(svg);
  svg.setAttribute('aria-valuenow', String(Math.round(Math.min(DAY - MIN, Math.max(0, t - start)) / MIN)));
  svg.setAttribute('aria-valuetext', describe(Math.min(start + DAY - MIN, Math.max(start, t))));
  place(svg, texts, obstacles, width, floor);
  if (focused) svg.focus({ preventScroll: true });
  if (current !== null) show(current);
}

/** Puts each label at its first free spot, most important first; a label with no room is left out. */
function place(svg, texts, obstacles, width, bottom) {
  const taken = obstacles.slice();
  const before = svg.querySelector('.aaj-c-scrub');
  for (const item of texts.sort((a, b) => b.priority - a.priority)) {
    const node = s('text', { class: `${item.cls} aaj-c-label` }, item.text);
    svg.insertBefore(node, before);
    const length = node.getComputedTextLength() || item.text.length * 7.4;
    const spot = item.candidates.find(([px, py, anchor]) => {
      const left = anchor === 'start' ? px : anchor === 'end' ? px - length : px - length / 2;
      const rect = [left - 3, py - 12, left + length + 3, py + 4];
      return rect[0] >= -3 && rect[2] <= width + 3 && rect[1] >= -2 && rect[3] <= bottom + 2
        && !taken.some(([x0, y0, x1, y1]) => rect[0] < x1 && rect[2] > x0 && rect[1] < y1 && rect[3] > y0);
    });
    if (!spot) { node.remove(); continue; }
    const [px, py, anchor] = spot;
    node.setAttribute('x', px.toFixed(1));
    node.setAttribute('y', py.toFixed(1));
    node.setAttribute('text-anchor', anchor);
    const left = anchor === 'start' ? px : anchor === 'end' ? px - length : px - length / 2;
    taken.push([left - 3, py - 12, left + length + 3, py + 4]);
  }
}
