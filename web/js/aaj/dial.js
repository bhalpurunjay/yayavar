// The tithi ring around the moon: thirty labelled nights, the part of the month already passed in gold
// and one round thumb. Turning it (by hand or arrow keys) visits other nights.
import { h, s } from '../lok/dom.js';

const RAD = Math.PI / 180;
const R = 96; // ring radius in the 264-unit viewBox
// Clockwise from the top: the new moon below, the full moon above, the waxing half on the right.
const angleOf = (elongation) => 180 - elongation;
const point = (deg, r) => [+(Math.sin(deg * RAD) * r).toFixed(2), +(-Math.cos(deg * RAD) * r).toFixed(2)];

export function createDial({ moon, canTurn, onTurn, onRelease, step }) {
  const holder = h('div', { class: 'aaj-dial-holder', 'aria-hidden': 'true' });
  // Touch targets along the ring with touch-action: none, so turning it never scrolls the page. Small
  // separate circles (not one clipped ring) keep WebKit's touch regions off the moon itself.
  const hit = h('div', { class: 'aaj-ring-hit', 'aria-hidden': 'true' }, Array.from({ length: 30 }, (_, i) => {
    const [x, y] = point(186 - 12 * (i + 1), (R / 264) * 100);
    const dot = h('i');
    dot.style.left = `${50 + x}%`;
    dot.style.top = `${50 + y}%`;
    return dot;
  }));
  const stage = h('div', { class: 'aaj-moon-stage', role: 'slider', tabindex: '0', 'aria-valuemin': '1', 'aria-valuemax': '30' }, holder, moon, hit);

  function nightAt(event, anywhere) {
    const box = stage.getBoundingClientRect();
    const dx = event.clientX - box.left - box.width / 2;
    const dy = event.clientY - box.top - box.height / 2;
    const radius = Math.hypot(dx, dy) / (box.width / 2);
    if (!anywhere && (radius < 0.62 || radius > 1)) return 0;
    const elongation = (540 - (Math.atan2(dx, -dy) / RAD)) % 360;
    return Math.floor(elongation / 12) + 1;
  }
  let turning = false;
  stage.addEventListener('pointerdown', (event) => {
    const n = nightAt(event, false);
    if (!n || !canTurn()) return;
    turning = true;
    stage.setPointerCapture?.(event.pointerId);
    onTurn(n);
  });
  stage.addEventListener('pointermove', (event) => {
    if (turning) onTurn(nightAt(event, true));
  });
  const release = () => { turning = false; };
  stage.addEventListener('pointerup', release);
  stage.addEventListener('pointercancel', release);
  stage.addEventListener('keydown', (event) => {
    const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[event.key];
    if (by && canTurn()) {
      event.preventDefault();
      step(by);
    } else if (event.key === 'Home' || event.key === 'Escape') {
      event.preventDefault();
      onRelease();
    }
  });

  /**
   * `elongation` places the thumb; `words` carries the labels and digits of the language.
   * @param {number} elongation
   * @param {{ previewing?: boolean, words: any }} options
   */
  function render(elongation, { previewing, words }) {
    const tonight = Math.floor(elongation / 12) % 30 + 1;
    const svg = s('svg', { viewBox: '-132 -132 264 264', class: `aaj-dial${previewing ? ' previewing' : ''}` });
    svg.append(s('circle', { r: R, class: 'track' }));
    for (let i = 0; i < 30; i++) {
      const [x1, y1] = point(180 - 12 * i, i % 15 ? R - 3 : R - 6);
      const [x2, y2] = point(180 - 12 * i, i % 15 ? R + 3 : R + 6);
      svg.append(s('line', { x1, y1, x2, y2, class: 'tick' }));
    }
    const thumb = angleOf(elongation);
    if (elongation > 0.5) {
      const [x0, y0] = point(180, R);
      const [x1, y1] = point(thumb, R);
      svg.append(s('path', { d: `M${x0} ${y0}A${R} ${R} 0 ${elongation > 180 ? 1 : 0} 0 ${x1} ${y1}`, class: 'elapsed' }));
    }
    const half = tonight <= 15;
    for (let n = 1; n <= 30; n++) {
      const [x, y] = point(186 - 12 * n, 111);
      const state = n === tonight ? ' on' : (n <= 15) === half && n < tonight ? ' past' : '';
      if (n % 15 === 0) {
        svg.append(s('circle', { cx: x, cy: y, r: 4, class: `${n === 15 ? 'full' : 'new'}${state}` }));
      } else {
        svg.append(s('text', { x, y, class: `night${state}`, 'text-anchor': 'middle', 'dominant-baseline': 'central' }, words.digits(n > 15 ? n - 15 : n)));
      }
    }
    svg.append(s('text', { x: 0, y: -122, class: 'name', 'text-anchor': 'middle' }, words.purnima));
    svg.append(s('text', { x: 0, y: 129, class: 'name', 'text-anchor': 'middle' }, words.amavasya));
    const [cx, cy] = point(thumb, R);
    svg.append(s('circle', { cx, cy, r: 7, class: 'thumb' }));
    holder.replaceChildren(svg);
  }

  function describe(n, text, hint) {
    stage.setAttribute('aria-valuenow', String(n));
    stage.setAttribute('aria-valuetext', text);
    stage.setAttribute('aria-label', hint);
    stage.title = hint;
  }

  return { stage, render, describe };
}
