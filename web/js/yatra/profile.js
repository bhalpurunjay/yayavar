// The walked line's height along the journey: samples for the journey bar, and where a traveller is on a leg.

const STEP = 0.8; // km between samples

/** Cumulative lengths of a [[x, z], ...] line. */
export function measure(line) {
  const acc = [0];
  for (let i = 1; i < line.length; i++) acc.push(acc[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  return acc;
}

/** Point at fraction u (0..1) along a measured line. */
export function pointAt(line, acc, u) {
  const d = Math.max(0, Math.min(1, u)) * acc[acc.length - 1];
  let lo = 0, hi = acc.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (acc[mid] <= d) lo = mid;
    else hi = mid;
  }
  const t = (d - acc[lo]) / (acc[hi] - acc[lo] || 1);
  return [line[lo][0] + (line[hi][0] - line[lo][0]) * t, line[lo][1] + (line[hi][1] - line[lo][1]) * t];
}

/**
 * Heights (metres) by distance (km) along the legs. Arced legs (no walking route) are drawn
 * as straight dashed links between the two altitudes and add no climb.
 */
export function journeyProfile(legs, stops, heightAt) {
  const altitude = (place, x, z) => place?.alt ?? Math.round(heightAt(x, z));
  const samples = [];
  const marks = [];
  let d = 0, climb = 0;
  legs.forEach((leg, i) => {
    const acc = measure(leg.line);
    const length = acc[acc.length - 1];
    if (i === 0) marks.push({ d: 0, alt: altitude(stops[0], ...leg.line[0]) });
    if (leg.arc) {
      samples.push({ d, alt: marks[marks.length - 1].alt, arc: true }, { d: d + length, alt: altitude(stops[i + 1], ...leg.b), arc: true });
    } else {
      const n = Math.max(2, Math.ceil(length / STEP));
      const heights = [];
      for (let s = 0; s <= n; s++) heights.push(heightAt(...pointAt(leg.line, acc, s / n)));
      // Light smoothing keeps the climb honest: elevation data is noisy in narrow gorges.
      const smooth = heights.map((h, s) => (s && s < n ? (heights[s - 1] + 2 * h + heights[s + 1]) / 4 : h));
      smooth.forEach((h, s) => {
        samples.push({ d: d + (length * s) / n, alt: h });
        if (s) climb += Math.max(0, h - smooth[s - 1]);
      });
    }
    d += length;
    marks.push({ d, alt: altitude(stops[i + 1], ...leg.b) });
  });
  const heights = [...samples.map((s) => s.alt), ...marks.map((m) => m.alt)];
  return {
    samples, marks, total: d || 1, climb,
    walked: legs.some((leg) => !leg.arc),
    min: Math.min(...heights), max: Math.max(...heights),
  };
}
