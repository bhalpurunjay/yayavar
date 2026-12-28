// The sections below the sky: observances and season, this month's customs and the portals.
import { h, mediaImage } from '../lok/dom.js';
import { glyph } from '../lok/art.js';
import { tithiName, PAKSHA, devaLang } from './strings.js';

const head = (title, lead, extra) => h('header', { class: 'aaj-section-head' },
  h('div', {}, h('h2', { class: 'aaj-h2' }, title), lead ? h('p', { class: 'aaj-lead' }, lead) : null), extra);

const bothNames = (ctx, name, fallback = '') => {
  const { en = fallback, hi = '' } = name || {};
  return ctx.lang() === 'hi' ? [hi || en, en] : [en, hi];
};

export function reflectSection(ctx, { UI, seasons, verses, sunriseTithi, nowTithi, band, month, dayOfYear }) {
  const t = (v) => ctx.t(v);
  const note = (n) => seasons?.tithi?.[String(n)];
  const tithiBlock = (title, n) => h('div', { class: 'aaj-note' },
    h('p', { class: 'aaj-note-kicker' }, title),
    h('h3', {}, `${t(PAKSHA[n <= 15 ? 0 : 1])} ${t(tithiName(n))}`),
    h('p', {}, t(note(n))));
  // Only tithis with something to observe are written about; the date itself is shown above.
  const blocks = [];
  if (note(sunriseTithi)) blocks.push(tithiBlock(t(UI.todayTithi), sunriseTithi));
  if (nowTithi !== sunriseTithi && note(nowTithi)) blocks.push(tithiBlock(t(UI.nowTithi), nowTithi));

  const monthNote = seasons?.notes?.find?.((n) => n.months?.includes(month));
  if (monthNote) blocks.push(h('div', { class: 'aaj-note season' }, h('p', { class: 'aaj-note-kicker' }, t(UI.thisMonth)), h('p', { class: 'aaj-season-text' }, t(monthNote.text))));

  const sanskrit = verses.filter((v) => v.deva);
  const pool = sanskrit.filter((v) => v.moods?.includes(band));
  const choices = pool.length ? pool : sanskrit;
  const verse = choices.length ? choices[dayOfYear % choices.length] : null;
  const verseBlock = verse ? h('figure', { class: 'aaj-verse' },
    h('p', { class: 'aaj-note-kicker' }, t(UI.verse)),
    h('blockquote', { lang: 'sa' }, verse.deva.split('\n').map((line) => h('span', {}, line))),
    verse.roman ? h('p', { class: 'aaj-roman' }, verse.roman) : null,
    h('p', { class: 'aaj-meaning' }, t(verse.meaning)),
    h('figcaption', {}, verse.url ? h('a', { href: verse.url }, `${t(verse.source)} ↗`) : t(verse.source)),
  ) : null;

  return h('section', { class: `aaj-section aaj-reflect${blocks.length ? '' : ' solo'}`, 'aria-label': t(UI.reflect) },
    blocks.length ? h('div', { class: 'aaj-notes' }, blocks) : null, verseBlock);
}

export function customsSection(ctx, { UI, art, customs, media, month }) {
  const t = (v) => ctx.t(v);
  const order = ['parv', 'devta', 'jagar', 'yatra', 'jeevan', 'tapas', 'katha'];
  const list = customs
    .filter((c) => c.months?.includes(month) && c.name)
    .sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group))
    .slice(0, 8);
  const card = (custom) => {
    const [primary, secondary] = bothNames(ctx, custom.name, custom.id);
    const fallback = () => art.patternArt(custom.group, custom.id);
    const photo = media.find((m) => custom.place && m.place === custom.place);
    return h('button', { type: 'button', class: 'aaj-custom', on: { click: () => ctx.navigate('lok', { custom: custom.id }) } },
      h('span', { class: 'aaj-custom-art' }, photo ? mediaImage(ctx, photo, fallback) : fallback()),
      h('span', { class: 'aaj-custom-text' },
        h('span', { class: 'aaj-custom-name' }, primary),
        secondary && secondary !== primary ? h('span', { class: 'aaj-custom-alt', lang: devaLang(secondary) }, secondary) : null,
        h('span', { class: 'aaj-custom-when' }, t(custom.when) || t(custom.region))),
    );
  };
  const all = h('button', { type: 'button', class: 'chip', on: { click: () => ctx.navigate('lok') } }, glyph('katha'), `${t(UI.seeAll)} →`);
  return h('section', { class: 'aaj-section aaj-customs' },
    head(t(UI.customsTitle), t(list.length ? UI.customsLead : UI.customsMissing), all),
    h('div', { class: 'aaj-custom-grid' }, list.map(card)));
}

export function portalsSection(ctx, UI) {
  const t = (v) => ctx.t(v);
  const portals = (Array.isArray(UI.portals) ? UI.portals : []).filter((p) => /^https:\/\//.test(p?.url || ''));
  const note = ctx.now().getTime() < Date.parse(UI.portalsNoteUntil) ? UI.portalsNote : UI.portalsNoteLater;
  return h('section', { class: 'aaj-section aaj-portals' },
    portals.length ? [
      head(t(UI.portalsTitle), t(note)),
      h('div', { class: 'aaj-portal-row' }, portals.map((p) => h('a', { class: 'aaj-portal', href: p.url },
        h('span', {}, t(p.label)), h('small', {}, `${p.host || new URL(p.url).hostname} ↗`)))),
    ] : null,
    h('p', { class: 'aaj-fine' }, t(UI.approxLong)),
  );
}
