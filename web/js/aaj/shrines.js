// The ten shrines whose sky the Today view reads. Kailash is read from Darchen, the pilgrims' base,
// since weather on the summit would mean nothing to anyone walking the kora.
export const SHRINES = [
  { id: 'kedarnath', name: { en: 'Kedarnath', hi: 'केदारनाथ' }, lat: 30.7352, lon: 79.0669, alt: 3583 },
  { id: 'badrinath', name: { en: 'Badrinath', hi: 'बद्रीनाथ' }, lat: 30.7448, lon: 79.4911, alt: 3100 },
  { id: 'gangotri', name: { en: 'Gangotri', hi: 'गंगोत्री' }, lat: 30.9944, lon: 78.9412, alt: 3100 },
  { id: 'yamunotri', name: { en: 'Yamunotri', hi: 'यमुनोत्री' }, lat: 30.9999, lon: 78.4628, alt: 3293 },
  { id: 'tungnath', name: { en: 'Tungnath', hi: 'तुंगनाथ' }, lat: 30.489, lon: 79.2171, alt: 3680 },
  { id: 'kailash', name: { en: 'Kailash · Darchen', hi: 'कैलाश · दार्चेन' }, lat: 30.9833, lon: 81.2833, alt: 4670, fixed: true },
  { id: 'amarnath', name: { en: 'Amarnath', hi: 'अमरनाथ' }, lat: 34.2149, lon: 75.5008, alt: 3888 },
  { id: 'vaishno-devi', name: { en: 'Vaishno Devi', hi: 'वैष्णो देवी' }, lat: 33.0299, lon: 74.9482, alt: 1585 },
  { id: 'manikaran', name: { en: 'Manikaran · Kullu', hi: 'मणिकर्ण · कुल्लू' }, lat: 32.0273, lon: 77.3464, alt: 1760, fixed: true },
  { id: 'kalpa', name: { en: 'Kalpa · Kinnaur', hi: 'कल्पा · किन्नौर' }, lat: 31.537, lon: 78.256, alt: 2960, fixed: true },
];

/** Prefers the coordinates and names of places.json when the content provides them. */
export function withPlaces(places) {
  return SHRINES.map((shrine) => {
    const place = places.get(shrine.id);
    if (!place || shrine.fixed) return shrine;
    const finite = (v) => typeof v === 'number' && Number.isFinite(v);
    return {
      ...shrine,
      name: place.name?.en ? place.name : shrine.name,
      lat: finite(place.lat) ? place.lat : shrine.lat,
      lon: finite(place.lon) ? place.lon : shrine.lon,
      alt: finite(place.alt) ? place.alt : shrine.alt,
    };
  });
}
