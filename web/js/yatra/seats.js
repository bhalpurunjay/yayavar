// Winter seats (the theme's seasons.json): which shrines are shut now, where their worship moves,
// and the small note shown while the palanquin is walked between the two.
import { el, tagChip } from './card.js';

/** Winter-seat entries with their places; `closed` when this month falls in the winter months. */
export function winterSeats(seasons, byId, month) {
  return (seasons?.winterSeats || [])
    .map((s) => ({ ...s, from: byId.get(s.shrine), to: byId.get(s.seatPlace), closed: !!s.months?.includes(month) }))
    .filter((s) => s.from);
}

export function createDoliNote(root, { ctx, tr, onStop }) {
  const route = el('p', { class: 'yt-doli-route' });
  const text = el('p', { class: 'yt-doli-text' });
  const stop = el('button', { type: 'button', class: 'yt-doli-stop', onclick: () => onStop() }, '×');
  const note = el('div', { class: 'yt-doli glass', role: 'status', hidden: true }, stop, route, text);
  root.append(note);
  let entry = null;

  function render() {
    if (!entry) return;
    const [a, b] = entry.closed ? [entry.from, entry.to] : [entry.to, entry.from];
    route.replaceChildren(el('b', { text: `${ctx.t(a.name)} → ${ctx.t(b.name)}` }), tagChip(tr, ctx.lang(), entry.tag || 'lok') ?? '');
    text.textContent = ctx.t(entry.text);
    stop.setAttribute('aria-label', tr('stopWalk'));
    stop.title = tr('stopWalk');
  }

  return {
    element: note,
    show(next) {
      entry = next;
      render();
      note.hidden = false;
    },
    hide() {
      entry = null;
      note.hidden = true;
    },
    refresh: render,
  };
}
