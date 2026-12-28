// HTML place labels projected over the relief, decluttered by importance and hidden behind ridges.
import { EXAG } from './geo.js';

// Minor places are named only near the camera, so the great shrines lead.
const TEXT_REACH = [Infinity, 1250, 135, 90];
const DOT_REACH = [Infinity, Infinity, 1100, 560];
const DEFAULT_KIND = { color: '#ffd08a', rank: 2, view: [21, 17], mark: 'dot', major: false };

/** Per-kind colour, label priority and camera framing, from the theme's map data ({ featured, kinds }). */
export function placeStyles(config = {}) {
  const featured = new Set(config.featured || []);
  const style = (p) => ({ ...DEFAULT_KIND, ...config.kinds?.[p.kind] });
  return { style, rank: (p) => (featured.has(p.id) ? 0 : style(p).rank) };
}

export function createLabels(layer, { styles, onSelect, onHover, onGrab }) {
  let items = [];
  let lang = 'en';
  let selected = null;
  let stops = [];
  let occlusionPhase = 0;
  let shut = { ids: new Set(), text: '' };

  function textFor(place) {
    const { en = '', hi = '' } = place.name || {};
    return lang === 'hi' ? [hi || en, en] : [en || hi, hi];
  }

  function fill(item) {
    const [a, b] = textFor(item.place);
    item.primary.textContent = a;
    item.secondary.textContent = b === a ? '' : b;
    for (const node of [item.primary, item.secondary]) {
      if (/[\u0900-\u097F]/.test(node.textContent)) node.lang = 'hi';
      else node.removeAttribute('lang');
    }
    item.shut.textContent = shut.ids.has(item.place.id) ? shut.text : '';
    item.el.setAttribute('aria-label', [a, b, item.shut.textContent].filter(Boolean).join(', '));
    const tag = item.place.tagline;
    item.tip.textContent = typeof tag === 'string' ? tag : tag?.[lang] ?? tag?.en ?? '';
    item.w = 0;
  }

  /** Shrines whose doors are shut for the season. */
  function setClosed(ids, text) {
    shut = { ids: new Set(ids), text };
    items.forEach(fill);
  }

  function setPlaces(places, terrain) {
    layer.replaceChildren();
    items = places.map((place) => {
      const [x, z] = terrain.proj.world(place.lat, place.lon);
      const style = styles.style(place);
      const el = document.createElement('button');
      el.type = 'button';
      el.className = `yt-label${style.major ? ' major' : ''}`;
      el.dataset.mark = style.mark;
      el.style.setProperty('--kind', style.color);
      el.tabIndex = -1;
      el.innerHTML = '<span class="yt-mark" aria-hidden="true"><i></i></span><span class="yt-name"><b></b><small></small><u></u><em></em></span>';
      const item = {
        place, x, z, y: 0, el,
        primary: el.querySelector('b'), secondary: el.querySelector('small'), tip: el.querySelector('em'),
        shut: el.querySelector('u'),
        mark: el.querySelector('.yt-mark i'),
        rank: styles.rank(place), state: '', w: 0, h: 0, side: 'right', occluded: false, sx: 0, sy: 0,
      };
      item.y = (terrain.heightAt(x, z) * EXAG) / 1000 + 0.12;
      // Pointer taps and drags go through the camera so a drag can start on a label; click covers the keyboard.
      el.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        onGrab?.(e, () => onSelect?.(place));
      });
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        if (e.detail === 0) onSelect?.(place);
      });
      el.addEventListener('pointerenter', () => onHover?.(place));
      el.addEventListener('pointerleave', () => onHover?.(null));
      el.addEventListener('focus', () => onHover?.(place));
      el.addEventListener('blur', () => onHover?.(null));
      fill(item);
      layer.append(el);
      return item;
    });
  }

  function setLang(next) {
    lang = next;
    items.forEach(fill);
  }

  /** Re-reads ground heights (after a close-up patch loads). */
  function reseat(terrain) {
    for (const item of items) item.y = (terrain.heightAt(item.x, item.z) * EXAG) / 1000 + 0.12;
  }

  function setSelected(id) {
    selected = id;
    for (const item of items) item.el.classList.toggle('selected', item.place.id === id);
  }

  function setStops(ids) {
    stops = ids || [];
    for (const item of items) {
      const n = stops.indexOf(item.place.id);
      item.el.classList.toggle('stop', n >= 0);
      item.el.classList.toggle('dim', stops.length > 0 && n < 0);
      item.mark.textContent = n >= 0 ? String(n + 1) : '';
    }
  }

  function measure(item) {
    const name = item.el.querySelector('.yt-name');
    item.w = name.offsetWidth || 90;
    item.h = name.offsetHeight || 30;
  }

  function occluded(item, camera, terrain) {
    const o = camera.pos;
    for (let i = 1; i < 20; i++) {
      const t = 0.04 + (i / 20) * 0.92;
      const x = o[0] + (item.x - o[0]) * t, z = o[2] + (item.z - o[2]) * t;
      const y = o[1] + (item.y - o[1]) * t;
      if ((terrain.heightAt(x, z) * EXAG) / 1000 > y + 0.12) return true;
    }
    return false;
  }

  function update(cam, frame, terrain, obstacles, width, height) {
    if (!frame) return;
    occlusionPhase = (occlusionPhase + 1) % 3;
    // In close views, far-off places would only crowd the horizon.
    const reach = Math.max(90, frame.viewDist * 6);
    const placed = [];
    const dots = [];
    const hit = (r) => placed.some((q) => r[0] < q[2] && r[2] > q[0] && r[1] < q[3] && r[3] > q[1]);
    const covered = (r) => obstacles.some((q) => r[0] < q.right && r[2] > q.left && r[1] < q.bottom && r[3] > q.top);
    const list = [];
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const p = cam.project(item.x, item.y, item.z);
      if (!p || p[0] < -20 || p[1] < 0 || p[0] > width + 20 || p[1] > height + 20) {
        item.visible = false;
        continue;
      }
      item.sx = p[0];
      item.sy = p[1];
      item.depth = p[2];
      item.visible = true;
      const stopIndex = stops.indexOf(item.place.id);
      item.tier = item.place.id === selected || stopIndex >= 0 ? 0 : Math.min(3, Math.round(item.rank));
      item.order = (item.place.id === selected ? -1000 : stopIndex >= 0 ? -500 + stopIndex * 0.01 : item.rank * 100)
        + Math.min(99, item.depth * 0.05) - (item.state === 'full' ? 0.5 : 0);
      if (i % 3 === occlusionPhase || item.state === '') item.occluded = occluded(item, frame, terrain);
      list.push(item);
    }
    list.sort((a, b) => a.order - b.order);

    // First pass: which places get a dot. Their dots are reserved before any name is placed.
    const shown = [];
    for (const item of list) {
      const important = item.place.id === selected;
      item.next = 'hidden';
      if ((item.occluded && !important) || item.depth >= Math.min(DOT_REACH[item.tier], important ? Infinity : reach * 1.6)) continue;
      const dot = [item.sx - 7, item.sy - 7, item.sx + 7, item.sy + 7];
      if (covered(dot) || dots.some((d) => Math.abs(d[0] - item.sx) < 10 && Math.abs(d[1] - item.sy) < 10)) continue;
      item.next = 'dot';
      dots.push([item.sx, item.sy, item]);
      shown.push(item);
    }
    const under = (r, own) => dots.filter(([x, y, item]) => item !== own && item.next !== 'hidden'
      && r[0] < x + 7 && r[2] > x - 7 && r[1] < y + 7 && r[3] > y - 7);

    for (const item of shown) {
      const dimmed = stops.length > 0 && !stops.includes(item.place.id);
      if (item.next === 'hidden' || item.depth >= Math.min(TEXT_REACH[item.tier], item.tier ? reach : Infinity) || dimmed) continue;
      if (!item.w) measure(item);
      const { w, h } = item;
      const options = {
        right: [item.sx + 13, item.sy - h / 2, item.sx + 13 + w, item.sy + h / 2],
        left: [item.sx - 13 - w, item.sy - h / 2, item.sx - 13, item.sy + h / 2],
        top: [item.sx - w / 2, item.sy - 13 - h, item.sx + w / 2, item.sy - 13],
      };
      // Prefer a side clear of every dot; otherwise take over the space of less important dots.
      for (const strict of [true, false]) {
        for (const key of [item.side, 'right', 'left', 'top']) {
          const r = options[key];
          if (hit(r) || covered(r) || r[0] < 4 || r[2] > width - 4) continue;
          const blockers = under(r, item);
          if (strict ? blockers.length : blockers.some(([, , other]) => other.tier <= item.tier || other.next === 'full')) continue;
          for (const [, , other] of blockers) other.next = 'hidden';
          item.next = 'full';
          item.nextSide = key;
          placed.push(r);
          break;
        }
        if (item.next === 'full') break;
      }
    }
    for (const item of items) {
      if (item.visible) apply(item, item.next, item.next === 'full' ? item.nextSide : item.side);
      else apply(item, 'hidden', item.side);
    }
  }

  function apply(item, state, side) {
    if (state !== 'hidden') item.el.style.transform = `translate3d(${item.sx.toFixed(1)}px, ${item.sy.toFixed(1)}px, 0)`;
    if (state !== item.state || side !== item.side) {
      item.el.dataset.state = state;
      item.el.dataset.side = side;
      item.el.tabIndex = state === 'hidden' ? -1 : 0;
      item.state = state;
      item.side = side;
    }
  }

  return {
    setPlaces,
    setLang,
    setClosed,
    reseat,
    setSelected,
    setStops,
    update,
    remeasure: () => items.forEach((i) => { i.w = 0; }),
    get items() { return items; },
  };
}
