// The Sun's and Moon's altitude through the day: sunrise, sunset, brahma muhurta and "now".
import { s } from '../lok/dom.js';
import { istMidnight } from './panchang.js';

const DAY = 864e5;

export function drawCycle(box, { day, series, now, labels, time }) {
  const width = Math.max(320, box.clientWidth);
  const height = Math.max(96, box.clientHeight);
  const horizon = height * 0.62;
  const top = 22;
  const highest = Math.max(45, ...series.map((p) => Math.max(p.sun, p.moon)));
  const up = (horizon - top) / highest;
  const down = (height - horizon - 26) / 90;
  const start = istMidnight(day.civil).getTime();
  const x = (t) => ((t - start) / DAY) * width;
  const y = (alt) => (alt >= 0 ? horizon - alt * up : horizon - alt * down);
  const line = (key) => series.map((p, i) => `${i ? 'L' : 'M'}${x(p.t.getTime()).toFixed(1)} ${y(p[key]).toFixed(1)}`).join('');

  const svg = s('svg', { width, height, viewBox: `0 0 ${width} ${height}`, class: 'aaj-cycle-svg', role: 'img', 'aria-label': labels.title });
  svg.append(s('defs', {},
    s('linearGradient', { id: 'aaj-sunfill', x1: 0, y1: 0, x2: 0, y2: 1 },
      s('stop', { offset: 0, 'stop-color': '#f6c15b', 'stop-opacity': 0.42 }),
      s('stop', { offset: 1, 'stop-color': '#f28a1f', 'stop-opacity': 0.02 })),
    s('clipPath', { id: 'aaj-above' }, s('rect', { x: 0, y: 0, width, height: horizon })),
    s('clipPath', { id: 'aaj-below' }, s('rect', { x: 0, y: horizon, width, height: height - horizon })),
  ));

  const span = (from, to, cls) => svg.append(s('rect', { x: x(from), y: top - 8, width: Math.max(0, x(to) - x(from)), height: height - top - 14, class: cls }));
  span(start, day.sunrise.getTime(), 'aaj-c-night');
  span(day.sunset.getTime(), start + DAY, 'aaj-c-night');
  span(day.brahma[0].getTime(), day.brahma[1].getTime(), 'aaj-c-brahma');
  // Right-aligned to the band, so it never runs into the "now" label just after sunrise.
  svg.append(s('text', { x: x(day.brahma[1].getTime()) - 3, y: top + 2, class: 'aaj-c-brahma-text', 'text-anchor': 'end' }, labels.brahma));

  for (let hour = 0; hour <= 24; hour += 3) {
    const hx = (hour / 24) * width;
    svg.append(s('line', { x1: hx, x2: hx, y1: height - 16, y2: height - 11, class: 'aaj-c-tick' }));
    svg.append(s('text', {
      x: hx, y: height - 1, class: 'aaj-c-hour', 'text-anchor': hour === 0 ? 'start' : hour === 24 ? 'end' : 'middle',
    }, String(hour % 24).padStart(2, '0')));
  }
  svg.append(s('line', { x1: 0, x2: width, y1: horizon, y2: horizon, class: 'aaj-c-horizon' }));

  svg.append(s('path', { d: `${line('sun')}L${width} ${horizon}L0 ${horizon}Z`, fill: 'url(#aaj-sunfill)', 'clip-path': 'url(#aaj-above)' }));
  svg.append(s('path', { d: line('sun'), class: 'aaj-c-sun', 'clip-path': 'url(#aaj-above)' }));
  svg.append(s('path', { d: line('sun'), class: 'aaj-c-sun below', 'clip-path': 'url(#aaj-below)' }));
  svg.append(s('path', { d: line('moon'), class: 'aaj-c-moon' }));

  const marker = (when, text, kind, dy) => {
    if (!when) return;
    const mx = x(when.getTime());
    if (mx < 0 || mx > width) return;
    const anchor = mx < 60 ? 'start' : mx > width - 60 ? 'end' : 'middle';
    svg.append(s('circle', { cx: mx, cy: horizon, r: 3.4, class: `aaj-c-dot ${kind}` }));
    svg.append(s('text', { x: mx, y: horizon + dy, class: `aaj-c-mark ${kind}`, 'text-anchor': anchor }, `${text} ${time(when)}`));
  };
  marker(day.sunrise, '↑', 'sun', 18);
  marker(day.sunset, '↓', 'sun', 18);
  const within = (when) => when && when.getTime() >= start && when.getTime() < start + DAY;
  marker(within(day.moonrise) ? day.moonrise : null, '☾↑', 'moon', -9);
  marker(within(day.moonset) ? day.moonset : null, '☾↓', 'moon', -9);

  const at = (when, key) => {
    const position = ((when.getTime() - start) / DAY) * (series.length - 1);
    const i = Math.min(series.length - 2, Math.max(0, Math.floor(position)));
    return series[i][key] + (series[i + 1][key] - series[i][key]) * (position - i);
  };
  const nx = x(now.getTime());
  if (nx >= 0 && nx <= width) {
    svg.append(s('line', { x1: nx, x2: nx, y1: top - 8, y2: height - 16, class: 'aaj-c-now' }));
    svg.append(s('text', { x: nx > width - 110 ? nx - 6 : nx + 6, y: top + 2, class: 'aaj-c-now-text', 'text-anchor': nx > width - 110 ? 'end' : 'start' }, `${labels.now} ${time(now)}`));
    svg.append(s('circle', { cx: nx, cy: y(at(now, 'moon')), r: 6, class: 'aaj-c-moon-now' }));
    svg.append(s('circle', { cx: nx, cy: y(at(now, 'sun')), r: 15, class: 'aaj-c-sun-halo' }));
    svg.append(s('circle', { cx: nx, cy: y(at(now, 'sun')), r: 7, class: 'aaj-c-sun-now' }));
  }

  // Touch or point anywhere on the chart to travel through the day.
  const line2 = s('line', { y1: top - 8, y2: height - 16, class: 'aaj-c-scrub-line' });
  const sunDot = s('circle', { r: 5, class: 'aaj-c-sun-now' });
  const moonDot = s('circle', { r: 4, class: 'aaj-c-moon-now' });
  const readout = s('text', { y: top - 12, class: 'aaj-c-scrub-text' });
  const scrub = s('g', { class: 'aaj-c-scrub', visibility: 'hidden' }, line2, moonDot, sunDot, readout);
  svg.append(scrub);
  let hide = 0;
  const show = (event) => {
    clearTimeout(hide);
    const rect = svg.getBoundingClientRect();
    const px = Math.min(width - 0.5, Math.max(0, ((event.clientX - rect.left) / rect.width) * width));
    const when = new Date(start + (px / width) * DAY);
    line2.setAttribute('x1', px);
    line2.setAttribute('x2', px);
    for (const [dot, key] of [[sunDot, 'sun'], [moonDot, 'moon']]) {
      dot.setAttribute('cx', px);
      dot.setAttribute('cy', y(at(when, key)));
    }
    const degrees = (key) => `${Math.round(at(when, key)) || 0}°`;
    readout.textContent = `${time(when)} · ${labels.sun} ${degrees('sun')} · ${labels.moon} ${degrees('moon')}`;
    readout.setAttribute('x', Math.min(width - 6, Math.max(6, px)));
    readout.setAttribute('text-anchor', px < width * 0.22 ? 'start' : px > width * 0.78 ? 'end' : 'middle');
    scrub.setAttribute('visibility', 'visible');
  };
  const leave = (delay) => { hide = setTimeout(() => scrub.setAttribute('visibility', 'hidden'), delay); };
  svg.addEventListener('pointerdown', show);
  svg.addEventListener('pointermove', show);
  svg.addEventListener('pointerup', (event) => { if (event.pointerType !== 'mouse') leave(2400); });
  svg.addEventListener('pointerleave', (event) => leave(event.pointerType === 'mouse' ? 0 : 2400));
  box.replaceChildren(svg);
}
