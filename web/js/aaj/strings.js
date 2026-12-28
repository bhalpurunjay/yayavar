// Names and interface text for the Today view. Hindi and Hinglish are written natively, not translated word for word.
// These are neutral defaults; a theme overrides any key of UI in its content/ui-aaj.json.

const L = (en, hi, hl) => ({ en, hi, hl });
const zip = (en, hi, hl = en) => en.map((value, i) => L(value, hi[i], hl[i]));

export const TITHI = zip(
  ['Pratipada', 'Dwitiya', 'Tritiya', 'Chaturthi', 'Panchami', 'Shashthi', 'Saptami', 'Ashtami', 'Navami', 'Dashami',
    'Ekadashi', 'Dwadashi', 'Trayodashi', 'Chaturdashi'],
  ['प्रतिपदा', 'द्वितीया', 'तृतीया', 'चतुर्थी', 'पंचमी', 'षष्ठी', 'सप्तमी', 'अष्टमी', 'नवमी', 'दशमी',
    'एकादशी', 'द्वादशी', 'त्रयोदशी', 'चतुर्दशी'],
  ['Padwa', 'Dooj', 'Teej', 'Chauth', 'Panchami', 'Shashthi', 'Saptami', 'Ashtami', 'Navami', 'Dashami',
    'Ekadashi', 'Dwadashi', 'Teras', 'Chaudas'],
);
export const PURNIMA = L('Purnima', 'पूर्णिमा', 'Poornima');
export const AMAVASYA = L('Amavasya', 'अमावस्या', 'Amavas');
export const tithiName = (n) => (n === 15 ? PURNIMA : n === 30 ? AMAVASYA : TITHI[(n - 1) % 15]);

/** The lang attribute for a name that may be in Devanagari, so spacing and fonts treat it right. */
export const devaLang = (text) => (/[\u0900-\u097F]/.test(text || '') ? 'hi' : null);

export const PAKSHA = [L('Shukla Paksha', 'शुक्ल पक्ष', 'Shukla Paksh'), L('Krishna Paksha', 'कृष्ण पक्ष', 'Krishna Paksh')];

export const NAKSHATRA = zip(
  ['Ashwini', 'Bharani', 'Krittika', 'Rohini', 'Mrigashira', 'Ardra', 'Punarvasu', 'Pushya', 'Ashlesha', 'Magha',
    'Purva Phalguni', 'Uttara Phalguni', 'Hasta', 'Chitra', 'Swati', 'Vishakha', 'Anuradha', 'Jyeshtha', 'Mula',
    'Purva Ashadha', 'Uttara Ashadha', 'Shravana', 'Dhanishta', 'Shatabhisha', 'Purva Bhadrapada', 'Uttara Bhadrapada', 'Revati'],
  ['अश्विनी', 'भरणी', 'कृत्तिका', 'रोहिणी', 'मृगशिरा', 'आर्द्रा', 'पुनर्वसु', 'पुष्य', 'आश्लेषा', 'मघा',
    'पूर्वा फाल्गुनी', 'उत्तरा फाल्गुनी', 'हस्त', 'चित्रा', 'स्वाति', 'विशाखा', 'अनुराधा', 'ज्येष्ठा', 'मूल',
    'पूर्वाषाढ़ा', 'उत्तराषाढ़ा', 'श्रवण', 'धनिष्ठा', 'शतभिषा', 'पूर्वा भाद्रपद', 'उत्तरा भाद्रपद', 'रेवती'],
);

export const YOGA = zip(
  ['Vishkambha', 'Priti', 'Ayushman', 'Saubhagya', 'Shobhana', 'Atiganda', 'Sukarma', 'Dhriti', 'Shula', 'Ganda',
    'Vriddhi', 'Dhruva', 'Vyaghata', 'Harshana', 'Vajra', 'Siddhi', 'Vyatipata', 'Variyan', 'Parigha', 'Shiva', 'Siddha',
    'Sadhya', 'Shubha', 'Shukla', 'Brahma', 'Indra', 'Vaidhriti'],
  ['विष्कम्भ', 'प्रीति', 'आयुष्मान', 'सौभाग्य', 'शोभन', 'अतिगण्ड', 'सुकर्मा', 'धृति', 'शूल', 'गण्ड',
    'वृद्धि', 'ध्रुव', 'व्याघात', 'हर्षण', 'वज्र', 'सिद्धि', 'व्यतीपात', 'वरीयान्', 'परिघ', 'शिव', 'सिद्ध',
    'साध्य', 'शुभ', 'शुक्ल', 'ब्रह्म', 'इन्द्र', 'वैधृति'],
);

export const KARANA = zip(
  ['Bava', 'Balava', 'Kaulava', 'Taitila', 'Gara', 'Vanija', 'Vishti', 'Shakuni', 'Chatushpada', 'Naga', 'Kimstughna'],
  ['बव', 'बालव', 'कौलव', 'तैतिल', 'गर', 'वणिज', 'विष्टि', 'शकुनि', 'चतुष्पाद', 'नाग', 'किंस्तुघ्न'],
);

export const VARA = zip(
  ['Ravivara', 'Somavara', 'Mangalavara', 'Budhavara', 'Guruvara', 'Shukravara', 'Shanivara'],
  ['रविवार', 'सोमवार', 'मंगलवार', 'बुधवार', 'गुरुवार', 'शुक्रवार', 'शनिवार'],
  ['Ravivaar', 'Somvaar', 'Mangalvaar', 'Budhvaar', 'Guruvaar', 'Shukravaar', 'Shanivaar'],
);

/** Lunar months, Chaitra first. */
export const MONTH = zip(
  ['Chaitra', 'Vaishakha', 'Jyeshtha', 'Ashadha', 'Shravana', 'Bhadrapada', 'Ashwin', 'Kartika', 'Margashirsha', 'Pausha', 'Magha', 'Phalguna'],
  ['चैत्र', 'वैशाख', 'ज्येष्ठ', 'आषाढ़', 'श्रावण', 'भाद्रपद', 'आश्विन', 'कार्तिक', 'मार्गशीर्ष', 'पौष', 'माघ', 'फाल्गुन'],
  ['Chaitra', 'Vaishakh', 'Jyeshth', 'Ashadh', 'Shravan', 'Bhadon', 'Ashwin', 'Kartik', 'Margshirsh', 'Paush', 'Maagh', 'Phagun'],
);
export const ADHIK = L('Adhik', 'अधिक', 'Adhik');

export const RASHI = zip(
  ['Mesha', 'Vrishabha', 'Mithuna', 'Karka', 'Simha', 'Kanya', 'Tula', 'Vrishchika', 'Dhanu', 'Makara', 'Kumbha', 'Meena'],
  ['मेष', 'वृष', 'मिथुन', 'कर्क', 'सिंह', 'कन्या', 'तुला', 'वृश्चिक', 'धनु', 'मकर', 'कुम्भ', 'मीन'],
);

export const RITU = zip(
  ['Vasant', 'Grishma', 'Varsha', 'Sharad', 'Hemant', 'Shishir'],
  ['वसंत', 'ग्रीष्म', 'वर्षा', 'शरद', 'हेमंत', 'शिशिर'],
);

export const UI = {
  today: L('Today', 'आज का दिन', 'Aaj ka din'),
  fiveLimbs: L('The five limbs of the day', 'दिन के पाँच अंग', 'Din ke paanch ang'),
  otherLimbs: L('Nakshatra, yoga and karana', 'नक्षत्र, योग और करण', 'Nakshatra, yog aur karan'),
  lunarMonth: L('Lunar month', 'चांद्र मास', 'Chandra maas'),
  udaya: L('The day’s tithi, at sunrise: {x}', 'उदया तिथि (सूर्योदय पर): {x}', 'Udaya tithi (sooryoday par): {x}'),
  ridgeSun: L('Sun over the skyline', 'क्षितिज के ऊपर धूप', 'Skyline ke upar dhoop'),
  ridgeShort: L('skyline', 'क्षितिज', 'skyline'),
  brahmaShort: L('brahma', 'ब्रह्म', 'brahma'),
  viewFrom: L('The view from {p}, looking south', '{p} से दक्षिण की ओर का दृश्य', '{p} se dakshin ki taraf ka nazaara'),
  east: L('East', 'पूर्व', 'Poorab'),
  west: L('West', 'पश्चिम', 'Pashchim'),
  scrubHint: L('drag to move the light', 'रोशनी बदलने के लिए उँगली खिसकाएँ', 'roshni badalne ke liye khiskaao'),
  wintersAt: L('winters at {p}', 'सर्दियों में: {p}', 'sardiyon mein: {p}'),
  colAltitude: L('Altitude', 'ऊँचाई', 'Oonchai'),
  colPlace: L('Place', 'स्थान', 'Jagah'),
  colSky: L('Sky', 'आसमान', 'Aasmaan'),
  colSnow: L('Snow', 'बर्फ़', 'Barf'),
  colTemp: L('Now', 'अभी', 'Abhi'),
  seeSky: L('See its sky above', 'ऊपर इसका आकाश देखें', 'Upar iska aasmaan dekho'),
  tithi: L('Tithi', 'तिथि', 'Tithi'),
  nakshatra: L('Nakshatra', 'नक्षत्र', 'Nakshatra'),
  yoga: L('Yoga', 'योग', 'Yog'),
  karana: L('Karana', 'करण', 'Karan'),
  till: L('till {t}', '{t} तक', '{t} tak'),
  thenNext: L('then {x}', 'फिर {x}', 'phir {x}'),
  tomorrow: L('tomorrow', 'कल', 'kal'),
  purnimanta: L('Purnimanta', 'पूर्णिमांत', 'Purnimanta'),
  vikram: L('Vikram Samvat', 'विक्रम संवत्', 'Vikram Samvat'),
  shaka: L('Shaka', 'शक', 'Shaka'),
  ritu: L('season', 'ऋतु', 'ritu'),
  solar: L('Solar month', 'सौर मास', 'Saur maas'),
  gateDay: L('सौर', 'सौर', 'सौर'),
  gateNote: L('{r} Sankranti on {d}', '{d} को {r} संक्रांति से', '{d} ko {r} Sankranti se'),
  sunrise: L('Sunrise', 'सूर्योदय', 'Sooryoday'),
  sunset: L('Sunset', 'सूर्यास्त', 'Sooryast'),
  moonrise: L('Moonrise', 'चंद्रोदय', 'Chandroday'),
  moonset: L('Moonset', 'चंद्रास्त', 'Chandrast'),
  brahma: L('Brahma muhurta', 'ब्रह्म मुहूर्त', 'Brahma muhurat'),
  none: L('none today', 'आज नहीं', 'aaj nahi'),
  dham: L('Sky at', 'स्थान', 'Sthaan'),
  chooseDham: L('Choose a place', 'स्थान चुनें', 'Jagah chuno'),
  approx: L('Approximate · IST', 'अनुमानित · भारतीय समय', 'Lagbhag · IST'),
  approxLong: L(
    'Computed on this device with Astronomy Engine (Lahiri ayanamsa). Times assume a flat horizon. Panchangs differ by a few minutes, so follow your family’s or temple’s panchang for observances.',
    'यह गणना इसी डिवाइस पर Astronomy Engine से (लाहिरी अयनांश) होती है। समय समतल क्षितिज मानकर हैं। पंचांगों में कुछ मिनट का अंतर होता है, व्रत-पर्व के लिए अपने कुल या मंदिर के पंचांग को मानें।',
    'Yeh hisaab isi device par Astronomy Engine se hota hai (Lahiri ayanamsa). Samay flat horizon maankar hain. Panchangon mein kuch minute ka farak hota hai, vrat-tyohar ke liye apne kul ya mandir ka panchang maanein.'),
  illumination: L('{p}% lit', '{p}% प्रकाशित', '{p}% roshan'),
  nowLabel: L('now', 'अभी', 'abhi'),
  beforeSunrise: L('By panchang reckoning, it is still {v} until sunrise.', 'पंचांग के अनुसार सूर्योदय तक अभी {v} ही है।', 'Panchang ke hisaab se sooryoday tak abhi {v} hi hai.'),
  beforeSunriseShort: L('Still {v} until sunrise', 'सूर्योदय तक अभी {v}', 'Sooryoday tak abhi {v}'),
  dayCycle: L('Sun and moon through the day', 'दिन भर सूर्य और चंद्र', 'Din bhar sooraj aur chaand'),
  sun: L('Sun', 'सूर्य', 'Sooraj'),
  moon: L('Moon', 'चंद्र', 'Chaand'),
  purnimaShort: L('Purnima', 'पूर्णिमा', 'Poornima'),
  amavasyaShort: L('Amavasya', 'अमावस्या', 'Amavas'),
  reflect: L('The tithi and the season', 'तिथि और ऋतु', 'Tithi aur ritu'),
  todayTithi: L('Today’s tithi · at sunrise', 'उदया तिथि · सूर्योदय के समय', 'Udaya tithi · sooryoday ke samay'),
  nowTithi: L('Tithi now', 'अभी की तिथि', 'Abhi ki tithi'),
  thisMonth: L('This month', 'इस महीने', 'Is mahine'),
  verse: L('A verse for this hour', 'इस पहर का श्लोक', 'Is pehar ka shlok'),
  winterTitle: L('Winter seats', 'शीतकालीन गद्दी', 'Sheetkaalin gaddi'),
  winterLead: L('Where worship moves for the winter.', 'सर्दियों में पूजा कहाँ होती है।', 'Sardiyon mein pooja kahaan hoti hai.'),
  summerTitle: L('Pilgrimage season', 'यात्रा का समय', 'Yatra ka samay'),
  summerLead: L('Dates change every year; check official sources before you go.', 'तिथियाँ हर साल बदलती हैं; चलने से पहले आधिकारिक सूचना देखें।', 'Tareekhein har saal badalti hain; chalne se pehle official soochna dekho.'),
  openInYatra: L('See on the yatra map', 'यात्रा-मानचित्र पर देखें', 'Yatra map par dekho'),
  weatherTitle: L('Weather', 'मौसम', 'Mausam'),
  weatherLead: L('Highest first. Tap a place and the sky and panchang above follow it.', 'सबसे ऊँचे स्थान पहले। किसी को चुनें, ऊपर का आकाश और पंचांग उसी के अनुसार होंगे।', 'Sabse ooncha pehle. Kisi ko chuno, upar ka aasmaan aur panchang usi ke hisaab se hoga.'),
  feels: L('feels {t}', 'महसूस {t}', 'mehsoos {t}'),
  snowDepth: L('snow on ground {v}', 'ज़मीन पर बर्फ़ {v}', 'zameen par barf {v}'),
  noSnow: L('no snow lying', 'ज़मीन पर बर्फ़ नहीं', 'zameen par barf nahi'),
  updated: L('Model time {t} · fetched {f}', 'अनुमान का समय {t} · लिया गया {f}', 'Model time {t} · liya {f}'),
  estimates: L('Model estimates from a weather model at each place’s elevation, not observations and not safety advice. Check official advisories before travelling.',
    'ये मौसम-मॉडल के अनुमान हैं, मापे गए आँकड़े या सुरक्षा-सलाह नहीं। यात्रा से पहले आधिकारिक सूचना देखें।',
    'Yeh weather model ke andaaze hain, asli reading ya safety salah nahi. Yatra se pehle official soochna dekho.'),
  offline: L('Offline. Live weather appears when you are back online.', 'ऑफ़लाइन। इंटरनेट जुड़ते ही ताज़ा मौसम दिखेगा।', 'Offline ho. Internet judte hi taaza mausam dikhega.'),
  offlineCached: L('Offline. Showing the last forecast fetched at {f}.', 'ऑफ़लाइन। {f} पर लिया गया पिछला अनुमान दिखा रहे हैं।', 'Offline ho. {f} wala pichhla andaaza dikha rahe hain.'),
  onlineOff: L('Online data is turned off (About → Use online data).', 'ऑनलाइन जानकारी बंद है (आभार → ऑनलाइन जानकारी लें)।', 'Online data band hai (About → Online jaankari lo).'),
  failed: L('The weather service did not answer. Retrying later.', 'मौसम सेवा से उत्तर नहीं मिला। थोड़ी देर में फिर कोशिश होगी।', 'Weather service se jawab nahi aaya. Thodi der mein phir try karenge.'),
  loading: L('Fetching the weather…', 'मौसम पूछ रहे हैं…', 'Mausam pooch rahe hain…'),
  refresh: L('Refresh', 'ताज़ा करें', 'Refresh'),
  attribution: L('Weather data by Open-Meteo.com', 'मौसम के आँकड़े: Open-Meteo.com', 'Mausam data: Open-Meteo.com'),
  customsTitle: L('This month’s customs and festivals', 'इस महीने की रीतियाँ और पर्व', 'Is mahine ki reet aur parv'),
  customsLead: L('From the Lok gallery, the practices that belong to these weeks.', 'लोक-दीर्घा से, इन्हीं दिनों की परंपराएँ।', 'Lok gallery se, inhi dinon ki paramparayein.'),
  seeAll: L('Open the Lok gallery', 'लोक-दीर्घा खोलें', 'Lok gallery kholo'),
  customsMissing: L('The customs are still being gathered.', 'रीतियाँ अभी सँजोई जा रही हैं।', 'Reetiyan abhi ikattha ho rahi hain.'),
  portalsTitle: L('Before you set out', 'यात्रा से पहले', 'Yatra se pehle'),
  portalsNoteLater: L(
    'Dates, registration and advisories change every season. Please rely on official sources.',
    'तिथियाँ, पंजीकरण और सूचनाएँ हर साल बदलती हैं। आधिकारिक सूचना पर ही भरोसा करें।',
    'Tareekhein, registration aur advisory har season badalti hain. Official soochna par hi bharosa karo.'),
  astroError: L('The astronomy engine could not load, so the panchang is unavailable.', 'खगोल-गणना लोड नहीं हो सकी, इसलिए पंचांग उपलब्ध नहीं है।', 'Astronomy engine load nahi hua, isliye panchang abhi nahi dikh sakta.'),
  exploreHint: L('Turn the ring to visit other nights', 'दूसरी रातें देखने के लिए वलय घुमाएँ', 'Doosri raatein dekhne ke liye ring ghumao'),
  backToNow: L('Back to now', 'अभी की तिथि पर लौटें', 'Abhi wali tithi par aao'),
  preview: L('a look at another night', 'किसी और रात की झलक', 'kisi aur raat ki jhalak'),
  freshSnow: L('fresh {v} in {m} min', '{m} मिनट में {v} नई बर्फ़', '{m} min mein {v} nayi barf'),
  openPanchang: L('Open the panchang', 'पंचांग खोलें', 'Panchang kholo'),
  close: L('Close', 'बंद करें', 'Band karo'),
};

/** WMO weather codes grouped into a glyph kind and a label. */
export function weatherKind(code) {
  if (code === 0) return ['clear', L('Clear sky', 'साफ़ आसमान', 'Saaf aasmaan')];
  if (code === 1) return ['clear', L('Mostly clear', 'लगभग साफ़', 'Lagbhag saaf')];
  if (code === 2) return ['partly', L('Partly cloudy', 'हल्के बादल', 'Halke baadal')];
  if (code === 3) return ['cloudy', L('Overcast', 'घने बादल', 'Ghane baadal')];
  if (code === 45 || code === 48) return ['fog', L('Fog', 'कोहरा', 'Kohra')];
  if (code >= 51 && code <= 57) return ['drizzle', L('Drizzle', 'फुहार', 'Phuhaar')];
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return ['rain', L('Rain', 'बारिश', 'Baarish')];
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return ['snow', L('Snow', 'बर्फ़बारी', 'Barfbaari')];
  if (code >= 95) return ['storm', L('Thunderstorm', 'आँधी-बिजली', 'Aandhi-bijli')];
  return ['cloudy', L('Cloudy', 'बादल', 'Baadal')];
}
