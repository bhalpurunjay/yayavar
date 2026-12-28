// Renders the app in headless Edge straight from disk (no server) and saves a screenshot.
// Needs playwright-core: install it, set PLAYWRIGHT_CORE to its folder, or write that path to tools/.playwright-path.
// node shot.js --view=darshan --out=shot.png [--now=2026-12-28T06:30] [--lang=hi] [--wait=6000]
//   [--size=1920x1200] [--actions=actions.js] [--awake=false] [--params=place=kedarnath]
const path = require('path');
const fs = require('fs');
const pathFile = path.join(__dirname, '.playwright-path');
const pw = require(process.env.PLAYWRIGHT_CORE
  || (fs.existsSync(pathFile) ? fs.readFileSync(pathFile, 'utf8').trim() : 'playwright-core'));

const args = Object.fromEntries(process.argv.slice(2).map((arg) => {
  const match = arg.match(/^--([^=]+)=(.*)$/s);
  return match ? [match[1], match[2]] : [arg.replace(/^--/, ''), 'true'];
}));
const web = path.resolve(__dirname, '..', 'web');
const ORIGIN = 'http://localhost:47999';
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ttf': 'font/ttf', '.txt': 'text/plain; charset=utf-8',
};

(async () => {
  const [width, height] = (args.size || '1920x1200').split('x').map(Number);
  // Windows uses the installed Edge and the GPU; elsewhere the bundled Chromium renders WebGL in software.
  const windows = process.platform === 'win32';
  const browser = await pw.chromium.launch({
    channel: windows ? 'msedge' : undefined,
    headless: true,
    args: [
      ...(windows ? ['--use-angle=d3d11', '--enable-gpu'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']),
      '--ignore-gpu-blocklist',
      '--autoplay-policy=no-user-gesture-required',
    ],
  });
  const page = await browser.newPage({ viewport: { width, height } });
  const logs = [];
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') logs.push(`${m.type()}: ${m.text()}`); });
  page.on('pageerror', (e) => logs.push('pageerror: ' + e.message));

  let state = {
    app: 'Yayavar', version: 'test', awake: args.awake !== 'false', keepScreenOn: true,
    screenHeld: true, onAc: true, battery: 90, windows: 1,
  };
  await page.route(ORIGIN + '/**', async (route) => {
    const url = new URL(route.request().url());
    let file = decodeURIComponent(url.pathname);
    if (file.startsWith('/api/')) {
      if (file === '/api/events') {
        return route.fulfill({ status: 200, contentType: 'text/event-stream', body: `retry: 60000\ndata: ${JSON.stringify(state)}\n\n` });
      }
      if (file === '/api/themes') return route.fulfill({ status: 200, contentType: 'application/json', body: '{"themes":[{"id":"himalaya"}]}' });
      if (route.request().method() === 'POST') {
        try { state = { ...state, ...JSON.parse(route.request().postData() || '{}') }; } catch { /* ignore */ }
      }
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(state) });
    }
    if (file === '/') file = '/index.html';
    const full = path.join(web, file);
    if (!full.startsWith(web) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
      logs.push('404: ' + file);
      return route.fulfill({ status: 404, body: '' });
    }
    return route.fulfill({ status: 200, contentType: TYPES[path.extname(full).toLowerCase()] || 'application/octet-stream', body: fs.readFileSync(full) });
  });

  const query = new URLSearchParams({ k: 'test' });
  if (args.now) query.set('now', args.now);
  if (args.lang) query.set('lang', args.lang);
  const target = args.params ? '?' + args.params : '';
  await page.goto(`${ORIGIN}/?${query}#${args.view || 'darshan'}${target}`, { waitUntil: 'load' });
  await page.waitForTimeout(Number(args.wait || 6000));
  if (args.actions) await require(path.resolve(args.actions))(page);
  const out = args.out || path.join(__dirname, 'shot.png');
  await page.screenshot({ path: out });
  console.log('saved ' + out);
  console.log([...new Set(logs)].slice(0, 40).join('\n') || 'no console errors');
  await browser.close();
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
