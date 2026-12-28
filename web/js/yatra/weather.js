// Current conditions from Open-Meteo (cached for 30 minutes per place).
const TTL = 30 * 60 * 1000;
const cache = new Map();

export function weatherFor(place) {
  const hit = cache.get(place.id);
  if (hit && Date.now() - hit.at < TTL) return hit.promise;
  const params = new URLSearchParams({
    latitude: place.lat.toFixed(4),
    longitude: place.lon.toFixed(4),
    current: 'temperature_2m,weather_code,snowfall,snow_depth',
    timezone: 'auto',
  });
  if (place.alt) params.set('elevation', String(Math.round(place.alt)));
  // The request is cached and shared by card re-renders, so a re-render must not cancel it.
  const promise = fetch(`https://api.open-meteo.com/v1/forecast?${params}`, { signal: AbortSignal.timeout(15000), referrerPolicy: 'no-referrer' })
    .then((r) => {
      if (!r.ok) throw new Error(`weather ${r.status}`);
      return r.json();
    })
    .then(({ current }) => ({
      temperature: current?.temperature_2m,
      code: current?.weather_code,
      snowfall: current?.snowfall,
      snowDepth: current?.snow_depth, // metres
    }));
  promise.catch(() => cache.delete(place.id));
  if (cache.size > 120) cache.clear();
  cache.set(place.id, { at: Date.now(), promise });
  return promise;
}

export function weatherKind(code) {
  if (code === 0) return 'clear';
  if (code <= 3) return 'cloud';
  if (code === 45 || code === 48) return 'fog';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if (code >= 95) return 'storm';
  if (code >= 51) return 'rain';
  return 'cloud';
}
