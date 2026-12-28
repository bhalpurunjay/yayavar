// One altitude panorama of the winter seats: every shrine at its true height, ordered west to east,
// with the way down to where its deity is worshipped through winter. In summer the deity is up at
// the shrine; choosing a column tells its story.
import { h, s, hash, rng } from '../lok/dom.js';
import { metres } from './shrines.js';
import { devaLang } from './strings.js';
import { TAGS } from '../lok/strings.js';

const finite = (v) => typeof v === 'number' && Number.isFinite(v);

export function winterPanorama(ctx, { UI, art, seasons, places, month, snowline, chosen, onChoose }) {
  const t = (v) => ctx.t(v);
  const all = (seasons?.winterSeats || []).filter((seat) => places.has(seat.shrine));
  const winter = all.filter((seat) => seat.months?.includes(month));
  // Without the data, or between seasons, say nothing rather than claim the doors are open.
  if (!all.length || (!winter.length && !UI.summerMonths?.includes(month))) return h('div');
  const seats = (winter.length ? winter : all)
    .map((seat) => ({ ...seat, high: places.get(seat.shrine), low: places.get(seat.seatPlace) }))
    .sort((a, b) => (a.high.lon ?? 0) - (b.high.lon ?? 0));
  const measured = seats.filter((seat) => finite(seat.high.alt) && finite(seat.low?.alt));
  const name = (place) => (ctx.lang() === 'hi' ? place?.name?.hi : place?.name?.en) || '';
  const other = (place) => (ctx.lang() === 'hi' ? place?.name?.en : place?.name?.hi) || '';
  let selected = seats.find((seat) => seat.shrine === chosen) || seats.find((seat) => seat.shrine === 'kedarnath') || seats[0];

  const detail = h('div', { class: 'aaj-pano-detail', 'aria-live': 'polite' });
  const buttons = new Map();
  const paths = new Map();

  function show(seat) {
    selected = seat;
    for (const [id, button] of buttons) button.setAttribute('aria-pressed', String(id === seat.shrine));
    for (const [id, path] of paths) path.classList.toggle('on', id === seat.shrine);
    const target = seat.seatPlace && places.has(seat.seatPlace) && winter.length ? seat.seatPlace : seat.shrine;
    const where = [t(seat.seat), seat.low ? metres(seat.low.alt) : ''].filter(Boolean).join(' · ');
    detail.replaceChildren(
      h('div', { class: 'aaj-pano-name' },
        h('h3', {}, name(seat.high), other(seat.high) && other(seat.high) !== name(seat.high) ? h('small', { lang: devaLang(other(seat.high)) }, other(seat.high)) : null),
        h('p', { class: 'aaj-seat-name' }, h('span', { 'aria-hidden': 'true' }, '↓ '), winter.length ? where : t(UI.wintersAt).replace('{p}', where))),
      h('p', { class: 'aaj-seat-text' }, t(seat.text)),
      h('div', { class: 'aaj-seat-foot' },
        TAGS[seat.tag] ? h('span', { class: `tag tag-${seat.tag}` }, t(TAGS[seat.tag])) : h('span'),
        h('button', { type: 'button', class: 'aaj-link', on: { click: () => ctx.navigate('yatra', { place: target }) } }, `${t(UI.openInYatra)} →`)),
    );
  }

  let chart = null;
  if (measured.length) {
    const heights = measured.flatMap((seat) => [seat.high.alt, seat.low.alt]);
    const floor = Math.floor((Math.min(...heights) - 250) / 500) * 500;
    const ceil = Math.ceil((Math.max(...heights) + 450) / 500) * 500;
    const top = (alt) => 4 + (1 - (alt - floor) / (ceil - floor)) * 82; // per cent of the height
    const n = measured.length;
    const x = (i) => ((i + 0.5) / n) * 1000;
    const y = (alt) => top(alt) * 4; // the drawing is 1000 x 400
    const random = rng(hash('panorama'));

    // Broken lines by midpoint displacement, so the ridges read as rock rather than a zigzag.
    const jag = (points, depth, rough) => {
      let line = points;
      for (let d = 0; d < depth; d++) {
        line = line.flatMap(([px, py], i) => {
          if (i === line.length - 1) return [[px, py]];
          const [qx, qy] = line[i + 1];
          return [[px, py], [(px + qx) / 2, (py + qy) / 2 + (random() - 0.5) * (qx - px) * rough]];
        });
      }
      return line;
    };
    const trace = (line) => line.map(([px, py], i) => `${i ? 'L' : 'M'}${px.toFixed(1)} ${py.toFixed(1)}`).join('');
    const solid = (line) => `${trace(line)}L1000 400L0 400Z`;
    const span = ceil - floor;

    // a far range for depth, then the near one rising to a peak above every shrine
    const far = jag([[0, y(floor + span * 0.6)], ...measured.flatMap((seat, i) => [
      [x(i) - 320 / n, y(floor + span * (0.52 + random() * 0.14))], [x(i) + 260 / n, y(floor + span * (0.66 + random() * 0.16))]]),
    [1000, y(floor + span * 0.55)]], 4, 0.35);
    const ridge = [[0, y(floor + span * 0.45)]];
    const peaks = measured.map((seat, i) => {
      const crest = y(seat.high.alt + 170 + random() * 90);
      ridge.push([x(i) - 420 / n, y(seat.high.alt - 520 - random() * 200)], [x(i) - 150 / n, crest + 26], [x(i), crest], [x(i) + 190 / n, crest + 52]);
      return [x(i), crest];
    });
    ridge.push([1000, y(floor + span * 0.55)]);
    const near = jag(ridge, 4, 0.22);
    // the shaded flank of each peak, just under its eastern crest
    const flanks = peaks.map(([px, py]) => {
      const side = near.filter(([qx]) => qx >= px && qx <= px + 300 / n);
      const [ex, ey] = side.at(-1) || [px + 200 / n, py + 50];
      return `${trace([[px, py], ...side])}L${ex - 60 / n} ${ey + 26}L${px + 60 / n} ${py + 70}L${px + 50 / n} ${py + 34}Z`;
    }).join('');
    const snowy = finite(snowline) && snowline < ceil;
    const snowEdge = snowy ? jag([[0, y(snowline)], ...measured.map((seat, i) => [x(i) - 60 / n, y(snowline) + (random() - 0.5) * 30]), [1000, y(snowline)]], 5, 0.7) : [];

    const fill = (id, from, to, stops) => s('linearGradient', { id, x1: 0, y1: from, x2: 0, y2: to, gradientUnits: 'userSpaceOnUse' },
      stops.map(([offset, color, opacity = 1]) => s('stop', { offset, 'stop-color': color, 'stop-opacity': opacity })));
    const svg = s('svg', { viewBox: '0 0 1000 400', preserveAspectRatio: 'none', class: 'aaj-pano-svg', 'aria-hidden': 'true' },
      s('defs', {},
        fill('aaj-ridge', 0, 400, [[0, '#56679c'], [0.55, '#2b3560'], [1, '#111733']]),
        fill('aaj-far', 0, 400, [[0, '#46538a'], [1, '#1c2450']]),
        snowy ? [
          fill('aaj-snowfall', 0, y(snowline), [[0, '#dfe8ff', 0.14], [1, '#dfe8ff', 0.03]]),
          fill('aaj-snowcap', 0, y(snowline) + 20, [[0, '#f7f9ff'], [1, '#9eaedb']]),
          s('clipPath', { id: 'aaj-snowline' }, s('path', { d: `M0 0H1000V${y(snowline)}${trace(snowEdge.slice().reverse()).replace('M', 'L')}Z` })),
        ] : null),
      snowy ? s('rect', { x: 0, y: 0, width: 1000, height: y(snowline), fill: 'url(#aaj-snowfall)' }) : null,
      s('path', { d: solid(far), fill: 'url(#aaj-far)', opacity: 0.7 }),
      s('path', { d: solid(near), fill: 'url(#aaj-ridge)' }),
      snowy ? s('path', { d: solid(near), fill: 'url(#aaj-snowcap)', 'clip-path': 'url(#aaj-snowline)', opacity: 0.8 }) : null,
      s('path', { d: flanks, fill: '#0b1030', opacity: 0.28 }),
      s('path', { d: trace(near), class: 'aaj-pano-crest' }),
      art.valley ? s('path', { d: art.valley(random), class: 'aaj-pano-valley' }) : null,
    );
    const grid = [];
    for (let alt = floor + 500; alt < ceil; alt += 500) {
      svg.append(s('line', { x1: 0, x2: 1000, y1: y(alt), y2: y(alt), class: 'aaj-pano-grid' }));
      grid.push(h('span', { class: 'aaj-pano-scale', vars: { '--y': `${top(alt)}%` } }, metres(alt)));
    }
    measured.forEach((seat, i) => {
      const cx = x(i);
      const hy = y(seat.high.alt);
      const ly = y(seat.low.alt);
      const sway = 260 / n;
      const path = s('path', {
        d: `M${cx} ${hy}C${cx - sway} ${hy + (ly - hy) * 0.3} ${cx + sway} ${hy + (ly - hy) * 0.65} ${cx} ${ly}`,
        class: `aaj-pano-way${winter.length ? ' down' : ''}`,
      });
      paths.set(seat.shrine, path);
      svg.append(path);
    });

    // the deity is where the lamp burns: down at the seat in winter, up at the shrine in summer
    const mark = (level, kind, lit) => {
      const icon = art.seatMark?.(kind);
      return h('span', { class: `aaj-pano-${icon ? 'mark' : 'dot'} ${level}${lit ? ' lit' : ''}`, 'aria-hidden': 'true' }, icon);
    };
    const columns = measured.map((seat, i) => {
      const button = h('button', {
        type: 'button', class: 'aaj-pano-col', 'aria-pressed': 'false',
        vars: { '--x': `${(i / n) * 100}%`, '--w': `${100 / n}%`, '--high': `${top(seat.high.alt)}%`, '--low': `${top(seat.low.alt)}%` },
        on: { click: () => { show(seat); onChoose(seat.shrine); } },
      },
      h('span', { class: 'aaj-pano-peak' }, h('b', {}, name(seat.high)), h('small', {}, metres(seat.high.alt))),
      mark('high', 'shrine', !winter.length),
      mark('low', 'seat', Boolean(winter.length)),
      h('span', { class: 'aaj-pano-seat' }, h('b', {}, name(seat.low)), h('small', {}, metres(seat.low.alt))));
      buttons.set(seat.shrine, button);
      return button;
    });
    const plot = h('div', { class: 'aaj-pano-plot', role: 'group', 'aria-label': t(winter.length ? UI.winterTitle : UI.summerTitle) },
      grid, h('div', { class: 'aaj-pano-area' }, svg, columns));
    plot.addEventListener('keydown', (event) => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
      if (!step) return;
      const at = columns.indexOf(document.activeElement);
      if (at < 0) return;
      event.preventDefault();
      const next = columns[(at + step + columns.length) % columns.length];
      next.focus();
      next.click();
    });
    chart = h('div', { class: 'aaj-pano' }, plot);
    plot.style.setProperty('--n', n);
    // Where the panorama scrolls (narrow screens), it opens on the chosen seat.
    if ('ResizeObserver' in window) {
      new ResizeObserver((_, observer) => {
        const button = buttons.get(selected.shrine);
        if (!chart.clientWidth || !button) return;
        observer.disconnect();
        chart.scrollLeft = button.parentElement.offsetLeft + button.offsetLeft - (chart.clientWidth - button.offsetWidth) / 2;
      }).observe(chart);
    }
  }

  if (selected) show(measured.length && !measured.includes(selected) ? measured[0] : selected);
  return h('section', { class: 'aaj-section aaj-winter' },
    h('header', { class: 'aaj-section-head' }, h('div', {},
      h('h2', { class: 'aaj-h2' }, t(winter.length ? UI.winterTitle : UI.summerTitle)),
      h('p', { class: 'aaj-lead' }, t(winter.length ? UI.winterLead : UI.summerLead)))),
    chart,
    detail);
}
