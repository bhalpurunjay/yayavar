// Words for the darshan view. These are the neutral defaults; a theme overrides any key in its
// content/ui-darshan.json (names for its fire, water, lamps, places and so on).
export const S = {
  scene: { en: 'A living landscape', hi: 'सजीव दृश्य', hl: 'Jeevant nazaara' },
  fire: { en: 'Hearth', hi: 'अलाव', hl: 'Alaav' },
  fireRoman: { en: '', hi: '', hl: '' },
  fireButton: { en: 'Hearth: keep the laptop awake', hi: 'अलाव: लैपटॉप जगाए रखें', hl: 'Alaav: laptop jagaye rakho' },
  fireButtonWeb: { en: 'Hearth: keep the screen on', hi: 'अलाव: स्क्रीन जगाए रखें', hl: 'Alaav: screen jagaye rakho' },
  awake: { en: 'Keeping your laptop awake', hi: 'लैपटॉप जाग रहा है', hl: 'Laptop jaag raha hai' },
  onAc: { en: 'mains power', hi: 'बिजली से', hl: 'charger pe' },
  onBattery: { en: 'battery {n}%', hi: 'बैटरी {n}%', hl: 'battery {n}%' },
  onBatteryUnknown: { en: 'on battery', hi: 'बैटरी पर', hl: 'battery pe' },
  banked: { en: 'Resting. The laptop may sleep', hi: 'आग शांत है। लैपटॉप सो सकता है', hl: 'Aag shaant hai. Laptop so sakta hai' },
  preview: { en: 'A preview of the flame', hi: 'लौ की झलक', hl: 'Lau ki jhalak' },
  previewToast: {
    en: 'This is a preview. Open Yayavar.exe to keep the laptop awake.',
    hi: 'यह झलक है। लैपटॉप जगाए रखने के लिए Yayavar.exe खोलें।',
    hl: 'Yeh jhalak hai. Laptop jagaye rakhne ke liye Yayavar.exe kholo.',
  },
  bankHint: { en: 'Click to bank', hi: 'शांत करने के लिए दबाएँ', hl: 'Shaant karne ke liye click karo' },
  lightHint: { en: 'Click to light', hi: 'जगाने के लिए दबाएँ', hl: 'Jagane ke liye click karo' },
  tapBank: { en: 'Tap to bank', hi: 'शांत करने के लिए छुएँ', hl: 'Shaant karne ke liye tap karo' },
  tapLight: { en: 'Tap to light', hi: 'जगाने के लिए छुएँ', hl: 'Jagane ke liye tap karo' },
  awakeWeb: { en: 'Screen stays on while open', hi: 'खुला रहने तक स्क्रीन जलती रहेगी', hl: 'Khula rahe tab tak screen on' },
  bankedWeb: { en: 'Resting. The screen may sleep', hi: 'आग शांत है। स्क्रीन बंद हो सकती है', hl: 'Aag shaant hai. Screen band ho sakti hai' },
  unsupportedWeb: {
    en: 'This browser cannot keep the screen on',
    hi: 'यह ब्राउज़र स्क्रीन को जगाए नहीं रख सकता',
    hl: 'Yeh browser screen on nahi rakh sakta',
  },
  sheetToggle: { en: 'Show or hide details', hi: 'विवरण दिखाएँ या छिपाएँ', hl: 'Details dikhao ya chhupao' },
  bellButton: { en: 'Ring the bell (B)', hi: 'घंटी बजाएँ (B)', hl: 'Ghanti bajao (B)' },
  lamp: { en: 'Float a light', hi: 'दीप बहाएँ', hl: 'Roshni bahao' },
  lampSub: { en: '', hi: '', hl: '' },
  lampButton: { en: 'Float a light on the water (D)', hi: 'पानी पर दीप बहाएँ (D)', hl: 'Paani par roshni bahao (D)' },
  walkLead: { en: 'Walk there', hi: 'वहाँ चलें', hl: 'Wahan chalo' },
  walk: { en: '', hi: '', hl: '' },
  photo: { en: 'Photograph', hi: 'छायाचित्र', hl: 'Photo' },
  paintedName: { en: '', hi: '', hl: '' },
  paintedRegion: { en: 'A painted view, until photographs arrive', hi: 'चित्रित दृश्य, जब तक छायाचित्र न आएँ', hl: 'Painted drishya, jab tak photos na aayein' },
  skyRegion: { en: 'The sky of this hour', hi: 'इस पहर का आकाश', hl: 'Is pehar ka aasmaan' },
  winterSeat: { en: 'In winter', hi: 'सर्दियों में', hl: 'Sardiyon mein' },
  moonLabel: { en: "Today's moon", hi: 'आज का चंद्रमा', hl: 'Aaj ka chaand' },
  lit: { en: 'lit', hi: 'प्रकाशित', hl: 'roshan' },
  hintLead: { en: 'Touch the water', hi: 'पानी को छुएँ', hl: 'Paani ko chhuo' },
  hintLamp: { en: 'Float a light', hi: 'दीप बहाएँ', hl: 'Roshni bahao' },
  hintBell: { en: 'Ring the bell', hi: 'घंटी', hl: 'Ghanti' },
  hintFire: { en: 'Tend the fire', hi: 'अलाव', hl: 'Alaav' },
  hintSound: { en: 'Sound', hi: 'ध्वनि', hl: 'Awaaz' },
  hintMauna: { en: 'Mauna', hi: 'मौन', hl: 'Maun' },
  touchHint: {
    en: 'Tap the water, the bell or the fire',
    hi: 'पानी, घंटी या अलाव को छुएँ',
    hl: 'Paani, ghanti ya alaav ko chhuo',
  },
  touchHintDry: { en: 'Tap the bell or the fire', hi: 'घंटी या अलाव को छुएँ', hl: 'Ghanti ya alaav ko chhuo' },
};

/** The defaults with the theme's words laid over them. */
export function themeStrings(ui) {
  const words = { ...S };
  for (const [key, value] of Object.entries(ui || {})) {
    if (key in S && value && typeof value === 'object') words[key] = value;
  }
  return words;
}

export const PHASES = [
  { en: 'New moon', hi: 'अमावस का चाँद', hl: 'Amavas ka chaand' },
  { en: 'Waxing crescent', hi: 'बढ़ता बालचंद्र', hl: 'Badhta patla chaand' },
  { en: 'First quarter', hi: 'आधा बढ़ता चाँद', hl: 'Aadha badhta chaand' },
  { en: 'Waxing gibbous', hi: 'बढ़ता चाँद', hl: 'Badhta chaand' },
  { en: 'Full moon', hi: 'पूरा चाँद', hl: 'Poora chaand' },
  { en: 'Waning gibbous', hi: 'घटता चाँद', hl: 'Ghat-ta chaand' },
  { en: 'Last quarter', hi: 'आधा घटता चाँद', hl: 'Aadha ghat-ta chaand' },
  { en: 'Waning crescent', hi: 'ढलता बालचंद्र', hl: 'Dhalta patla chaand' },
];
