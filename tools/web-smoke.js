// Smoke test under the app's CSP: loads every view as the desktop app (mocked) and as a phone web
// app, and checks what the keep-awake control shows. A view module that is absent is reported, not
// failed. Set SMOKE_BROWSER to use an installed Chrome instead of Playwright's Chromium.
// node tools/web-smoke.js
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const web = path.join(root, 'web');
const { csp } = JSON.parse(fs.readFileSync(path.join(root, 'src-tauri', 'tauri.conf.json'), 'utf8')).app.security;
// localhost is a secure context, as tauri:// and GitHub Pages are. Nothing listens there.
const ORIGIN = 'http://localhost:47999';
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
};

const VIEWS = { darshan: 'sanctuary', yatra: 'yatra', lok: 'lok', aaj: 'aaj' };
const exists = (file) => fs.existsSync(path.join(web, file));
const moduleOf = (view) => `js/${VIEWS[view]}/index.js`;
const missingViews = Object.keys(VIEWS).filter((view) => !exists(moduleOf(view)));
const expectedMissing = missingViews.flatMap((view) => [moduleOf(view), `css/${VIEWS[view]}.css`])
  .filter((file) => !exists(file));
const expected = (text) => expectedMissing.some((file) => text.includes(file));

function mockTauri(initial) {
  const state = {
    app: 'Yayavar', version: 'test', awake: true, keepScreenOn: true, screenHeld: true, onAc: true,
    battery: 90, awakeSince: null, screenControl: initial.platform !== 'macos', ...initial,
  };
  window.__TAURI__ = {
    core: {
      async invoke(command, args) {
        if (command === 'set_awake') state.awake = args.awake;
        if (command === 'set_keep_screen_on') state.keepScreenOn = args.keepScreenOn;
        return { ...state };
      },
    },
    event: { listen: async () => () => {} },
  };
}

function mockWakeLock() {
  Object.defineProperty(navigator, 'wakeLock', {
    value: { request: async () => ({ release: async () => {}, addEventListener() {} }) },
  });
}

function prepare() {
  window.__violations = [];
  addEventListener('securitypolicyviolation', (e) => window.__violations.push(
    `CSP ${e.violatedDirective} blocked ${e.blockedURI} (${e.sourceFile}:${e.lineNumber})`), true);
  localStorage.setItem('yv.online', 'false');
  Object.freeze(Object.prototype); // as Tauri's freezePrototype does
}

const desktop = { viewport: { width: 1280, height: 800 } };
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const chip = (page, awake, pressed) => page
  .locator(`body[data-awake="${awake}"] #btn-dhuni[aria-pressed="${pressed}"]`).waitFor();

const CASES = [
  {
    name: 'desktop app',
    context: desktop,
    tauri: { platform: 'windows', systemHeld: true },
    async check(page) {
      await chip(page, true, true);
      await page.click('#btn-dhuni');
      await chip(page, false, false);
    },
  },
  {
    name: 'macOS app, request refused',
    context: desktop,
    tauri: { platform: 'macos', systemHeld: false, screenHeld: false },
    views: ['darshan'],
    async check(page) {
      await chip(page, false, true);
      await page.locator('#btn-dhuni .label', { hasText: 'Refused' }).waitFor({ state: 'attached' });
      await page.click('#btn-about');
      await page.locator('#about .row span', { hasText: 'macOS settings' }).waitFor();
    },
  },
  {
    name: 'phone web app',
    context: phone,
    async check(page) {
      // Off until asked, then remembered.
      await chip(page, false, false);
      await page.click('#btn-dhuni');
      await chip(page, true, true);
      await page.reload();
      await chip(page, true, true);
    },
  },
];

async function run(browser, { context: options, tauri, views = Object.keys(VIEWS), check }) {
  const context = await browser.newContext(options);
  // Software WebGL on a shared runner can take well over Playwright's 30 s default.
  context.setDefaultTimeout(120000);
  const problems = [];
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== ORIGIN) {
      problems.push(`external request while offline: ${url.href}`);
      return route.abort();
    }
    const file = decodeURIComponent(url.pathname).slice(1) || 'index.html';
    const full = path.join(web, file);
    if (!full.startsWith(web + path.sep) || !fs.existsSync(full) || !fs.statSync(full).isFile()) {
      if (!expected(file)) problems.push(`missing file: ${file}`);
      return route.fulfill({ status: 404, body: '' });
    }
    return route.fulfill({
      status: 200,
      headers: { 'Content-Security-Policy': csp },
      contentType: TYPES[path.extname(full).toLowerCase()] || 'application/octet-stream',
      body: fs.readFileSync(full),
    });
  });
  if (tauri) await context.addInitScript(mockTauri, tauri);
  else await context.addInitScript(mockWakeLock);
  await context.addInitScript(prepare);

  const page = await context.newPage();
  page.on('pageerror', (error) => problems.push(`page error: ${error.message}`));
  page.on('console', (message) => {
    const text = `${message.text()} ${message.location().url}`;
    if (message.type() === 'error' && !expected(text)) problems.push(`console: ${text}`);
  });
  try {
    await page.goto(`${ORIGIN}/`);
    for (const view of views.filter((id) => !missingViews.includes(id))) {
      await page.evaluate((id) => { location.hash = id; }, view);
      await page.locator(`#view-${view}:not([hidden]) > *`).first().waitFor({ state: 'attached' });
      await page.waitForTimeout(1500);
      if (await page.locator(`#view-${view} > .view-error`).count()) problems.push(`${view} did not load`);
    }
    await check(page);
    problems.push(...await page.evaluate(() => window.__violations));
  } catch (error) {
    problems.push(error.message.split('\n').slice(0, 4).join(' | '));
  }
  await context.close();
  return problems;
}

(async () => {
  for (const view of missingViews) console.log(`missing view module: ${view} (web/${moduleOf(view)})`);
  const browser = await chromium.launch({
    executablePath: process.env.SMOKE_BROWSER || undefined,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  let failed = false;
  for (const test of CASES) {
    const problems = await run(browser, test);
    console.log(`${problems.length ? 'FAIL' : 'ok'}  ${test.name}`);
    for (const problem of new Set(problems)) console.log(`      ${problem}`);
    failed ||= problems.length > 0;
  }
  await browser.close();
  process.exit(failed ? 1 : 0);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
