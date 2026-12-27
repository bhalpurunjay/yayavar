// Writes CREDITS.md from every theme's media.json: node tools/credits.js
'use strict';
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const themes = path.join(root, 'web', 'themes');
const lines = [
  '# Credits',
  '',
  'Images keep their own licences; the app code and original text are under the [MIT License](LICENSE).',
  'Generated from each theme\'s `media/media.json` by `node tools/credits.js`.',
];

const cell = (text) => String(text || '').replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();

for (const id of fs.readdirSync(themes).sort()) {
  const file = path.join(themes, id, 'media', 'media.json');
  if (!fs.existsSync(file)) continue;
  const media = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  for (const [title, items] of [['Photographs', media.photos], ['Paintings', media.art]]) {
    if (!items?.length) continue;
    lines.push('', `## ${id}: ${title.toLowerCase()}`, '', '| Work | Author | Licence | Changes |', '|---|---|---|---|');
    for (const item of items) {
      const licence = item.licenseUrl ? `[${cell(item.license)}](${item.licenseUrl})` : cell(item.license);
      lines.push(`| [${cell(item.title || item.id)}](${item.sourceUrl}) | ${cell(item.author)} | ${licence} | ${cell(item.changes)} |`);
    }
  }
}

lines.push(
  '',
  '## Fonts, data and code',
  '',
  '- Yatra One, Tiro Devanagari Sanskrit and Noto Sans Devanagari: SIL Open Font License (`web/fonts`).',
  '- Elevation: [Terrain Tiles on AWS](https://registry.opendata.aws/terrain-tiles/) (Mapzen/Tilezen; SRTM, GMTED2010, ETOPO1 and others).',
  '- [Astronomy Engine](https://github.com/cosinekitty/astronomy) by Don Cross: MIT (`web/vendor`).',
  '- Live weather: [Open-Meteo](https://open-meteo.com/) (CC BY 4.0).',
  '',
);
fs.writeFileSync(path.join(root, 'CREDITS.md'), lines.join('\n'));
console.log(`CREDITS.md: ${lines.length} lines`);
