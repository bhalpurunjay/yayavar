// Yatra view interface strings. Neutral defaults; a theme's own words come from content/ui-yatra.json.
export const STRINGS = {
  en: {
    loading: 'Loading the map…', noMap: 'There is no map for this theme yet.',
    errWebgl: 'This view needs WebGL2, which is not available here.', errTerrain: 'The relief could not load.',
    noPlaces: 'Places are still on their way.', noRoutes: 'Routes are still on their way.',
    paths: 'Routes', pathsSub: '', showPaths: 'Show routes', hidePaths: 'Hide routes', allPaths: 'All routes',
    stops: '{n} stops', prev: 'Previous stop', next: 'Next stop', play: 'Play the journey',
    pause: 'Pause', exit: 'Leave the journey', stopOf: 'Stop {i} of {n}', wholePath: 'The whole path',
    indicative: 'The drawn line is indicative, not a trekking route.',
    close: 'Close', altitude: '{m} m', story: 'Stories', traditions: 'Shared by many traditions',
    practice: 'Practice', etiquette: 'Etiquette', season: 'When to go', calendar: 'Calendar',
    links: 'Read more', onPaths: 'On these routes', customs: 'Local customs', winterSeat: 'Winter location · this season',
    winterSeatOther: 'Winter location', photo: 'Photo', painting: 'Painting', skyline: 'The horizon from here, drawn from elevation data',
    sunrise: 'Sunrise', sunset: 'Sunset', snowDepth: '{cm} cm snow on ground',
    wClear: 'Clear sky', wCloud: 'Cloudy', wFog: 'Fog', wSnow: 'Snowing', wStorm: 'Thunderstorm', wRain: 'Rain',
    zoomIn: 'Zoom in', zoomOut: 'Zoom out', north: 'Face north', overview: 'Overview',
    help: 'Drag to orbit · right-drag to pan · scroll to zoom · double-click to approach',
    helpTouch: 'Drag to turn · pinch to zoom · two fingers to move · double-tap to approach',
    sheetMore: 'Show more', sheetLess: 'Show less',
    snowline: 'snow above about {m} m', flyHere: 'Fly here',
    brahma: 'Before dawn', dawn: 'Dawn', day: 'Day', dusk: 'Dusk', night: 'Night',
    'kind.temple': 'Temple', 'kind.peak': 'Peak', 'kind.lake': 'Lake', 'kind.village': 'Village', 'kind.cave': 'Cave',
    'kind.glacier': 'Glacier',
    tagShastra: 'Scripture', tagKatha: 'Legend', tagLok: 'Local belief', tagItihas: 'History',
    journeyStats: '≈ {km} km · ↑ {up} m climb · up to {top} m', skyStats: '≈ {km} km in a straight line · up to {top} m',
    darshan: 'Full view', credits: 'Map credits', kapat: 'Closed for winter', descent: 'Watch the move down', ascent: 'Watch the return',
    stopWalk: 'Stop', seatNow: 'Closed for winter · worship continues below', seatOpen: 'Open · back from the winter seat',
  },
  hi: {
    loading: 'नक्शा खुल रहा है…', noMap: 'इस थीम का नक्शा अभी नहीं है।',
    errWebgl: 'इस दृश्य के लिए WebGL2 चाहिए, जो यहाँ उपलब्ध नहीं है।', errTerrain: 'भू-आकृति लोड नहीं हो सकी।',
    noPlaces: 'स्थानों की जानकारी आ रही है।', noRoutes: 'मार्ग आ रहे हैं।',
    paths: 'मार्ग', pathsSub: '', showPaths: 'मार्ग दिखाएँ', hidePaths: 'मार्ग छिपाएँ', allPaths: 'सभी मार्ग',
    stops: '{n} पड़ाव', prev: 'पिछला पड़ाव', next: 'अगला पड़ाव', play: 'यात्रा चलाएँ',
    pause: 'रुकें', exit: 'यात्रा से बाहर', stopOf: 'पड़ाव {i} / {n}', wholePath: 'पूरा पथ',
    indicative: 'रेखा केवल सांकेतिक है, पैदल मार्ग का नक्शा नहीं।',
    close: 'बंद करें', altitude: '{m} मी', story: 'कथाएँ', traditions: 'अनेक परंपराओं से जुड़ा स्थान',
    practice: 'अभ्यास', etiquette: 'शिष्टाचार', season: 'कब जाएँ', calendar: 'कैलेंडर',
    links: 'और पढ़ें', onPaths: 'इन मार्गों पर', customs: 'स्थानीय रीतियाँ', winterSeat: 'सर्दियों का ठिकाना · इन दिनों',
    winterSeatOther: 'सर्दियों का ठिकाना', photo: 'चित्र', painting: 'चित्रकला', skyline: 'यहाँ से क्षितिज, ऊँचाई के आँकड़ों से बना',
    sunrise: 'सूर्योदय', sunset: 'सूर्यास्त', snowDepth: 'ज़मीन पर {cm} सेमी बर्फ़',
    wClear: 'साफ़ आकाश', wCloud: 'बादल', wFog: 'कोहरा', wSnow: 'हिमपात', wStorm: 'आँधी-तूफ़ान', wRain: 'वर्षा',
    zoomIn: 'पास जाएँ', zoomOut: 'दूर जाएँ', north: 'उत्तर की ओर', overview: 'पूरा क्षेत्र',
    help: 'खींचकर घुमाएँ · दायाँ बटन दबाकर सरकाएँ · स्क्रॉल से पास-दूर · दो बार क्लिक से निकट जाएँ',
    helpTouch: 'खींचकर घुमाएँ · दो उँगलियों से पास-दूर और सरकाएँ · दो बार टैप से निकट जाएँ',
    sheetMore: 'और देखें', sheetLess: 'छोटा करें',
    snowline: 'लगभग {m} मी से ऊपर हिम', flyHere: 'यहाँ चलें',
    brahma: 'भोर से पहले', dawn: 'प्रभात', day: 'दिन', dusk: 'संध्या', night: 'रात्रि',
    'kind.temple': 'मंदिर', 'kind.peak': 'शिखर', 'kind.lake': 'सरोवर', 'kind.village': 'गाँव', 'kind.cave': 'गुफा',
    'kind.glacier': 'हिमनद',
    tagShastra: 'शास्त्र', tagKatha: 'कथा', tagLok: 'लोक-मान्यता', tagItihas: 'इतिहास',
    journeyStats: 'लगभग {km} किमी · ↑ {up} मी चढ़ाई · सर्वोच्च {top} मी', skyStats: 'लगभग {km} किमी सीधी दूरी · सर्वोच्च {top} मी',
    darshan: 'पूरा दृश्य', credits: 'मानचित्र श्रेय', kapat: 'सर्दियों में बंद', descent: 'नीचे का स्थानांतरण देखें', ascent: 'वापसी देखें',
    stopWalk: 'रोकें', seatNow: 'सर्दियों में बंद · पूजा नीचे जारी', seatOpen: 'खुला · शीतकालीन स्थान से वापस',
  },
  hl: {
    loading: 'Naksha khul raha hai…', noMap: 'Is theme ka naksha abhi nahi hai.',
    errWebgl: 'Is view ke liye WebGL2 chahiye, jo yahan nahi mil raha.', errTerrain: 'Naksha load nahi ho paaya.',
    noPlaces: 'Jagahon ki jaankari aa rahi hai.', noRoutes: 'Raaste aa rahe hain.',
    paths: 'Raaste', pathsSub: '', showPaths: 'Raaste dikhao', hidePaths: 'Raaste chhupao', allPaths: 'Saare raaste',
    stops: '{n} padaav', prev: 'Pichhla padaav', next: 'Agla padaav', play: 'Yatra chalao',
    pause: 'Roko', exit: 'Yatra se bahar', stopOf: 'Padaav {i} / {n}', wholePath: 'Poora path',
    indicative: 'Yeh rekha bas andaaza hai, trekking route nahi.',
    close: 'Band karo', altitude: '{m} m', story: 'Kahaaniyan', traditions: 'Kai paramparaon se juda',
    practice: 'Abhyaas', etiquette: 'Shishtachaar', season: 'Kab jaayein', calendar: 'Calendar',
    links: 'Aur padho', onPaths: 'In raaston par', customs: 'Sthaaniya reetiyan', winterSeat: 'Sardiyon ka thikana · abhi',
    winterSeatOther: 'Sardiyon ka thikana', photo: 'Photo', painting: 'Painting', skyline: 'Yahan se kshitij, elevation data se bana',
    sunrise: 'Suryoday', sunset: 'Suryast', snowDepth: 'Zameen par {cm} cm barf',
    wClear: 'Saaf aasmaan', wCloud: 'Baadal', wFog: 'Kohra', wSnow: 'Barf gir rahi hai', wStorm: 'Aandhi-toofan', wRain: 'Baarish',
    zoomIn: 'Paas jao', zoomOut: 'Door jao', north: 'Uttar ki taraf', overview: 'Poora area',
    help: 'Kheench ke ghumao · right-drag se sarkao · scroll se paas-door · double-click se nazdeek jao',
    helpTouch: 'Kheench ke ghumao · do ungli se paas-door aur sarkao · double-tap se nazdeek jao',
    sheetMore: 'Aur dekho', sheetLess: 'Chhota karo',
    snowline: 'lagbhag {m} m se upar barf', flyHere: 'Yahan chalo',
    brahma: 'Bhor se pehle', dawn: 'Subah', day: 'Din', dusk: 'Sandhya', night: 'Raat',
    'kind.temple': 'Mandir', 'kind.peak': 'Shikhar', 'kind.lake': 'Sarovar', 'kind.village': 'Gaon', 'kind.cave': 'Gufa',
    'kind.glacier': 'Glacier',
    tagShastra: 'Shastra', tagKatha: 'Katha', tagLok: 'Lok-manyata', tagItihas: 'Itihas',
    journeyStats: 'lagbhag {km} km · ↑ {up} m chadhai · sabse ooncha {top} m', skyStats: 'lagbhag {km} km seedhi doori · sabse ooncha {top} m',
    darshan: 'Poora nazaara', credits: 'Map credits', kapat: 'Sardiyon mein band', descent: 'Neeche jaana dekhein', ascent: 'Wapsi dekhein',
    stopWalk: 'Rokein', seatNow: 'Sardiyon mein band · pooja neeche jaari', seatOpen: 'Khula · sardiyon ke thikane se wapas',
  },
};

export function translator(lang, theme) {
  const find = (key) => {
    const own = theme?.[key];
    return own?.[lang()] ?? own?.en ?? STRINGS[lang()]?.[key] ?? STRINGS.en[key];
  };
  const tr = (key, vars) => {
    let text = find(key) ?? key;
    if (vars) for (const [k, v] of Object.entries(vars)) text = text.replace(`{${k}}`, v);
    return text;
  };
  tr.find = find;
  return tr;
}
