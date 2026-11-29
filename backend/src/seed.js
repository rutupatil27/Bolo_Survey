// Two ready-made surveys, written in all 7 languages, loaded on first start.
// Departments can edit them or build new ones in the Survey Builder.

const T = (en, hi, mr, gu, bn, kn, te) => ({ en, hi, mr, gu, bn, kn, te });

const householdCensus = {
  id: "household-census",
  title: T("Household census", "घरेलू जनगणना", "कुटुंब जनगणना", "ઘરગથ્થુ વસ્તી ગણતરી", "পরিবার জনগণনা", "ಮನೆ ಜನಗಣತಿ", "గృహ జనగణన"),
  description: "Members, gender split and ages of every household member, with automatic consistency checks.",
  questions: [
    {
      id: "members",
      type: "number",
      min: 1,
      max: 30,
      label: T("Members", "सदस्य", "सदस्य", "સભ્યો", "সদস্য", "ಸದಸ್ಯರು", "సభ్యులు"),
      text: T(
        "How many people live in your home?",
        "आपके घर में कितने लोग रहते हैं?",
        "तुमच्या घरात किती लोक राहतात?",
        "તમારા ઘરમાં કેટલા લોકો રહે છે?",
        "আপনার বাড়িতে কতজন থাকেন?",
        "ನಿಮ್ಮ ಮನೆಯಲ್ಲಿ ಎಷ್ಟು ಜನ ವಾಸಿಸುತ್ತಾರೆ?",
        "మీ ఇంట్లో ఎంతమంది ఉంటారు?"
      ),
    },
    {
      id: "females",
      type: "number",
      min: 0,
      max: 30,
      maxTotal: { total: "members", with: [] },
      label: T("Females", "महिलाएँ", "महिला", "સ્ત્રીઓ", "মহিলা", "ಮಹಿಳೆಯರು", "స్త్రీలు"),
      text: T(
        "How many of them are female?",
        "इनमें से कितनी महिलाएँ हैं?",
        "त्यापैकी किती महिला आहेत?",
        "તેમાંથી કેટલી સ્ત્રીઓ છે?",
        "এদের মধ্যে কতজন মহিলা?",
        "ಅವರಲ್ಲಿ ಎಷ್ಟು ಮಹಿಳೆಯರು?",
        "వారిలో ఎంతమంది స్త్రీలు?"
      ),
    },
    {
      id: "males",
      type: "number",
      min: 0,
      max: 30,
      maxTotal: { total: "members", with: ["females"] },
      label: T("Males", "पुरुष", "पुरुष", "પુરુષો", "পুরুষ", "ಪುರುಷರು", "పురుషులు"),
      text: T(
        "How many are male?",
        "कितने पुरुष हैं?",
        "किती पुरुष आहेत?",
        "કેટલા પુરુષો છે?",
        "কতজন পুরুষ?",
        "ಎಷ್ಟು ಪುರುಷರು?",
        "ఎంతమంది పురుషులు?"
      ),
    },
    {
      id: "ages",
      type: "number_list",
      min: 0,
      max: 120,
      countOf: "members",
      label: T("Ages", "उम्र", "वय", "ઉંમર", "বয়স", "ವಯಸ್ಸು", "వయస్సు"),
      text: T(
        "Please tell the age of each member, one by one.",
        "कृपया हर सदस्य की उम्र एक-एक करके बताइए।",
        "कृपया प्रत्येक सदस्याचं वय एकेक करून सांगा.",
        "કૃપા કરીને દરેક સભ્યની ઉંમર એક પછી એક કહો.",
        "দয়া করে প্রত্যেক সদস্যের বয়স একে একে বলুন।",
        "ದಯವಿಟ್ಟು ಪ್ರತಿಯೊಬ್ಬ ಸದಸ್ಯರ ವಯಸ್ಸನ್ನು ಒಂದೊಂದಾಗಿ ಹೇಳಿ.",
        "దయచేసి ప్రతి సభ్యుని వయస్సు ఒక్కొక్కటిగా చెప్పండి."
      ),
    },
    {
      id: "ration_card",
      type: "yesno",
      label: T("Ration card", "राशन कार्ड", "रेशन कार्ड", "રેશન કાર્ડ", "রেশন কার্ড", "ರೇಷನ್ ಕಾರ್ಡ್", "రేషన్ కార్డు"),
      text: T(
        "Does your family have a ration card?",
        "क्या आपके परिवार के पास राशन कार्ड है?",
        "तुमच्या कुटुंबाकडे रेशन कार्ड आहे का?",
        "શું તમારા પરિવાર પાસે રેશન કાર્ડ છે?",
        "আপনার পরিবারের কি রেশন কার্ড আছে?",
        "ನಿಮ್ಮ ಕುಟುಂಬದ ಬಳಿ ರೇಷನ್ ಕಾರ್ಡ್ ಇದೆಯೇ?",
        "మీ కుటుంబానికి రేషన్ కార్డు ఉందా?"
      ),
    },
  ],
};

const waterSupply = {
  id: "water-supply",
  title: T("Water supply survey", "जल आपूर्ति सर्वे", "पाणीपुरवठा सर्वेक्षण", "પાણી પુરવઠા સર્વે", "জল সরবরাহ সমীক্ষা", "ನೀರು ಸರಬರಾಜು ಸಮೀಕ್ಷೆ", "నీటి సరఫరా సర్వే"),
  description: "Is tap water coming, when did it last come, for how long, and the main drinking-water source.",
  questions: [
    {
      id: "tap_water",
      type: "yesno",
      label: T("Tap water", "नल में पानी", "नळाला पाणी", "નળમાં પાણી", "কলে জল", "ನಲ್ಲಿ ನೀರು", "కుళాయి నీళ్ళు"),
      text: T(
        "Is water coming in your tap?",
        "क्या आपके नल में पानी आता है?",
        "तुमच्या नळाला पाणी येतं का?",
        "શું તમારા નળમાં પાણી આવે છે?",
        "আপনার কলে কি জল আসে?",
        "ನಿಮ್ಮ ನಲ್ಲಿಯಲ್ಲಿ ನೀರು ಬರುತ್ತದೆಯೇ?",
        "మీ కుళాయిలో నీళ్ళు వస్తాయా?"
      ),
    },
    {
      id: "last_water_date",
      type: "date",
      pastOnly: true,
      label: T("Last water date", "पिछली बार पानी", "शेवटचं पाणी", "છેલ્લે પાણી", "শেষবার জল", "ಕೊನೆಯ ನೀರು", "చివరి నీళ్ళు"),
      text: T(
        "On what date did the water last come?",
        "पिछली बार पानी किस तारीख को आया था?",
        "शेवटचं पाणी कोणत्या तारखेला आलं होतं?",
        "છેલ્લે પાણી કઈ તારીખે આવ્યું હતું?",
        "শেষবার কোন তারিখে জল এসেছিল?",
        "ಕೊನೆಯದಾಗಿ ಯಾವ ದಿನಾಂಕದಂದು ನೀರು ಬಂದಿತ್ತು?",
        "చివరిసారి ఏ తేదీన నీళ్ళు వచ్చాయి?"
      ),
    },
    {
      id: "hours_per_day",
      type: "number",
      min: 0,
      max: 24,
      showIf: { question: "tap_water", equals: true },
      label: T("Hours per day", "रोज़ कितने घंटे", "रोज किती तास", "રોજ કેટલા કલાક", "দিনে কত ঘণ্টা", "ದಿನಕ್ಕೆ ಎಷ್ಟು ಗಂಟೆ", "రోజుకు ఎన్ని గంటలు"),
      text: T(
        "For how many hours a day does water come?",
        "दिन में कितने घंटे पानी आता है?",
        "दिवसातून किती तास पाणी येतं?",
        "દિવસમાં કેટલા કલાક પાણી આવે છે?",
        "দিনে কত ঘণ্টা জল আসে?",
        "ದಿನಕ್ಕೆ ಎಷ್ಟು ಗಂಟೆ ನೀರು ಬರುತ್ತದೆ?",
        "రోజుకు ఎన్ని గంటలు నీళ్ళు వస్తాయి?"
      ),
    },
    {
      id: "water_source",
      type: "choice",
      label: T("Water source", "पानी का स्रोत", "पाण्याचा स्रोत", "પાણીનો સ્ત્રોત", "জলের উৎস", "ನೀರಿನ ಮೂಲ", "నీటి వనరు"),
      text: T(
        "Where does your drinking water mainly come from?",
        "पीने का पानी मुख्य रूप से कहाँ से आता है?",
        "पिण्याचं पाणी मुख्यतः कुठून येतं?",
        "પીવાનું પાણી મુખ્યત્વે ક્યાંથી આવે છે?",
        "খাবার জল প্রধানত কোথা থেকে আসে?",
        "ಕುಡಿಯುವ ನೀರು ಮುಖ್ಯವಾಗಿ ಎಲ್ಲಿಂದ ಬರುತ್ತದೆ?",
        "తాగునీరు ప్రధానంగా ఎక్కడి నుండి వస్తుంది?"
      ),
      options: [
        { value: "tap", label: T("Tap", "नल", "नळ", "નળ", "কল", "ನಲ್ಲಿ", "కుళాయి"), keywords: ["nal", "pipe", "tonti", "नळाचं", "नलके"] },
        { value: "handpump", label: T("Handpump", "हैंडपंप", "हातपंप", "હેન્ડપંપ", "টিউবওয়েল", "ಕೈಪಂಪ್", "చేతిపంపు"), keywords: ["hand pump", "chapakal", "borewell", "बोरवेल", "चापाकल", "টিউবকল", "బోరు", "ಬೋರ್‌ವೆಲ್"] },
        { value: "well", label: T("Well", "कुआँ", "विहीर", "કૂવો", "কুয়ো", "ಬಾವಿ", "బావి"), keywords: ["kuan", "kua", "कुआं", "कुएं", "कुएँ", "विहिरीचं", "কুয়া", "కుంట"] },
        { value: "tanker", label: T("Tanker", "टैंकर", "टँकर", "ટેન્કર", "ট্যাঙ্কার", "ಟ್ಯಾಂಕರ್", "ట్యాంకర్"), keywords: ["tankar", "टेंकर"] },
        { value: "bottled", label: T("Bought / bottled", "खरीदा / बोतल", "विकत / बाटली", "ખરીદેલું / બોટલ", "কেনা / বোতল", "ಖರೀದಿ / ಬಾಟಲಿ", "కొన్నవి / సీసా"), keywords: ["bottle", "jar", "bisleri", "जार", "can"] },
      ],
    },
    {
      id: "complaint",
      type: "text",
      label: T("Complaint", "शिकायत", "तक्रार", "ફરિયાદ", "অভিযোগ", "ದೂರು", "ఫిర్యాదు"),
      text: T(
        "Is there any problem with water you want to report?",
        "पानी से जुड़ी कोई शिकायत बताना चाहेंगे?",
        "पाण्याबद्दल काही तक्रार सांगायची आहे का?",
        "પાણી વિશે કોઈ ફરિયાદ જણાવવી છે?",
        "জল নিয়ে কোনো অভিযোগ জানাতে চান?",
        "ನೀರಿನ ಬಗ್ಗೆ ಯಾವುದಾದರೂ ದೂರು ಹೇಳಬೇಕೇ?",
        "నీటి గురించి ఏదైనా ఫిర్యాదు చెప్పాలనుకుంటున్నారా?"
      ),
    },
  ],
};

// Adds the extra languages (seed-extra.js) to a survey. Only fills gaps:
// text someone already wrote in a language is never replaced.
const EXTRA = require("./seed-extra");
function addMissingLanguages(survey) {
  const extra = EXTRA[survey.id];
  if (!extra) return { survey, changed: false };
  let changed = false;
  const fill = (target, texts) => {
    for (const [lang, text] of Object.entries(texts || {})) {
      if (!target[lang]) {
        target[lang] = text;
        changed = true;
      }
    }
  };
  const s = JSON.parse(JSON.stringify(survey));
  fill((s.title ||= {}), extra.title);
  for (const q of s.questions || []) {
    const xq = extra.questions[q.id];
    if (!xq) continue;
    fill((q.text ||= {}), xq.text);
    fill((q.label ||= {}), xq.label);
    for (const o of q.options || []) if (xq.options?.[o.value]) fill((o.label ||= {}), xq.options[o.value]);
  }
  return { survey: s, changed };
}

const { upgradeCensus } = require("./roster");

module.exports = { SEED_SURVEYS: [householdCensus, waterSupply].map((s) => upgradeCensus(addMissingLanguages(s).survey).survey), addMissingLanguages };
