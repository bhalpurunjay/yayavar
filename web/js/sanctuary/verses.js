// A verse that suits the hour, fading in over the mountain now and then.

const HOLD = 80;
const HOLD_MAUNA = 45;
const PAUSE = 5;
const PAUSE_MAUNA = 140;
// how long the words wait for a calm picture before showing anyway
const PATIENCE = 200;

function lines(text) {
  const parts = String(text || '').split(/\n+/).map((s) => s.trim()).filter(Boolean);
  if (parts.length !== 1) return parts;
  const [one] = parts;
  const at = one.indexOf('।');
  if (one.length > 34 && at > 8 && at < one.length - 8) return [one.slice(0, at + 1).trim(), one.slice(at + 1).trim()];
  return parts;
}

/**
 * place() positions the verse for the current picture and says whether the spot is calm;
 * afterRender() lets the view fit the text.
 * @param {any} box
 * @param {any} ctx
 * @param {{ place?: () => boolean, afterRender?: () => void }} [hooks]
 */
export function createVerses(box, ctx, { place, afterRender } = {}) {
  const deva = box.querySelector('.sx-deva');
  const roman = box.querySelector('.sx-roman');
  const meaning = box.querySelector('.sx-meaning');
  const source = box.querySelector('.sx-source');
  let list = [];
  let loaded = false;
  let retry = 0;
  let band = 'day';
  let current = null;
  let visible = false;
  let shownFor = 0;
  let timer = 2.6;
  let wanted = null;
  let mauna = false;
  // away: the picture is still behind cloud, and the words wait for it
  let away = true;
  let resume = 0;
  // waiting: a verse is ready but the picture is busy; waited counts the seconds
  let waiting = false;
  let waited = 0;
  let insist = false;
  const recent = [];

  async function load() {
    try {
      const data = await ctx.load('verses');
      const found = (data.verses || []).filter((v) => v && v.deva);
      if (found.length) {
        list = found;
        loaded = true;
      }
    } catch {
      retry = 60;
    }
  }
  load();

  const has = (verse, mood) => verse.moods?.includes(mood);

  function pick() {
    let pool = wanted ? list.filter((v) => has(v, wanted)) : [];
    if (!pool.length) pool = list.filter((v) => has(v, band));
    if (pool.length < 3) pool = pool.concat(list.filter((v) => !pool.includes(v) && (has(v, 'mountain') || has(v, 'river') || has(v, 'silence'))));
    if (!pool.length) pool = list;
    const fresh = pool.filter((v) => !recent.includes(v.id));
    const from = fresh.length ? fresh : pool;
    const verse = from[Math.floor(Math.random() * from.length)];
    recent.push(verse.id);
    while (recent.length > Math.min(5, list.length - 1)) recent.shift();
    return verse;
  }

  function render() {
    const rows = lines(current.deva);
    let index = 0;
    deva.replaceChildren(...rows.map((row) => {
      const line = document.createElement('span');
      line.className = 'sx-line';
      for (const word of row.split(/\s+/)) {
        const span = document.createElement('span');
        span.className = 'sx-word';
        span.textContent = word;
        span.style.setProperty('--i', String(index++));
        line.append(span, ' ');
      }
      return line;
    }));
    roman.textContent = lines(current.roman).join('\n');
    meaning.textContent = ctx.t(current.meaning);
    source.textContent = ctx.t(current.source);
    if (current.url) source.href = current.url;
    else source.removeAttribute('href');
    const longest = Math.max(0, ...rows.map((r) => r.length));
    box.dataset.size = rows.length > 2 || longest > 58 ? 'long' : longest > 34 ? 'medium' : 'short';
    // the transliteration and meaning follow the last word in
    box.style.setProperty('--n', String(index));
    afterRender?.();
  }

  // over a busy picture the words wait for a calmer one (but not for ever)
  const calm = () => place?.() !== false || insist || waited >= PATIENCE;

  function reveal() {
    waiting = insist = false;
    waited = 0;
    void box.offsetWidth;
    box.classList.add('is-on');
  }

  function show(verse) {
    current = verse;
    box.classList.remove('is-open');
    render();
    if (!calm()) {
      waiting = true;
      timer = 30;
      return;
    }
    reveal();
    visible = true;
    shownFor = 0;
    timer = mauna ? HOLD_MAUNA : HOLD;
  }

  function hide(pause) {
    box.classList.remove('is-on');
    visible = false;
    timer = pause;
  }

  return {
    get current() { return current; },
    update(dt) {
      if (!loaded && retry > 0) {
        retry -= dt;
        if (retry <= 0) load();
      }
      if (away) return;
      if (waiting) waited += dt;
      if (resume > 0) {
        resume -= dt;
        if (resume <= 0 && visible) {
          if (calm()) reveal();
          else {
            waiting = true;
            hide(30);
          }
        }
        return;
      }
      if (visible) shownFor += dt;
      timer -= dt;
      if (timer > 0) return;
      if (visible) hide(mauna ? PAUSE_MAUNA : PAUSE);
      else if (list.length) {
        show(waiting && current ? current : pick());
        wanted = null;
      }
    },
    setBand(next) {
      if (next === band) return;
      band = next;
      if (visible) timer = Math.min(timer, 1);
    },
    /** Brings forward a verse for a moment such as setting a lamp on the river. */
    request(mood) {
      if (visible && has(current, mood)) return;
      wanted = mood;
      waiting = false;
      if (!visible) timer = Math.min(timer, 1.4);
      else if (shownFor > 14) hide(1.8);
      else timer = Math.min(timer, 16 - shownFor);
    },
    /** The viewer asks for another verse, wherever the picture is. */
    next() {
      insist = true;
      waiting = false;
      resume = 0;
      hide(0.45);
    },
    /** Cloud is closing over the picture. */
    leave() {
      away = true;
      box.classList.remove('is-on');
    },
    /** The next picture is appearing. */
    arrive(delay) {
      away = false;
      if (visible) resume = delay;
      else timer = Math.min(timer, delay + 0.6);
    },
    setMauna(on) {
      mauna = on;
      if (visible) timer = Math.min(timer, on ? 30 : HOLD);
      else timer = Math.min(timer, on ? 20 : 2);
    },
    setLang() {
      if (current) render();
    },
  };
}
