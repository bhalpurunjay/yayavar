// Fixture themes for tools/mcp-parity.js, as path under web/themes → content (strings are written as is).
'use strict';

const long = `long:${'स'.repeat(2100)}.`;
const many = Array.from({ length: 65 }, (_, i) => `step ${i + 1}`);

const places = [
  {
    id: 'alpha',
    name: { en: 'Alpha Tal', hi: 'अल्फ़ा ताल' },
    region: { en: 'North valley', hi: 'उत्तर घाटी' },
    kind: 'lake',
    alt: 4200,
    tagline: { en: 'A still lake', hi: 'शांत ताल', hl: 'Shaant taal' },
    story: [
      { tag: 'katha', text: { en: "A sage's bowl", hi: 'ऋषि का पात्र' } },
      { tag: 'itihas', text: 'Surveyed in 1840.' },
      { tag: 'rumour', text: 'Unlabelled.' },
      'a bare line',
    ],
    practice: { en: many, hi: ['धीरे चलें'] },
    links: [{ name: 'Guide', alt: 'Mirror', url: 'https://example.org/a?b=1&c=<d>' }],
  },
  {
    id: 'beta',
    name: { en: 'Beta Mandir', hi: 'बीटा मंदिर' },
    region: { hi: 'दक्षिण' },
    kind: 'temple',
    tagline: { en: 'Above the valley', hl: 'Ghaati ke upar' },
    story: [{ tag: 'shastra', text: 'Named in an old text.' }, { tag: 'lok', text: { hi: 'लोक कथा' } }],
    etiquette: long,
    season: { en: 'May to October' },
  },
  {
    id: 'gamma',
    name: { en: 'Gamma', hi: 'क\u093C' },
    region: { en: 'East' },
    kind: 'peak',
    alt: 6001,
    traditions: ['seen from the valley road'],
  },
  { id: 'delta', name: { en: 'Valley Delta' }, kind: 'village', tagline: { en: 'Home' } },
  'not a place',
];

const routes = [
  {
    id: 'loop',
    name: { en: 'Loop', hi: 'परिक्रमा' },
    intro: { en: 'Around the valley', hi: 'घाटी के चारों ओर', hl: 'Ghaati ke chaaron or' },
    stops: ['alpha', 'ghost', 7, 'beta'],
    days: 3,
  },
  { id: 'climb', name: { en: 'Climb' }, stops: ['gamma'] },
];

const tags = ['shastra', 'katha', 'lok', 'itihas'];
const customs = Array.from({ length: 17 }, (_, i) => ({
  id: `custom-${i + 1}`,
  name: { en: `Custom ${i + 1}`, hi: `रीति ${i + 1}` },
  group: i % 2 ? 'jeevan' : 'parv',
  tag: tags[i % 4],
  belief: { en: i === 4 ? 'Lamps by the lake' : 'Old ways', hi: 'पुरानी रीति' },
  ...(i % 3 && { months: [(i % 12) + 1] }),
  ...(i === 6 && { months: [], practice: { en: ['Share bread', 'Sing by the lake'] } }),
  ...(i === 0 && { place: 'alpha', food: 'Barley by the lake' }),
  ...(i === 9 && { name: { en: 'Lake fair' }, when: 'Autumn' }),
}));

const verse = (id, moods) => ({
  id,
  deva: `श्लोक ${id}`,
  roman: `shloka ${id}`,
  meaning: { en: `Meaning of ${id}`, hi: `${id} का अर्थ`, hl: `${id} ka arth` },
  source: { en: 'Source', hi: 'स्रोत' },
  url: 'https://example.org/verse',
  moods,
  note: 'not shown',
});
const verses = [
  verse('still', ['silence', 'brahma', 'night']),
  verse('peak', ['mountain', 'dawn', 'day']),
  verse('ridge', ['mountain', 'dusk']),
];

module.exports = {
  hills: {
    'index.json': { themes: [{ id: 'gone' }, { id: 'hills' }] },
    'hills/theme.json': { id: 'hills', content: { verses: 'content/shlokas.json' } },
    'hills/content/places.json': { places },
    'hills/content/routes.json': { routes },
    'hills/content/customs.json': { customs },
    'hills/content/shlokas.json': { verses },
  },
  // Listed in no index, with each kind of unusable content.
  broken: {
    'broken/theme.json': '\uFEFF{}',
    'broken/content/routes.json': '{ "routes": [',
    'broken/content/customs.json': { custom: [] },
    'broken/content/verses.json': { verses: [] },
  },
};
