// The places whose sky the Today view reads: the theme's list (ui-aaj.json "shrines"), or else its
// home. Names and coordinates come from places.json when it has them, except for "fixed" entries.
const UJJAIN = { id: 'ujjain', name: { en: 'Ujjain', hi: 'उज्जैन' }, lat: 23.1765, lon: 75.7885, alt: 491 };
const finite = (v) => typeof v === 'number' && Number.isFinite(v);

const merge = (entry, place) => (!place || entry.fixed ? entry : {
  ...entry,
  name: place.name?.en ? place.name : entry.name,
  lat: finite(place.lat) ? place.lat : entry.lat,
  lon: finite(place.lon) ? place.lon : entry.lon,
  alt: finite(place.alt) ? place.alt : entry.alt,
});

export function watchedPlaces(list, places, home) {
  return findPlaces(list, places, home).map((p) => ({ ...p, name: { ...p.name, hi: p.name.hi || p.name.en } }));
}

function findPlaces(list, places, home) {
  const entries = (Array.isArray(list) ? list : []).filter((entry) => entry?.id)
    .map((entry) => merge(entry, places.get(entry.id)))
    .filter((entry) => entry.name && finite(entry.lat) && finite(entry.lon));
  if (entries.length) return entries;
  const own = places.get(home?.place);
  if (own?.name && finite(own.lat) && finite(own.lon)) return [own];
  if (finite(home?.lat) && finite(home?.lon)) return [{ id: home.place || 'home', name: { en: 'Home', hi: 'घर' }, lat: home.lat, lon: home.lon }];
  return [UJJAIN];
}

/** "3,583 m", or nothing when the altitude is unknown. */
export const metres = (alt) => (finite(alt) ? `${alt.toLocaleString('en-IN')} m` : '');
