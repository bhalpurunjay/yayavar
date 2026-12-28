// Validates a theme's content so a bad edit cannot ship: node tools/check-content.js [themeId]
'use strict';
const fs = require('fs');
const path = require('path');

const themeId = process.argv[2] || 'himalaya';
const root = path.resolve(__dirname, '..', 'web', 'themes', themeId);

const TAGS = ['shastra', 'katha', 'lok', 'itihas'];
const KINDS = ['dham', 'kedar', 'prayag', 'temple', 'peak', 'lake', 'village', 'math', 'cave', 'tapasthali', 'devta', 'glacier', 'shared'];
const GROUPS = ['devta', 'parv', 'jagar', 'jeevan', 'tapas', 'yatra', 'katha'];
const BANDS = ['brahma', 'dawn', 'day', 'dusk', 'night'];
const MOODS = [...BANDS, 'diya', 'walk', 'mountain', 'river', 'silence'];
const DEVANAGARI = /[\u0900-\u097F]/;

const errors = [];
const warnings = [];
const fail = (where, message) => errors.push(`${where}: ${message}`);
const warn = (where, message) => warnings.push(`${where}: ${message}`);

function readJSON(rel) {
  try {
    return JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8').replace(/^\uFEFF/, ''));
  } catch (error) {
    fail(rel, error.code === 'ENOENT' ? 'file is missing' : error.message);
    return null;
  }
}

function text(where, value, keys = ['en', 'hi', 'hl']) {
  if (!value || typeof value !== 'object') return fail(where, 'missing');
  for (const key of keys) {
    if (typeof value[key] !== 'string' || !value[key].trim()) fail(where, `missing "${key}"`);
  }
  if (value.hi && !DEVANAGARI.test(value.hi)) fail(where, 'Hindi is not written in Devanagari');
  if (value.hl && DEVANAGARI.test(value.hl)) warn(where, 'Hinglish contains Devanagari');
}

function list(where, value, min = 1) {
  if (!Array.isArray(value) || value.length < min) fail(where, `needs at least ${min} item(s)`);
  return Array.isArray(value) ? value : [];
}

const texts = (where, value) => list(where, value).forEach((item, i) => { text(`${where}[${i}]`, item); });

function oneOf(where, value, allowed) {
  if (!allowed.includes(value)) fail(where, `unknown value "${value}"`);
}

function inRange(where, value, low, high) {
  if (typeof value !== 'number' || value < low || value > high) fail(where, `out of range: ${value}`);
}

function https(where, url) {
  if (!/^https:\/\//.test(url || '')) fail(where, `not an https link: ${url}`);
}

function links(where, value) {
  list(`${where}.links`, value).forEach((link) => {
    if (!link.label) fail(`${where}.links`, 'link without a label');
    https(`${where}.links`, link.url);
  });
}

function months(where, value) {
  if (!Array.isArray(value) || value.some((m) => !Number.isInteger(m) || m < 1 || m > 12)) {
    fail(where, 'months must be numbers from 1 to 12');
  }
}

function uniqueIds(where, items) {
  const ids = new Set();
  for (const item of items) {
    if (!item.id) fail(where, 'entry without an id');
    else if (ids.has(item.id)) fail(where, `duplicate id "${item.id}"`);
    ids.add(item.id);
  }
  return ids;
}

const theme = readJSON('theme.json');
for (const file of [...Object.values(theme?.content || {}), theme?.terrain].filter(Boolean)) {
  if (!fs.existsSync(path.join(root, file))) fail('theme.json', `${file} does not exist`);
}

const places = readJSON('content/places.json')?.places || [];
const placeIds = uniqueIds('places', places);
const knownPlace = (where, id) => { if (!placeIds.has(id)) fail(where, `unknown place "${id}"`); };

for (const place of places) {
  const at = `places.${place.id}`;
  text(`${at}.name`, place.name, ['en', 'hi']);
  for (const key of ['region', 'tagline', 'season']) text(`${at}.${key}`, place[key]);
  for (const key of ['calendar', 'altNote']) if (place[key]) text(`${at}.${key}`, place[key]);
  oneOf(`${at}.kind`, place.kind, KINDS);
  inRange(`${at}.lat`, place.lat, 26, 36);
  inRange(`${at}.lon`, place.lon, 73, 89);
  inRange(`${at}.alt`, place.alt, 0, 9000);
  list(`${at}.story`, place.story).forEach((story, i) => {
    oneOf(`${at}.story[${i}].tag`, story.tag, TAGS);
    text(`${at}.story[${i}]`, story.text);
  });
  texts(`${at}.practice`, place.practice);
  texts(`${at}.etiquette`, place.etiquette);
  (place.traditions || []).forEach((tradition, i) => {
    text(`${at}.traditions[${i}].who`, tradition.who);
    text(`${at}.traditions[${i}].belief`, tradition.belief);
  });
  links(at, place.links);
}

const routes = readJSON('content/routes.json')?.routes || [];
uniqueIds('routes', routes);
for (const route of routes) {
  const at = `routes.${route.id}`;
  text(`${at}.name`, route.name);
  text(`${at}.intro`, route.intro);
  if (!/^#[0-9a-f]{6}$/i.test(route.color || '')) fail(`${at}.color`, 'expected #rrggbb');
  list(`${at}.stops`, route.stops).forEach((stop) => { knownPlace(`${at}.stops`, stop); });
}

const customs = readJSON('content/customs.json')?.customs || [];
uniqueIds('customs', customs);
for (const custom of customs) {
  const at = `customs.${custom.id}`;
  text(`${at}.name`, custom.name, ['en', 'hi']);
  for (const key of ['region', 'when', 'belief', 'practice', 'etiquette']) text(`${at}.${key}`, custom[key]);
  if (custom.food) text(`${at}.food`, custom.food);
  oneOf(`${at}.group`, custom.group, GROUPS);
  oneOf(`${at}.tag`, custom.tag, TAGS);
  months(`${at}.months`, custom.months);
  if (custom.place) knownPlace(`${at}.place`, custom.place);
  links(at, custom.links);
}

const verses = readJSON('content/verses.json')?.verses || [];
uniqueIds('verses', verses);
for (const verse of verses) {
  const at = `verses.${verse.id}`;
  if (!DEVANAGARI.test(verse.deva || '')) fail(`${at}.deva`, 'expected Devanagari');
  if (!verse.roman || DEVANAGARI.test(verse.roman)) fail(`${at}.roman`, 'expected Roman transliteration');
  text(`${at}.meaning`, verse.meaning);
  text(`${at}.source`, verse.source);
  https(`${at}.url`, verse.url);
  list(`${at}.moods`, verse.moods).forEach((mood) => { oneOf(`${at}.moods`, mood, MOODS); });
}

const seasons = readJSON('content/seasons.json');
for (const [i, seat] of (seasons?.winterSeats || []).entries()) {
  const at = `seasons.winterSeats[${i}]`;
  knownPlace(`${at}.shrine`, seat.shrine);
  if (seat.seatPlace) knownPlace(`${at}.seatPlace`, seat.seatPlace);
  text(`${at}.seat`, seat.seat);
  text(`${at}.text`, seat.text);
  months(`${at}.months`, seat.months);
  oneOf(`${at}.tag`, seat.tag, TAGS);
}
for (const [day, note] of Object.entries(seasons?.tithi || {})) {
  inRange(`seasons.tithi.${day}`, Number(day), 1, 30);
  text(`seasons.tithi.${day}`, note);
}
const coveredMonths = new Set();
for (const [i, note] of (seasons?.notes || []).entries()) {
  months(`seasons.notes[${i}].months`, note.months);
  text(`seasons.notes[${i}]`, note.text);
  for (const m of note.months || []) coveredMonths.add(m);
}
if (seasons && coveredMonths.size < 12) warn('seasons.notes', `only ${coveredMonths.size} of 12 months have a note`);

const media = readJSON('media/media.json');
const photos = media?.photos || [];
for (const [kind, items] of [['photos', photos], ['art', media?.art || []]]) {
  uniqueIds(`media.${kind}`, items);
  for (const item of items) {
    const at = `media.${kind}.${item.id}`;
    const file = path.resolve(root, item.file || '');
    if (!item.file || !file.startsWith(root + path.sep) || !fs.existsSync(file)) fail(at, `file not found: ${item.file}`);
    if (!item.author) fail(at, 'missing author');
    if (!item.license) fail(at, 'missing license');
    if (/^cc/i.test(item.license || '')) https(`${at}.licenseUrl`, item.licenseUrl);
    https(`${at}.sourceUrl`, item.sourceUrl);
    if (item.place) knownPlace(`${at}.place`, item.place);
    if (kind === 'art') {
      text(`${at}.subject`, item.subject);
    } else {
      list(`${at}.times`, item.times).forEach((band) => { oneOf(`${at}.times`, band, BANDS); });
      if (!Array.isArray(item.focal) || item.focal.length !== 2 || item.focal.some((v) => !(v >= 0 && v <= 1))) {
        fail(`${at}.focal`, 'expected [x, y] between 0 and 1');
      }
    }
  }
}
for (const band of BANDS) {
  const count = photos.filter((photo) => photo.times?.includes(band)).length;
  if (media && count < 3) warn('media.photos', `only ${count} photo(s) for ${band}`);
}

for (const line of errors) console.log(`error  ${line}`);
for (const line of warnings) console.log(`warn   ${line}`);
console.log(`${themeId}: ${places.length} places, ${routes.length} routes, ${customs.length} customs, ${verses.length} verses, `
  + `${photos.length} photos; ${errors.length} error(s), ${warnings.length} warning(s)`);
process.exit(errors.length ? 1 : 0);
