// Questions asked once PER HOUSEHOLD MEMBER ("roster" questions).
//
// A question with `itemText` and `countOf` is asked one person at a time:
//   names: "Person 1: please tell the full name"  ->  ["Parag Patil", "Rutuja Patil"]
//   ages:  "How old is Parag?"  (namesFrom: "names")  ->  [34, 30]
// Each person's answer is understood on its own (`itemType`), and `fullName`
// answers must have at least a first name and a surname.

const T12 = (en, hi, mr, gu, bn, kn, te, or, pa, ml, as, ur) => ({ en, hi, mr, gu, bn, kn, te, or, pa, ml, as, ur });

const NAMES_QUESTION = {
  id: "names",
  type: "text_list",
  countOf: "members",
  itemType: "text",
  fullName: true,
  personal: true, // names are personal data: encrypted, hidden from report samples
  label: T12("Member names", "सदस्यों के नाम", "सदस्यांची नावे", "સભ્યોના નામ", "সদস্যদের নাম", "ಸದಸ್ಯರ ಹೆಸರುಗಳು", "సభ్యుల పేర్లు", "ସଦସ୍ୟଙ୍କ ନାମ", "ਮੈਂਬਰਾਂ ਦੇ ਨਾਮ", "അംഗങ്ങളുടെ പേരുകൾ", "সদস্যসকলৰ নাম", "افراد کے نام"),
  text: T12(
    "Please tell the full name of each member, one by one.",
    "कृपया हर सदस्य का पूरा नाम एक-एक करके बताइए।",
    "कृपया प्रत्येक सदस्याचं पूर्ण नाव एकेक करून सांगा.",
    "કૃપા કરીને દરેક સભ્યનું પૂરું નામ એક પછી એક કહો.",
    "দয়া করে প্রত্যেক সদস্যের পুরো নাম একে একে বলুন।",
    "ದಯವಿಟ್ಟು ಪ್ರತಿಯೊಬ್ಬ ಸದಸ್ಯರ ಪೂರ್ಣ ಹೆಸರನ್ನು ಒಂದೊಂದಾಗಿ ಹೇಳಿ.",
    "దయచేసి ప్రతి సభ్యుని పూర్తి పేరు ఒక్కొక్కటిగా చెప్పండి.",
    "ଦୟାକରି ପ୍ରତ୍ୟେକ ସଦସ୍ୟଙ୍କ ପୂରା ନାମ ଗୋଟିଏ ଗୋଟିଏ କରି କୁହନ୍ତୁ।",
    "ਕਿਰਪਾ ਕਰਕੇ ਹਰ ਮੈਂਬਰ ਦਾ ਪੂਰਾ ਨਾਮ ਇੱਕ-ਇੱਕ ਕਰਕੇ ਦੱਸੋ।",
    "ദയവായി ഓരോ അംഗത്തിന്റെയും മുഴുവൻ പേര് ഓരോന്നായി പറയൂ.",
    "অনুগ্ৰহ কৰি প্ৰতিজন সদস্যৰ সম্পূৰ্ণ নাম এটা এটাকৈ কওক।",
    "براہ کرم ہر فرد کا پورا نام ایک ایک کر کے بتائیں۔"
  ),
  itemText: T12(
    "Person {n} of {total}: please tell their full name, first name and surname.",
    "व्यक्ति {n}: उनका पूरा नाम बताइए, नाम और उपनाम।",
    "व्यक्ती {n}: त्यांचं पूर्ण नाव सांगा, नाव आणि आडनाव.",
    "વ્યક્તિ {n}: તેમનું પૂરું નામ જણાવો, નામ અને અટક.",
    "ব্যক্তি {n}: তাঁর পুরো নাম বলুন, নাম ও পদবি।",
    "ವ್ಯಕ್ತಿ {n}: ಅವರ ಪೂರ್ಣ ಹೆಸರು ಹೇಳಿ, ಹೆಸರು ಮತ್ತು ಉಪನಾಮ.",
    "వ్యక్తి {n}: వారి పూర్తి పేరు చెప్పండి, పేరు మరియు ఇంటి పేరు.",
    "ବ୍ୟକ୍ତି {n}: ତାଙ୍କର ପୂରା ନାମ କୁହନ୍ତୁ, ନାମ ଓ ସାଙ୍ଗିଆ।",
    "ਵਿਅਕਤੀ {n}: ਉਨ੍ਹਾਂ ਦਾ ਪੂਰਾ ਨਾਮ ਦੱਸੋ, ਨਾਮ ਅਤੇ ਗੋਤ।",
    "വ്യക്തി {n}: അവരുടെ മുഴുവൻ പേര് പറയൂ, പേരും കുടുംബപ്പേരും.",
    "ব্যক্তি {n}: তেওঁৰ সম্পূৰ্ণ নাম কওক, নাম আৰু উপাধি।",
    "فرد {n}: ان کا پورا نام بتائیں، نام اور خاندانی نام۔"
  ),
};

const AGE_ITEM_TEXT = T12(
  "How old is {name}?",
  "{name} की उम्र कितनी है?",
  "{name} यांचं वय किती आहे?",
  "{name} ની ઉંમર કેટલી છે?",
  "{name}-এর বয়স কত?",
  "{name} ಅವರ ವಯಸ್ಸು ಎಷ್ಟು?",
  "{name} గారి వయసు ఎంత?",
  "{name} ଙ୍କ ବୟସ କେତେ?",
  "{name} ਦੀ ਉਮਰ ਕਿੰਨੀ ਹੈ?",
  "{name} എന്നയാളുടെ പ്രായം എത്ര?",
  "{name}ৰ বয়স কিমান?",
  "{name} کی عمر کتنی ہے؟"
);
// Used when names were not asked: "How old is person 2?"
const AGE_ITEM_TEXT_NO_NAME = T12(
  "How old is person {n}?",
  "व्यक्ति {n} की उम्र कितनी है?",
  "व्यक्ती {n} यांचं वय किती आहे?",
  "વ્યક્તિ {n} ની ઉંમર કેટલી છે?",
  "ব্যক্তি {n}-এর বয়স কত?",
  "ವ್ಯಕ್ತಿ {n} ಅವರ ವಯಸ್ಸು ಎಷ್ಟು?",
  "వ్యక్తి {n} వయసు ఎంత?",
  "ବ୍ୟକ୍ତି {n} ଙ୍କ ବୟସ କେତେ?",
  "ਵਿਅਕਤੀ {n} ਦੀ ਉਮਰ ਕਿੰਨੀ ਹੈ?",
  "വ്യക്തി {n} ന്റെ പ്രായം എത്ര?",
  "ব্যক্তি {n}ৰ বয়স কিমান?",
  "فرد {n} کی عمر کتنی ہے؟"
);

const FULL_NAME_MSG = T12(
  "Please tell the full name: first name and surname.",
  "कृपया पूरा नाम बताइए: नाम और उपनाम दोनों।",
  "कृपया पूर्ण नाव सांगा: नाव आणि आडनाव दोन्ही.",
  "કૃપા કરીને પૂરું નામ જણાવો: નામ અને અટક બંને.",
  "অনুগ্রহ করে পুরো নাম বলুন: নাম ও পদবি দুটোই।",
  "ದಯವಿಟ್ಟು ಪೂರ್ಣ ಹೆಸರು ಹೇಳಿ: ಹೆಸರು ಮತ್ತು ಉಪನಾಮ ಎರಡೂ.",
  "దయచేసి పూర్తి పేరు చెప్పండి: పేరు మరియు ఇంటి పేరు రెండూ.",
  "ଦୟାକରି ପୂରା ନାମ କୁହନ୍ତୁ: ନାମ ଓ ସାଙ୍ଗିଆ ଦୁଇଟି।",
  "ਕਿਰਪਾ ਕਰਕੇ ਪੂਰਾ ਨਾਮ ਦੱਸੋ: ਨਾਮ ਅਤੇ ਗੋਤ ਦੋਵੇਂ।",
  "ദയവായി മുഴുവൻ പേര് പറയൂ: പേരും കുടുംബപ്പേരും.",
  "অনুগ্ৰহ কৰি সম্পূৰ্ণ নাম কওক: নাম আৰু উপাধি দুয়োটা।",
  "براہ کرم پورا نام بتائیں: نام اور خاندانی نام دونوں۔"
);

const MAX_PEOPLE = 20;

// Lead-in words people say before a name ("my name is ...", "उनका नाम ... है").
const NAME_FILLERS = new Set(
  [
    "my", "his", "her", "their", "name", "is", "it's", "its", "full",
    "मेरा", "मेरी", "उनका", "उसका", "इनका", "नाम", "है", "पूरा",
    "माझं", "माझे", "माझ", "त्यांचं", "त्यांचे", "नाव", "आहे", "पूर्ण",
    "naam", "hai", "mera", "unka", "uska", "nav", "aahe",
  ].map((w) => w.toLowerCase())
);

function cleanName(text) {
  const words = String(text || "")
    .replace(/[.,!?।॥:;"“”'’()]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  // Drop filler words only at the start/end, never inside the name.
  while (words.length && NAME_FILLERS.has(words[0].toLowerCase())) words.shift();
  while (words.length && NAME_FILLERS.has(words[words.length - 1].toLowerCase())) words.pop();
  return words.join(" ");
}

// A full name has at least two parts with letters ("Parag Patil", "K. Ramesh").
const isFullName = (s) => String(s || "").split(/\s+/).filter((w) => /\p{L}/u.test(w)).length >= 2;
const firstName = (s) => String(s || "").trim().split(/\s+/)[0] || "";

const fill = (s, vars) => String(s).replace(/\{(\w+)\}/g, (m, k) => (vars[k] ?? m));

// How many people to ask about (0 = not a roster question / count unknown).
function rosterCount(question, context = {}) {
  if (!question?.itemText || !question.countOf) return 0;
  const n = context[question.countOf];
  return Number.isInteger(n) && n > 0 ? Math.min(n, MAX_PEOPLE) : 0;
}

// The text for person `item` (0-based), in every language.
function itemPrompt(question, item, context = {}) {
  const total = rosterCount(question, context);
  const names = question.namesFrom && Array.isArray(context[question.namesFrom]) ? context[question.namesFrom] : null;
  const name = names?.[item] ? firstName(names[item]) : "";
  const src = name || !question.namesFrom ? question.itemText : question.itemTextNoName || AGE_ITEM_TEXT_NO_NAME;
  const vars = { n: item + 1, total, name };
  return Object.fromEntries(Object.entries(src).map(([l, s]) => [l, fill(s, vars)]));
}

// The single-person question used to understand one answer.
function itemQuestion(question, item, context = {}) {
  const type = question.itemType || (question.type === "number_list" ? "number" : "text");
  return {
    id: question.id,
    type,
    min: question.min,
    max: question.max ?? (type === "number" ? 120 : undefined),
    fullName: !!question.fullName,
    label: question.label,
    text: itemPrompt(question, item, context),
    options: question.options,
  };
}

// Adds the names roster to an existing household census and makes ages ask by name.
// Returns { survey, changed }. Surveys someone rebuilt without these ids are left alone.
function upgradeCensus(survey) {
  if (survey.id !== "household-census") return { survey, changed: false };
  const s = JSON.parse(JSON.stringify(survey));
  let changed = false;
  const qs = s.questions || [];
  const membersAt = qs.findIndex((q) => q.id === "members");
  if (membersAt < 0) return { survey, changed: false };
  if (!qs.some((q) => q.id === "names")) {
    qs.splice(membersAt + 1, 0, JSON.parse(JSON.stringify(NAMES_QUESTION)));
    changed = true;
  }
  const ages = qs.find((q) => q.id === "ages");
  if (ages && ages.type === "number_list" && !ages.itemText) {
    ages.itemText = AGE_ITEM_TEXT;
    ages.itemTextNoName = AGE_ITEM_TEXT_NO_NAME;
    ages.namesFrom = "names";
    ages.itemType = "number";
    ages.countOf ||= "members";
    changed = true;
  }
  return { survey: changed ? s : survey, changed };
}

module.exports = {
  NAMES_QUESTION, AGE_ITEM_TEXT, AGE_ITEM_TEXT_NO_NAME, FULL_NAME_MSG, MAX_PEOPLE,
  cleanName, isFullName, firstName, rosterCount, itemPrompt, itemQuestion, upgradeCensus,
};
