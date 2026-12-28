// Himalaya motifs for the Yatra view: the loading ridge line, the overview button and a horizon painting.
export { ground } from './yatra-ground.js';

export const overviewGlyph = '⛰';
export const darshanGlyph = '🪔';

const svg = (tag, attrs) => {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
};

export function loadingMark() {
  const root = svg('svg', { viewBox: '0 0 240 90', 'aria-hidden': 'true' });
  for (const d of [
    'M4 78 L46 40 L62 52 L96 14 L112 34 L124 26 L158 62 L176 46 L206 66 L236 56',
    'M4 86 L38 66 L70 78 L104 52 L140 82 L170 68 L200 80 L236 72',
  ]) root.append(svg('path', { d }));
  return root;
}

const SKIES = {
  brahma: ['#141a3a', '#4a3a6a', '#d88a7a'], dawn: ['#33508c', '#e59a7a', '#ffd7a0'], day: ['#2f62a8', '#7fb0de', '#dcecf5'],
  dusk: ['#2a2f62', '#b0607a', '#f4a35c'], night: ['#04060f', '#0d1433', '#27335c'],
};
const RIDGES = { brahma: ['#5b5078', '#342f55', '#161531'], dawn: ['#8a7390', '#4c4466', '#1f1f38'], day: ['#8ba6c4', '#4f6e86', '#223a3c'],
  dusk: ['#7d5576', '#452e52', '#1d1830'], night: ['#1d2648', '#121935', '#080c1e'] };

/** A layered horizon painting computed from the elevation data around a place, looking along `yaw`. */
export function skyline(terrain, x, z, yaw, band, snowline = 4200) {
  const W = 400, H = 220, columns = 180, fov = 2.0;
  const h0 = terrain.heightAt(x, z) + 40;
  const layers = [[0.6, 6], [6, 18], [18, 75]];
  const angles = layers.map(() => new Float32Array(columns).fill(-0.2));
  const tops = layers.map(() => new Float32Array(columns));
  for (let c = 0; c < columns; c++) {
    const a = yaw + (c / (columns - 1) - 0.5) * fov;
    const dx = Math.sin(a), dz = -Math.cos(a);
    for (let l = 0; l < layers.length; l++) {
      for (let r = layers[l][0]; r <= layers[l][1]; r += Math.max(0.15, r * 0.04)) {
        const h = terrain.heightAt(x + dx * r, z + dz * r);
        const angle = (h - h0 - (r * r) / 12.7) / (r * 1000);
        if (angle > angles[l][c]) {
          angles[l][c] = angle;
          tops[l][c] = h;
        }
      }
    }
  }
  const all = angles.flatMap((a) => [...a]);
  const top = Math.max(0.06, ...all), low = Math.min(0, ...angles[2]);
  // Keep vertical exaggeration modest so summits stay summits, not needles.
  const scale = Math.min((H * 0.56) / (top - low), 420);
  const y = (a) => Math.min(H - 8, H * 0.76 - (a - low) * scale);
  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'xMidYMid slice', class: 'yt-skyline', role: 'img' });
  const id = `sky-${Math.random().toString(36).slice(2, 8)}`;
  const linear = (name, colors) => {
    const gradient = svg('linearGradient', { id: `${id}-${name}`, x1: 0, y1: 0, x2: 0, y2: 1 });
    colors.forEach(([offset, color, opacity = 1]) => gradient.append(svg('stop', { offset, 'stop-color': color, 'stop-opacity': opacity })));
    return gradient;
  };
  const sky = SKIES[band] || SKIES.day;
  const defs = svg('defs', {});
  defs.append(linear('sky', [[0, sky[0]], [0.55, sky[1]], [1, sky[2]]]), linear('haze', [[0, sky[2], 0], [1, sky[2], 0.55]]));
  root.append(defs, svg('rect', { width: W, height: H, fill: `url(#${id}-sky)` }));
  const hash = (i) => ((Math.sin(i * 127.1) * 43758.5453) % 1 + 1) % 1;
  const wave = (t) => {
    const i = Math.floor(t), f = (t - i) * (t - i) * (3 - 2 * (t - i));
    return hash(i) * (1 - f) + hash(i + 1) * f;
  };
  if (band === 'night' || band === 'brahma') {
    for (let i = 0; i < 70; i++) {
      root.append(svg('circle', { cx: hash(i + 1) * W, cy: hash(i + 101) * H * 0.5, r: 0.3 + hash(i + 7) * 0.8, fill: '#e8eeff', opacity: 0.3 + hash(i + 3) * 0.6 }));
    }
    root.append(svg('circle', { cx: W * 0.8, cy: H * 0.2, r: 9, fill: '#e9edf8', opacity: 0.9 }));
  } else if (band !== 'day') {
    root.append(svg('circle', { cx: W * 0.72, cy: H * 0.34, r: 12, fill: '#ffe2ad', opacity: 0.85 }));
  }
  const px = (c) => (c / (columns - 1)) * W;
  const colors = RIDGES[band] || RIDGES.day;
  const snowFill = { night: '#8b98c4', brahma: '#a79ccc', dawn: '#f6cfc4', dusk: '#efc2b0', day: '#f4f7fb' }[band] || '#f4f7fb';
  [2, 1, 0].forEach((l, k) => {
    let d = `M0 ${H}`;
    for (let c = 0; c < columns; c++) d += ` L${px(c).toFixed(1)} ${y(angles[l][c]).toFixed(1)}`;
    root.append(svg('path', { d: `${d} L${W} ${H} Z`, fill: colors[k] }));
    // Snow caps on whatever stands above the seasonal snowline.
    let cap = '', run = [];
    const flush = () => {
      if (run.length > 2) {
        const up = run.map((c) => `${px(c).toFixed(1)} ${y(angles[l][c]).toFixed(1)}`);
        const down = [...run].reverse().map((c) => {
          const edge = 0.35 + 0.8 * wave(c / 9 + l * 31) + 0.35 * wave(c / 3 + l * 7);
          const depth = Math.min(1, (tops[l][c] - snowline) / 900) * (l === 2 ? 13 : 19) * edge;
          return `${px(c).toFixed(1)} ${(y(angles[l][c]) + Math.max(0.5, depth)).toFixed(1)}`;
        });
        cap += `M${up.join(' L')} L${down.join(' L')} Z `;
      }
      run = [];
    };
    for (let c = 0; c < columns; c++) {
      if (tops[l][c] > snowline) run.push(c);
      else flush();
    }
    flush();
    if (cap) root.append(svg('path', { d: cap, fill: snowFill, opacity: l === 2 ? 0.75 : 0.92 }));
    if (l > 0) root.append(svg('rect', { y: H * 0.45, width: W, height: H * 0.55, fill: `url(#${id}-haze)`, opacity: l === 2 ? 1 : 0.6 }));
  });
  return root;
}
