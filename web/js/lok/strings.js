// Interface text for the Lok view.
const L = (en, hi, hl) => ({ en, hi, hl });

export const GROUPS = [
  ['devta', L('Devta', 'देवता', 'Devta')],
  ['parv', L('Festivals', 'पर्व', 'Parv')],
  ['jagar', L('Jagar', 'जागर', 'Jagar')],
  ['jeevan', L('Village life', 'जीवन', 'Jeevan')],
  ['tapas', L('Tapas', 'तप', 'Tap')],
  ['yatra', L('Pilgrimage', 'यात्रा', 'Yatra')],
  ['katha', L('Stories', 'कथा', 'Katha')],
];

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
  eyebrow: L('Lok · the people of the mountains', 'लोक · पहाड़ के लोग', 'Lok · pahaad ke log'),
  title: L('Beliefs & customs', 'मान्यता और प्रथा', 'Manyata aur pratha'),
  lede: L(
    'Village gods who walk in palanquins, songs that wake them by night, festivals of seed and snow. The ways of the hill people, each belief named for what it is.',
    'डोली में चलते गाँव के देवता, रात भर उन्हें जगाते गीत, बीज और बर्फ़ के पर्व। पहाड़ के लोगों की रीतियाँ, और हर मान्यता अपने सही नाम के साथ।',
    'Doli mein chalte gaon ke devta, raat bhar unhe jagaate geet, beej aur barf ke parv. Pahaadi logon ki reet, aur har manyata apne sahi naam ke saath.'),
  counts: L('{n} customs · {s} in season', '{n} रीतियाँ · {s} इस मौसम में', '{n} reetiyan · {s} is mausam mein'),
  all: L('All', 'सभी', 'Sab'),
  season: L('This season', 'इस मौसम में', 'Is mausam mein'),
  filterLabel: L('Filter customs', 'रीतियाँ छाँटें', 'Reetiyan chhaanto'),
  inSeason: L('In season', 'इस मौसम में', 'Abhi mausam'),
  allYear: L('All year', 'बारहों महीने', 'Saal bhar'),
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
  open: L('Read about {n}', '{n} के बारे में पढ़ें', '{n} ke baare mein padho'),
  empty: L('Nothing on this path in this season. Try another filter.', 'इस मौसम में यहाँ कुछ नहीं। कोई और पथ चुनें।', 'Is mausam mein yahaan kuch nahi. Koi aur filter try karo.'),
  clear: L('Show everything', 'सब दिखाएँ', 'Sab dikhao'),
  missing: L('The customs are still being gathered in the villages. They will appear here soon.', 'गाँवों से रीतियाँ अभी सँजोई जा रही हैं। जल्द ही यहाँ दिखेंगी।', 'Gaon-gaon se reetiyan abhi ikattha ho rahi hain. Jaldi yahaan dikhengi.'),
  atPlace: L('Linked to {p}', '{p} से जुड़ी', '{p} se judi'),
  note: L(
    'Customs change from village to village and family to family. Each belief is marked Scripture, Legend, Local belief or History. When you visit, follow the lead of the people whose home it is.',
    'रीतियाँ गाँव-गाँव और घर-घर बदलती हैं। हर मान्यता पर शास्त्र, कथा, लोक-मान्यता या इतिहास का चिह्न है। जहाँ जाएँ, वहाँ के लोगों की मर्यादा अपनाएँ।',
    'Reet gaon-gaon aur ghar-ghar badalti hai. Har manyata par Shastra, Katha, Lok-manyata ya Itihas likha hai. Jahaan jao, wahaan ke logon ki maryada apnao.'),
  painting: L('Painting', 'चित्र', 'Painting'),
};
