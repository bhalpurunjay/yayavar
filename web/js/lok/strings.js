// Interface text for the Lok view. These are the neutral defaults; a theme overrides any key in its
// content/ui-lok.json (its eyebrow, its introduction, its names for the paths and so on).
const L = (en, hi, hl) => ({ en, hi, hl });

/** The paths of customs.json, in the order they are offered. */
export const GROUP_ORDER = ['devta', 'parv', 'jagar', 'jeevan', 'tapas', 'yatra', 'katha'];

export const MONTHS = [
  L('January', 'जनवरी', 'January'), L('February', 'फ़रवरी', 'February'), L('March', 'मार्च', 'March'),
  L('April', 'अप्रैल', 'April'), L('May', 'मई', 'May'), L('June', 'जून', 'June'), L('July', 'जुलाई', 'July'),
  L('August', 'अगस्त', 'August'), L('September', 'सितंबर', 'September'), L('October', 'अक्तूबर', 'October'),
  L('November', 'नवंबर', 'November'), L('December', 'दिसंबर', 'December'),
];

export const MONTHS_SHORT = [
  L('Jan', 'जन', 'Jan'), L('Feb', 'फ़र', 'Feb'), L('Mar', 'मार्च', 'Mar'), L('Apr', 'अप्रै', 'Apr'), L('May', 'मई', 'May'), L('Jun', 'जून', 'Jun'),
  L('Jul', 'जुला', 'Jul'), L('Aug', 'अग', 'Aug'), L('Sep', 'सित', 'Sep'), L('Oct', 'अक्तू', 'Oct'), L('Nov', 'नवं', 'Nov'), L('Dec', 'दिसं', 'Dec'),
];

export const TAGS = {
  shastra: L('Scripture', 'शास्त्र', 'Shastra'),
  katha: L('Legend', 'कथा', 'Katha'),
  lok: L('Local belief', 'लोक-मान्यता', 'Lok-manyata'),
  itihas: L('History', 'इतिहास', 'Itihas'),
};

export const UI = {
  eyebrow: L('Lok · the ways of a people', 'लोक · जन-जीवन', 'Lok · log aur unki reet'),
  title: L('Beliefs & customs', 'मान्यता और प्रथा', 'Manyata aur pratha'),
  titleDeva: L('लोक · मान्यता और प्रथा', '', 'मान्यता और प्रथा'),
  lede: L(
    'Festivals, rites and everyday ways, each belief named for what it is.',
    'पर्व, संस्कार और रोज़ की रीतियाँ, और हर मान्यता अपने सही नाम के साथ।',
    'Parv, sanskaar aur roz ki reet, aur har manyata apne sahi naam ke saath.'),
  'group.devta': L('Deities', 'देवता', 'Devta'),
  'group.parv': L('Festivals', 'पर्व', 'Parv'),
  'group.jagar': L('Vigils', 'जागरण', 'Jagran'),
  'group.jeevan': L('Village life', 'जीवन', 'Jeevan'),
  'group.tapas': L('Tapas', 'तप', 'Tap'),
  'group.yatra': L('Pilgrimage', 'यात्रा', 'Yatra'),
  'group.katha': L('Stories', 'कथा', 'Katha'),
  counts: L('{n} customs · {s} this month', '{n} रीतियाँ · इस महीने {s}', '{n} reetiyan · is mahine {s}'),
  all: L('All', 'सभी', 'Sab'),
  season: L('This month', 'इस महीने', 'Is mahine'),
  filterLabel: L('Filter customs', 'रीतियाँ छाँटें', 'Reetiyan chhaanto'),
  inSeason: L('This month', 'इस महीने', 'Is mahine'),
  allYear: L('All year', 'बारहों महीने', 'Saal bhar'),
  nextIn: L('Next in {m}', 'अगली बार {m} में', 'Agli baar {m} mein'),
  today: L('Today', 'आज', 'Aaj'),
  barahmasaEyebrow: L('Twelve months', 'बारह महीने', 'Baarah mahine'),
  barahmasa: L('The year, month by month', 'महीना-दर-महीना साल', 'Mahina-dar-mahina saal'),
  barahmasaLede: L('What each month brings, starting with this one.', 'हर महीना क्या लाता है, इसी महीने से।', 'Har mahina kya laata hai, isi mahine se.'),
  year: L('The twelve months, scrollable', 'बारह महीने, खिसकाकर देखें', 'Baarah mahine, khiskaa kar dekho'),
  earlier: L('Earlier months', 'पिछले महीने', 'Pichhle mahine'),
  later: L('Later months', 'अगले महीने', 'Agle mahine'),
  monthCustoms: L('Show the customs of {m}', '{m} की रीतियाँ देखें', '{m} ki reetiyan dekho'),
  yearRound: L('{n} more are kept all year round.', 'और {n} रीतियाँ बारहों महीने निभती हैं।', 'Aur {n} reetiyan saal bhar nibhaayi jaati hain.'),
  seeAll: L('See them all', 'सब देखें', 'Sab dekho'),
  moreInMonth: L('{n} more this month', 'इस महीने {n} और', 'Is mahine {n} aur'),
  readStory: L('Read {n}', '{n} पढ़ें', 'Padho: {n}'),
  toBarahmasa: L('The year, month by month', 'बारहमासा देखें', 'Barahmasa dekho'),
  belief: L('Belief', 'मान्यता', 'Manyata'),
  practice: L('Practice', 'प्रथा', 'Pratha'),
  etiquette: L('Courtesy for visitors', 'आगंतुकों के लिए मर्यादा', 'Mehmaanon ke liye maryada'),
  food: L('Food and prasad', 'भोजन और प्रसाद', 'Khaana aur prasad'),
  when: L('When', 'कब', 'Kab'),
  where: L('Where', 'कहाँ', 'Kahaan'),
  links: L('Read more', 'और पढ़ें', 'Aur padho'),
  seeOnMap: L('See {p} on the yatra map', '{p} को यात्रा-मानचित्र पर देखें', '{p} ko yatra map par dekho'),
  close: L('Close', 'बंद करें', 'Band karo'),
  prev: L('Previous', 'पिछला', 'Pichhla'),
  next: L('Next', 'अगला', 'Agla'),
  empty: L('Nothing on this path this month. Try another filter.', 'इस महीने इस पथ पर कुछ नहीं। कोई और पथ चुनें।', 'Is mahine is path par kuch nahi. Koi aur filter try karo.'),
  clear: L('Show everything', 'सब दिखाएँ', 'Sab dikhao'),
  missing: L('The customs are still being gathered. They will appear here soon.', 'रीतियाँ अभी सँजोई जा रही हैं। जल्द ही यहाँ दिखेंगी।', 'Reetiyan abhi ikattha ho rahi hain. Jaldi yahaan dikhengi.'),
  atPlace: L('Linked to {p}', '{p} से जुड़ी', '{p} se judi'),
  note: L(
    'Customs change from village to village and family to family. Each belief is marked Scripture, Legend, Local belief or History. When you visit, follow the lead of the people whose home it is.',
    'रीतियाँ गाँव-गाँव और घर-घर बदलती हैं। हर मान्यता पर शास्त्र, कथा, लोक-मान्यता या इतिहास का चिह्न है। जहाँ जाएँ, वहाँ के लोगों की मर्यादा अपनाएँ।',
    'Reet gaon-gaon aur ghar-ghar badalti hai. Har manyata par Shastra, Katha, Lok-manyata ya Itihas likha hai. Jahaan jao, wahaan ke logon ki maryada apnao.'),
};
