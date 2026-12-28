const params = new URLSearchParams(location.search);
const key = params.get('k') || sessionStorage.getItem('yv.k') || '';

if (params.has('k')) {
  sessionStorage.setItem('yv.k', key);
  params.delete('k');
  const rest = params.toString();
  history.replaceState(null, '', location.pathname + (rest ? '?' + rest : '') + location.hash);
}

const apiUrl = (path) => `api/${path}?k=${encodeURIComponent(key)}`;

const INITIAL = { available: false, awake: false, keepScreenOn: true, screenHeld: false, onAc: true, battery: null };

/**
 * What the views see. The Tauri app fills every field of its `PowerState`; the launcher and the web
 * app have no `systemHeld`, `screenControl` or `platform`. `spanned` means other displays are filled.
 * @typedef {Partial<import('../../../types/generated/PowerState').PowerState> &
 *   { available: boolean, awake: boolean, keepScreenOn: boolean, web?: boolean, spanned?: boolean }} AwakeState
 */

/**
 * The same interface over three shells: the Tauri app, the Windows launcher, or a plain browser.
 * @param {{ emit(event: string, state: AwakeState): void }} bus
 * @param {{ get(key: string, fallback: any): any, set(key: string, value: any): void }} prefs
 */
export function createBridge(bus, prefs) {
  /** @type {AwakeState} */
  let state = INITIAL;
  const set = (next) => { state = next; bus.emit('awake', state); };
  if (window.__TAURI__) return tauriBridge(set, () => state);
  if (!key && navigator.wakeLock) return wakeLockBridge(set, () => state, prefs);
  return launcherBridge(set, () => state);
}

const openInBrowser = (url) => window.open(url, '_blank', 'noopener');

function tauriBridge(set, current) {
  const { invoke } = window.__TAURI__.core;
  const phone = (platform) => platform === 'ios' || platform === 'android';
  let spanned = false;
  const apply = (next) => set({ ...next, available: true, web: phone(next.platform), spanned });
  async function update(command, args) {
    try { apply(await invoke(command, args)); } catch (error) { console.warn(error); }
    return current();
  }
  const setSpanned = (value) => { spanned = value; set({ ...current(), spanned }); };
  return {
    state: current,
    async init() {
      await window.__TAURI__.event.listen('state', (event) => apply(event.payload));
      await window.__TAURI__.event.listen('span-ended', () => setSpanned(false));
      await update('get_state');
    },
    /** A view full screen on every other display (on), or back to one window. */
    async span(on, views = [], lang = 'en') {
      try { setSpanned(await invoke('span', { on, views, lang })); } catch (error) { console.warn(error); }
    },
    setAwake: (awake) => update('set_awake', { awake }),
    setKeepScreenOn: (keepScreenOn) => update('set_keep_screen_on', { keepScreenOn }),
    themes: async () => null,
    async open(url) {
      if (!/^https:\/\//i.test(url)) return;
      try { await invoke('open_external', { url }); } catch (error) { console.warn(error); }
    },
  };
}

/** Browser or home-screen web app: the Screen Wake Lock keeps the screen on while the page is visible. */
function wakeLockBridge(set, current, prefs) {
  // Holding the screen costs battery, so a touch device starts with it off until asked.
  let wanted = prefs.get('screenAwake', !matchMedia('(pointer: coarse)').matches);
  let lock = null;
  const publish = () => set({ ...INITIAL, available: true, web: true, awake: wanted, screenHeld: !!lock });
  async function sync() {
    if (wanted && !lock && !document.hidden) {
      try {
        lock = await navigator.wakeLock.request('screen');
        lock.addEventListener('release', () => { lock = null; publish(); });
      } catch (error) {
        console.warn(error);
        wanted = false;
      }
    } else if (!wanted && lock) {
      const held = lock;
      lock = null;
      await held.release();
    }
    publish();
    return current();
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
  return {
    state: current,
    init: sync,
    setAwake: (awake) => { wanted = awake; prefs.set('screenAwake', awake); return sync(); },
    setKeepScreenOn: async () => current(),
    span: async () => {},
    themes: async () => null,
    open: async (url) => { if (/^https:\/\//i.test(url)) openInBrowser(url); },
  };
}

function launcherBridge(set, current) {
  async function request(path, body) {
    /** @type {RequestInit} */
    const init = body === undefined
      ? { cache: 'no-store' }
      : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
    const response = await fetch(apiUrl(path), init);
    if (!response.ok) throw new Error(`${path}: ${response.status}`);
    return response.json();
  }

  async function update(path, body) {
    try {
      set({ ...(await request(path, body)), available: true });
    } catch (error) {
      console.warn(error);
      set({ ...current(), available: false });
    }
    return current();
  }

  return {
    state: current,
    async init() {
      if (!key) { set(current()); return; }
      await update('state');
      const events = new EventSource(apiUrl('events'));
      events.onmessage = (event) => set({ ...JSON.parse(event.data), available: true });
      events.onerror = () => update('state');
      if (!params.has('screen')) {
        // Closing the main window closes the windows on the other displays.
        addEventListener('pagehide', () => {
          if (current().spanned) navigator.sendBeacon(apiUrl('span'), JSON.stringify({ on: false }));
        });
      }
    },
    /** A view full screen on every other display (on), or back to one window. */
    async span(on, views = [], lang = 'en') {
      if (current().available) await update('span', { on, views, lang });
    },
    setAwake: (awake) => update('awake', { awake }),
    setKeepScreenOn: (keepScreenOn) => update('screen', { keepScreenOn }),
    async themes() {
      return key ? (await request('themes')).themes : null;
    },
    async open(url) {
      if (!/^https:\/\//i.test(url)) return;
      if (current().available) {
        try { await request('open', { url }); return; } catch (error) { console.warn(error); }
      }
      openInBrowser(url);
    },
  };
}
