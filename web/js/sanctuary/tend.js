// The keep-awake fire. A click or Enter lights it; banking it needs a press and hold (pointer or key),
// with a ring that fills meanwhile, so one stray click can never let the computer sleep.

const HOLD_MS = 1400;
const SLIP = 48;

const isKey = (event) => event.key === 'Enter' || event.key === ' ';

/** words: the view's strings; returns render(), tick(), keyDown() and the flame's target level. */
export function createTend({ box, button, ring, state, since, hint, ctx, words, coarse }) {
  let mode = 'preview';
  let web = false;
  let progress = 0;
  let holding = null;
  let raf = 0;
  let swallowClick = false;
  let nudgeTimer = 0;

  function start(press) {
    holding = { ...press, at: performance.now() };
    box.classList.add('is-holding');
    renderHint();
    raf = requestAnimationFrame(step);
  }

  function stop() {
    cancelAnimationFrame(raf);
    holding = null;
    progress = 0;
    ring.setAttribute('stroke-dashoffset', '1');
    box.classList.remove('is-holding');
    renderHint();
  }

  // Let go early: say how it is done.
  function release() {
    if (!holding) return;
    stop();
    nudge();
  }

  function step(now) {
    progress = Math.min(1, Math.max(0, (now - holding.at) / HOLD_MS));
    ring.setAttribute('stroke-dashoffset', String(1 - progress));
    if (progress < 1) {
      raf = requestAnimationFrame(step);
      return;
    }
    stop();
    swallowClick = true;
    ctx.bridge.setAwake(false);
  }

  function nudge() {
    box.classList.add('is-nudged');
    clearTimeout(nudgeTimer);
    nudgeTimer = setTimeout(() => box.classList.remove('is-nudged'), 2600);
  }

  async function light() {
    const bridge = ctx.bridge.state();
    if (!bridge.available) {
      ctx.toast(ctx.t(web ? words.unsupportedWeb : words.previewToast));
      return;
    }
    const next = await ctx.bridge.setAwake(true);
    if (bridge.web && next && !next.available) ctx.toast(ctx.t(words.unsupportedWeb));
  }

  function keyDown(event) {
    if (!isKey(event)) return;
    event.preventDefault();
    if (event.repeat || holding) return;
    swallowClick = false;
    if (mode === 'lit') start({ key: event.key });
    else light();
  }

  button.addEventListener('keydown', keyDown);
  addEventListener('keyup', (event) => {
    if (!isKey(event)) return;
    if (event.target === button) event.preventDefault();
    if (holding?.key === event.key) release();
  });
  button.addEventListener('blur', () => { if (holding?.key) release(); });
  button.addEventListener('pointerdown', (event) => {
    swallowClick = false;
    if (event.button !== 0 || mode !== 'lit') return;
    button.setPointerCapture?.(event.pointerId);
    start({ id: event.pointerId, x: event.clientX, y: event.clientY });
  });
  button.addEventListener('pointermove', (event) => {
    if (holding?.id === event.pointerId && Math.hypot(event.clientX - holding.x, event.clientY - holding.y) > SLIP) release();
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    button.addEventListener(type, (event) => { if (holding && holding.id === event.pointerId) release(); });
  }
  button.addEventListener('contextmenu', (event) => event.preventDefault());
  button.addEventListener('click', (event) => {
    if (swallowClick) {
      swallowClick = false;
      return;
    }
    if (mode !== 'lit') light();
    // assistive technology sends a bare click: say how (the top bar's chip still toggles in one press)
    else if (event.detail === 0) {
      nudge();
      ctx.toast(ctx.t(words.holdHint));
    }
  });

  function span(ms) {
    const minutes = Math.floor(Math.max(0, ms) / 60000);
    if (minutes < 1) return ctx.t(words.justLit);
    const d = Math.floor(minutes / 1440);
    const h = Math.floor(minutes / 60) % 24;
    const part = (n, unit) => `${n} ${ctx.t(unit)}`;
    const parts = d ? [part(d, words.days), h && part(h, words.hours)] : [h && part(h, words.hours), part(minutes % 60, words.minutes)];
    return ctx.t(words.litFor).replace('{t}', parts.filter(Boolean).join(' '));
  }

  function renderSince() {
    const started = mode === 'lit' ? Date.parse(ctx.bridge.state().awakeSince || '') : NaN;
    // the launcher's timestamp is on the real clock, so measure with it rather than with ctx.now()
    const text = Number.isNaN(started) ? '' : span(Date.now() - started);
    if (since.textContent !== text) since.textContent = text;
  }

  function renderHint() {
    let line = coarse.matches ? words.tapLight : words.lightHint;
    if (holding) line = web ? words.holdingWeb : words.holding;
    else if (mode === 'lit') line = words.holdHint;
    else if (mode === 'refused') line = coarse.matches ? words.tapRetry : words.retryHint;
    else if (mode === 'preview' && !web) line = null;
    hint.textContent = line ? ctx.t(line) : '';
  }

  function render() {
    const bridge = ctx.bridge.state();
    // a browser or phone without the Screen Wake Lock has no launcher to suggest
    web = Boolean(bridge.web) || (!bridge.available && (coarse.matches || /Mac|iPhone|iPad/.test(navigator.userAgent)));
    // the system may refuse the request (systemHeld is only ever false when it did)
    const refused = bridge.available && bridge.awake && bridge.systemHeld === false;
    mode = !bridge.available ? 'preview' : refused ? 'refused' : bridge.awake ? 'lit' : 'banked';
    if (mode !== 'lit' && holding) stop();
    box.dataset.dhuni = mode === 'preview' && web ? 'banked' : mode;
    box.dataset.web = String(web);
    button.setAttribute('aria-pressed', String(mode === 'lit'));
    button.setAttribute('aria-label', ctx.t(web ? words.fireButtonWeb : words.fireButton));
    let text;
    if (mode === 'preview') text = ctx.t(web ? words.unsupportedWeb : words.preview);
    else if (mode === 'refused') text = ctx.t(words.refused);
    else if (mode === 'banked') text = ctx.t(web ? words.bankedWeb : words.banked);
    else if (web) text = ctx.t(words.awakeWeb);
    else {
      const battery = bridge.battery != null ? ctx.t(words.onBattery).replace('{n}', bridge.battery) : ctx.t(words.onBatteryUnknown);
      text = `${ctx.t(words.awake)} · ${bridge.onAc !== false ? ctx.t(words.onAc) : battery}`;
    }
    if (state.textContent !== text) state.textContent = text;
    renderHint();
    renderSince();
  }

  return {
    render,
    tick: renderSince,
    keyDown,
    cancel: () => { if (holding) stop(); },
    get progress() { return progress; },
    get level() {
      return mode === 'banked' || mode === 'refused' || (web && mode === 'preview') ? 0 : 1;
    },
  };
}
