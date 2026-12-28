// Panchang computed on the device with Astronomy Engine (global `Astronomy`, passed in as `A`).
// Everything is reported in IST. Results are approximate: published panchangs may differ by a few minutes.

export const IST_MS = 5.5 * 36e5;
const DAY = 864e5;
const HOUR = 36e5;
const NAK_SPAN = 360 / 27;

const mod = (x, n) => ((x % n) + n) % n;
const addMs = (date, ms) => new Date(date.getTime() + ms);

/** Lahiri (Chitrapaksha) ayanamsa in degrees; about 24.23 in late 2026. */
export function ayanamsa(date) {
  const years = (date.getTime() - Date.UTC(2000, 0, 1, 12)) / (365.25 * DAY);
  return 23.85306 + 0.0139697 * years;
}

/* ---------- civil dates in IST ---------- */

export function civilDate(date) {
  const ist = new Date(date.getTime() + IST_MS);
  return { y: ist.getUTCFullYear(), m: ist.getUTCMonth() + 1, d: ist.getUTCDate() };
}
export const civilKey = ({ y, m, d }) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
export const istMidnight = ({ y, m, d }) => new Date(Date.UTC(y, m - 1, d) - IST_MS);
export const addDays = ({ y, m, d }, days) => civilDate(new Date(Date.UTC(y, m - 1, d, 12) + days * DAY - IST_MS));
export const daysBetween = (a, b) => Math.round((Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d)) / DAY);
export const weekday = ({ y, m, d }) => new Date(Date.UTC(y, m - 1, d)).getUTCDay();

/* ---------- longitudes and the five limbs ---------- */

function longitudes(A, t) {
  return { sun: A.SunPosition(t).elon, moon: A.EclipticGeoMoon(t).lon };
}
const elongation = (A, t) => { const l = longitudes(A, t); return mod(l.moon - l.sun, 360); };
const siderealSun = (A, t) => mod(A.SunPosition(t).elon - ayanamsa(t), 360);
const siderealMoon = (A, t) => mod(A.EclipticGeoMoon(t).lon - ayanamsa(t), 360);

const LIMBS = {
  tithi: (A, t) => Math.floor(elongation(A, t) / 12),            // 0..29
  karana: (A, t) => Math.floor(elongation(A, t) / 6),            // 0..59 half-tithis
  nakshatra: (A, t) => Math.floor(siderealMoon(A, t) / NAK_SPAN), // 0..26
  yoga: (A, t) => {
    const l = longitudes(A, t);
    return Math.floor(mod(l.sun + l.moon - 2 * ayanamsa(t), 360) / NAK_SPAN);
  },
};

/** 0..10 index into the karana names for a half-tithi number 0..59. */
export function karanaName(half) {
  if (half === 0) return 10; // Kimstughna
  if (half >= 57) return 7 + (half - 57); // Shakuni, Chatushpada, Naga
  return (half - 1) % 7; // Bava .. Vishti
}

function bisect(indexAt, startIndex, lo, hi) {
  while (hi - lo > 20e3) {
    const mid = (lo + hi) / 2;
    if (indexAt(new Date(mid)) === startIndex) lo = mid; else hi = mid;
  }
  return new Date(hi);
}

/** First moment after `from` (or before, if step < 0) at which indexAt changes value. */
function edge(indexAt, from, step, maxSteps = 60) {
  const startIndex = indexAt(from);
  let inside = from.getTime();
  for (let i = 0; i < maxSteps; i++) {
    const outside = inside + step;
    if (indexAt(new Date(outside)) !== startIndex) {
      return step > 0
        ? bisect(indexAt, startIndex, inside, outside)
        : bisect((t) => (indexAt(t) === startIndex ? 1 : 0), 0, outside, inside);
    }
    inside = outside;
  }
  return null;
}

/** Consecutive values of one limb from `from` until `until` (used for "till HH:MM, then ..."). */
function segments(A, kind, from, until) {
  const indexAt = (t) => LIMBS[kind](A, t);
  const list = [];
  let start = from;
  for (let i = 0; i < 6 && start < until; i++) {
    const end = edge(indexAt, start, HOUR);
    list.push({ index: indexAt(start), end });
    if (!end) break;
    start = addMs(end, 60e3);
  }
  return list;
}

/* ---------- months ---------- */

/** Amanta lunar month containing `t`; adhik when the Sun does not change sign within it. */
function lunarMonth(A, t) {
  let start = A.SearchMoonPhase(0, addMs(t, -32 * DAY), 40).date;
  for (;;) {
    const next = A.SearchMoonPhase(0, addMs(start, 2 * DAY), 40).date;
    if (next > t) {
      const first = Math.floor(siderealSun(A, start) / 30);
      const last = Math.floor(siderealSun(A, next) / 30);
      return { amanta: (first + 1) % 12, adhik: first === last, start, end: next };
    }
    start = next;
  }
}

function sunsetOn(A, civil, observer) {
  const found = A.SearchRiseSet(A.Body.Sun, observer, -1, istMidnight(civil), 1);
  return found ? found.date : addMs(istMidnight(civil), 18 * HOUR);
}

/** Saur (solar) month and its "gate" day, counted from the sankranti. */
function solarMonth(A, civil, observer) {
  const rashiAt = (t) => Math.floor(siderealSun(A, t) / 30);
  const today = sunsetOn(A, civil, observer);
  const rashi = rashiAt(today);
  const sankranti = edge(rashiAt, today, -DAY, 40);
  // Gate 1 is the sankranti's own day if it falls before sunset, otherwise the next day.
  const day = civilDate(sankranti);
  const firstDay = sankranti <= sunsetOn(A, day, observer) ? day : addDays(day, 1);
  return { rashi, month: (rashi + 1) % 12, gate: daysBetween(firstDay, civil) + 1, sankranti };
}

/* ---------- a whole day at one place ---------- */

export function computeDay(A, civil, site) {
  const observer = new A.Observer(site.lat, site.lon, site.alt || 0);
  const midnight = istMidnight(civil);
  const riseSet = (body, direction, from, limit = 1) => A.SearchRiseSet(body, observer, direction, from, limit)?.date || null;

  const sunrise = riseSet(A.Body.Sun, 1, midnight) || addMs(midnight, 6 * HOUR);
  const sunset = riseSet(A.Body.Sun, -1, sunrise) || addMs(midnight, 18 * HOUR);
  const nextSunrise = riseSet(A.Body.Sun, 1, istMidnight(addDays(civil, 1))) || addMs(sunrise, DAY);
  const prevSunset = riseSet(A.Body.Sun, -1, istMidnight(addDays(civil, -1))) || addMs(sunset, -DAY);
  // The Hindu day runs sunrise to sunrise, so the Moon events listed are the first ones after sunrise.
  const moonrise = riseSet(A.Body.Moon, 1, sunrise, 1.1);
  const moonset = riseSet(A.Body.Moon, -1, sunrise, 1.1);

  const night = sunrise - prevSunset;
  const muhurta = night / 15;

  const limbs = {
    tithi: segments(A, 'tithi', midnight, nextSunrise),
    nakshatra: segments(A, 'nakshatra', midnight, nextSunrise),
    yoga: segments(A, 'yoga', midnight, nextSunrise),
    karana: segments(A, 'karana', midnight, nextSunrise),
  };

  const lunar = lunarMonth(A, sunrise);
  // The day takes the tithi in force at sunrise (udaya tithi).
  const tithi = limbs.tithi.find((segment) => !segment.end || segment.end > sunrise).index + 1; // 1..30
  const shukla = tithi <= 15;
  const purnimanta = shukla || lunar.adhik ? lunar.amanta : (lunar.amanta + 1) % 12;
  const vikram = civil.y + (civil.m <= 4 && lunar.amanta >= 8 ? 56 : 57);

  return {
    civil,
    site,
    vara: weekday(civil),
    sunrise,
    sunset,
    nextSunrise,
    prevSunset,
    moonrise,
    moonset,
    brahma: [addMs(sunrise, -2 * muhurta), addMs(sunrise, -muhurta)],
    limbs,
    tithi,
    shukla,
    lunar,
    purnimanta,
    vikram,
    shaka: vikram - 135,
    ritu: Math.floor(purnimanta / 2), // the season follows the month shown
    solar: solarMonth(A, civil, observer),
    observer,
  };
}

/** Values at one moment: what is current right now. */
export function instant(A, t) {
  const phase = elongation(A, t);
  const tithi = Math.floor(phase / 12) + 1;
  return {
    tithi,
    shukla: tithi <= 15,
    tithiProgress: (phase % 12) / 12,
    phase,
    illumination: A.Illumination(A.Body.Moon, t).phase_fraction,
    nakshatra: LIMBS.nakshatra(A, t),
    yoga: LIMBS.yoga(A, t),
    karana: LIMBS.karana(A, t),
  };
}

/** Where the Sun and Moon stand at `t`: azimuth and apparent altitude, in degrees. */
export function skyPositions(A, t, observer) {
  const at = (body) => {
    const eq = A.Equator(body, t, observer, true, true);
    const horizontal = A.Horizon(t, observer, eq.ra, eq.dec, 'normal');
    return { az: horizontal.azimuth, alt: horizontal.altitude };
  };
  return { sun: at(A.Body.Sun), moon: at(A.Body.Moon) };
}

/** Sun and Moon through the IST civil day, for the day-and-night chart and the sky's paths. */
export function altitudes(A, civil, observer, steps = 96) {
  const start = istMidnight(civil).getTime();
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = new Date(start + (i / steps) * DAY);
    const { sun, moon } = skyPositions(A, t, observer);
    return { t, sun: sun.alt, moon: moon.alt, sunAz: sun.az, moonAz: moon.az };
  });
}

/** The first and last moments the Sun's upper limb shows over the skyline around the place. */
export function ridgeSun(A, day, horizonAt) {
  const above = (ms) => {
    const { sun } = skyPositions(A, new Date(ms), day.observer);
    return sun.alt + 0.27 > horizonAt(sun.az);
  };
  const search = (from, to, step) => {
    for (let t = from; (to - t) * step > 0; t += step) {
      if (!above(t)) continue;
      let fine = t - step;
      const tick = Math.sign(step) * 60e3;
      while (!above(fine) && (t - fine) * step > 0) fine += tick;
      return new Date(fine);
    }
    return null;
  };
  const rise = day.sunrise.getTime() - 20 * 60e3;
  const set = day.sunset.getTime() + 20 * 60e3;
  return { first: search(rise, set, 8 * 60e3), last: search(set, rise, -8 * 60e3) };
}
