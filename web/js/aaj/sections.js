// The sections below the sky: tithi and season, winter seats, this month's customs and the portals.
import { h, s, mediaImage } from '../lok/dom.js';
import { patternArt, glyph } from '../lok/art.js';
import { UI, tithiName, PAKSHA, PAKSHA_HINT } from './strings.js';

const PORTAL_2027_UNTIL = Date.parse('2027-02-11T00:00:00+05:30'); // Basant Panchami 2027

const head = (title, lead, extra) => h('header', { class: 'aaj-section-head' },
  h('div', {}, h('h2', { class: 'aaj-h2' }, title), lead ? h('p', { class: 'aaj-lead' }, lead) : null), extra);

const bothNames = (ctx, name, fallback = '') => {
  const { en = fallback, hi = '' } = name || {};
  return ctx.lang() === 'hi' ? [hi || en, en] : [en, hi];
};

export function reflectSection(ctx, { seasons, verses, sunriseTithi, nowTithi, band, month, dayOfYear }) {
  const t = (v) => ctx.t(v);
  const note = (n) => seasons?.tithi?.[String(n)];
  const label = (n) => `${t(PAKSHA[n <= 15 ? 0 : 1])} ${t(tithiName(n))}`;
  const tithiBlock = (title, n) => h('div', { class: 'aaj-note' },
    h('p', { class: 'aaj-note-kicker' }, title),
    h('h3', {}, label(n)),
    h('p', {}, note(n) ? t(note(n)) : t({
      en: `No special observance is noted for this tithi. It is the ${t(PAKSHA_HINT[n <= 15 ? 0 : 1])}.`,
      hi: `इस तिथि का कोई विशेष व्रत-पर्व दर्ज नहीं है। अभी ${t(PAKSHA_HINT[n <= 15 ? 0 : 1])} है।`,
      hl: `Is tithi ka koi khaas vrat-tyohar darj nahi hai. Abhi ${t(PAKSHA_HINT[n <= 15 ? 0 : 1])} hai.`,
    })));
  const blocks = [tithiBlock(t(UI.todayTithi), sunriseTithi)];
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

  return h('section', { class: 'aaj-section aaj-reflect', 'aria-label': t(UI.reflect) },
    h('div', { class: 'aaj-notes' }, blocks), verseBlock);
}

/** A small picture of the deity's way down from the shrine to the village seat. */
function descent(highAlt, lowAlt) {
  const ratio = highAlt && lowAlt ? Math.min(0.9, lowAlt / highAlt) : 0.45;
  const endY = 30 + (1 - ratio) * 58;
  const svg = s('svg', { viewBox: '0 0 300 110', class: 'aaj-descent', 'aria-hidden': 'true' });
  svg.append(
    s('path', { d: 'M0 98L40 56L52 66L74 30L100 66L112 58L150 98Z', class: 'aaj-peak' }),
    s('path', { d: 'M74 30l-9 13 6-2 4 6 4-6 6 3z', class: 'aaj-snowcap' }),
    s('path', { d: `M76 30C130 34 120 ${endY} 178 ${endY + 6}S216 ${endY + 2} 234 ${endY + 4}`, class: 'aaj-way' }),
    s('circle', { cx: 76, cy: 30, r: 4, class: 'aaj-way-start' }),
    s('g', { transform: `translate(234 ${endY - 16})`, class: 'aaj-village' },
      s('path', { d: 'M0 14L16 2l16 12M4 12v16h24V12M13 28v-8h6v8M34 18l10-7 10 7M37 17v11h14V17' })),
    s('path', { d: 'M0 98h300', class: 'aaj-ground' }),
  );
  return svg;
}

export function winterSection(ctx, { seasons, places, month }) {
  const t = (v) => ctx.t(v);
  const seats = (seasons?.winterSeats || []).filter((seat) => seat.months?.includes(month));
  // Without the data, or between seasons, say nothing rather than claim the doors are open.
  if (!seasons?.winterSeats || (!seats.length && (month < 5 || month > 10))) return h('div');
  const alt = (id) => places.get(id)?.alt;
  const metres = (v) => (v ? `${v.toLocaleString('en-IN')} m` : '');
  const cards = seats.map((seat) => {
    const [primary, secondary] = bothNames(ctx, places.get(seat.shrine)?.name, seat.shrine);
    const high = alt(seat.shrine);
    const low = seat.seatPlace ? alt(seat.seatPlace) : null;
    const target = seat.seatPlace && places.has(seat.seatPlace) ? seat.seatPlace : seat.shrine;
    return h('article', { class: 'aaj-seat' },
      h('div', { class: 'aaj-seat-art' }, descent(high, low),
        high ? h('span', { class: 'aaj-alt high' }, metres(high)) : null,
        low ? h('span', { class: 'aaj-alt low' }, metres(low)) : null),
      h('div', { class: 'aaj-seat-body' },
        h('h3', {}, primary, secondary && secondary !== primary ? h('small', {}, secondary) : null),
        h('p', { class: 'aaj-seat-name' }, h('span', { 'aria-hidden': 'true' }, '↓ '), t(seat.seat)),
        h('p', { class: 'aaj-seat-text' }, t(seat.text)),
        h('div', { class: 'aaj-seat-foot' },
          seat.tag ? h('span', { class: `tag tag-${seat.tag}` }, t({ shastra: { en: 'Scripture', hi: 'शास्त्र', hl: 'Shastra' }, katha: { en: 'Legend', hi: 'कथा', hl: 'Katha' }, lok: { en: 'Local belief', hi: 'लोक-मान्यता', hl: 'Lok-manyata' }, itihas: { en: 'History', hi: 'इतिहास', hl: 'Itihas' } }[seat.tag])) : h('span'),
          h('button', { type: 'button', class: 'aaj-link', on: { click: () => ctx.navigate('yatra', { place: target }) } }, `${t(UI.openInYatra)} →`),
        ),
      ),
    );
  });
  return h('section', { class: 'aaj-section aaj-winter' },
    head(t(seats.length ? UI.winterTitle : UI.summerTitle), t(seats.length ? UI.winterLead : UI.summerLead)),
    seats.length ? h('div', { class: 'aaj-seats' }, cards) : null,
  );
}

export function customsSection(ctx, { customs, media, month }) {
  const t = (v) => ctx.t(v);
  const order = ['parv', 'devta', 'jagar', 'yatra', 'jeevan', 'tapas', 'katha'];
  const list = customs
    .filter((c) => c.months?.includes(month) && c.name)
    .sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group))
    .slice(0, 8);
  const card = (custom) => {
    const [primary, secondary] = bothNames(ctx, custom.name, custom.id);
    const fallback = () => patternArt(custom.group, custom.id);
    const photo = media.find((m) => custom.place && m.place === custom.place);
    return h('button', { type: 'button', class: 'aaj-custom', on: { click: () => ctx.navigate('lok', { custom: custom.id }) } },
      h('span', { class: 'aaj-custom-art' }, photo ? mediaImage(ctx, photo, fallback) : fallback()),
      h('span', { class: 'aaj-custom-text' },
        h('span', { class: 'aaj-custom-name' }, primary),
        secondary && secondary !== primary ? h('span', { class: 'aaj-custom-alt' }, secondary) : null,
        h('span', { class: 'aaj-custom-when' }, t(custom.when) || t(custom.region))),
    );
  };
  const all = h('button', { type: 'button', class: 'chip', on: { click: () => ctx.navigate('lok') } }, glyph('katha'), `${t(UI.seeAll)} →`);
  return h('section', { class: 'aaj-section aaj-customs' },
    head(t(UI.customsTitle), t(list.length ? UI.customsLead : UI.customsMissing), all),
    h('div', { class: 'aaj-custom-grid' }, list.map(card)));
}

export function portalsSection(ctx) {
  const t = (v) => ctx.t(v);
  const link = (label, href, hint) => h('a', { class: 'aaj-portal', href }, h('span', {}, t(label)), h('small', {}, `${hint} ↗`));
  return h('section', { class: 'aaj-section aaj-portals' },
    head(t(UI.portalsTitle), t(ctx.now().getTime() < PORTAL_2027_UNTIL ? UI.portalsNote : UI.portalsNoteLater)),
    h('div', { class: 'aaj-portal-row' },
      link(UI.portalUk, 'https://registrationandtouristcare.uk.gov.in/', 'registrationandtouristcare.uk.gov.in'),
      link(UI.portalBktc, 'https://badrinath-kedarnath.gov.in/', 'badrinath-kedarnath.gov.in'),
      link(UI.portalAmarnath, 'https://jksasb.nic.in/', 'jksasb.nic.in'),
      link(UI.portalKailash, 'https://kmy.gov.in/', 'kmy.gov.in'),
    ),
    h('p', { class: 'aaj-fine' }, t(UI.approxLong)),
  );
}
