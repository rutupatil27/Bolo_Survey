// Languages supported by Bolo Survey, and every word/phrase the offline
// interpreter needs in each of them. More languages live in languages-extra.js
// and are merged in below (plus their UI strings in frontend/lib/i18n.js).

const EXTRA = require("./languages-extra");

const LANGS = {
  en: { name: "English", native: "English", locale: "en-IN" },
  hi: { name: "Hindi", native: "हिंदी", locale: "hi-IN" },
  mr: { name: "Marathi", native: "मराठी", locale: "mr-IN" },
  gu: { name: "Gujarati", native: "ગુજરાતી", locale: "gu-IN" },
  bn: { name: "Bengali", native: "বাংলা", locale: "bn-IN" },
  kn: { name: "Kannada", native: "ಕನ್ನಡ", locale: "kn-IN" },
  te: { name: "Telugu", native: "తెలుగు", locale: "te-IN" },
  ...EXTRA.LANGS,
};
const LANG_CODES = Object.keys(LANGS);

// Zero digit of each Indian script; the next 9 code points are 1-9.
const DIGIT_ZEROS = [0x0966 /* Devanagari */, 0x09e6 /* Bengali */, 0x0ae6 /* Gujarati */, 0x0ce6 /* Kannada */, 0x0c66 /* Telugu */, ...EXTRA.DIGIT_ZEROS];

const NUMBER_WORDS = {
  en: { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, once: 1, twice: 2, thrice: 3 },
  hi: {
    ek: 1, do: 2, teen: 3, tin: 3, char: 4, chaar: 4, panch: 5, paanch: 5, chhe: 6, che: 6, chhah: 6, saat: 7, sat: 7, aath: 8, nau: 9, das: 10, dus: 10,
    gyarah: 11, barah: 12, terah: 13, chaudah: 14, pandrah: 15, solah: 16, satrah: 17, atharah: 18, unnis: 19, bees: 20,
    "शून्य": 0, "एक": 1, "दो": 2, "तीन": 3, "चार": 4, "पांच": 5, "पाँच": 5, "छह": 6, "छः": 6, "छे": 6, "सात": 7, "आठ": 8, "नौ": 9, "दस": 10,
    "ग्यारह": 11, "बारह": 12, "तेरह": 13, "चौदह": 14, "पंद्रह": 15, "सोलह": 16, "सत्रह": 17, "अठारह": 18, "उन्नीस": 19, "बीस": 20,
  },
  mr: { "एक": 1, "दोन": 2, "तीन": 3, "चार": 4, "पाच": 5, "सहा": 6, "सात": 7, "आठ": 8, "नऊ": 9, "दहा": 10, don: 2, pach: 5, saha: 6, nau: 9, daha: 10 },
  gu: { "શૂન્ય": 0, "એક": 1, "બે": 2, "ત્રણ": 3, "ચાર": 4, "પાંચ": 5, "છ": 6, "સાત": 7, "આઠ": 8, "નવ": 9, "દસ": 10 },
  bn: { "শূন্য": 0, "এক": 1, "দুই": 2, "দু": 2, "তিন": 3, "চার": 4, "পাঁচ": 5, "ছয়": 6, "ছয়": 6, "সাত": 7, "আট": 8, "নয়": 9, "নয়": 9, "দশ": 10 },
  kn: { "ಸೊನ್ನೆ": 0, "ಒಂದು": 1, "ಎರಡು": 2, "ಮೂರು": 3, "ನಾಲ್ಕು": 4, "ಐದು": 5, "ಆರು": 6, "ಏಳು": 7, "ಎಂಟು": 8, "ಒಂಬತ್ತು": 9, "ಹತ್ತು": 10 },
  te: { "సున్నా": 0, "ఒకటి": 1, "ఒక": 1, "రెండు": 2, "మూడు": 3, "నాలుగు": 4, "ఐదు": 5, "ఆరు": 6, "ఏడు": 7, "ఎనిమిది": 8, "తొమ్మిది": 9, "పది": 10 },
};
// One flat lookup: a word means the same number whichever language it came from.
Object.assign(NUMBER_WORDS, EXTRA.NUMBER_WORDS);
const ALL_NUMBER_WORDS = Object.assign({}, ...Object.values(NUMBER_WORDS));

const YES_WORDS = ["yes", "yeah", "yep", "yup", "haan", "han", "ha", "haa", "ho", "hoy", "हाँ", "हां", "हा", "हो", "होय", "હા", "હાં", "হ্যাঁ", "হাঁ", "হ্যা", "ಹೌದು", "ಹೂಂ", "అవును", "ఔను"];
// Lean yes alone ("there is"), but lose to a no word: "nahi hai" is a no.
const SOFT_YES_WORDS = ["ji", "jee", "hai", "hain", "जी", "है", "हैं", "आहे", "આવે", "છે", "আছে", "আসে", "ಇದೆ", "ಬರುತ್ತದೆ", "ఉంది", "వస్తాయి", "వస్తుంది"];
const NO_WORDS = ["no", "nope", "not", "nahi", "nahin", "nhi", "na", "nai", "नहीं", "नही", "ना", "नाही", "नाय", "ના", "નહીં", "નથી", "না", "নেই", "ಇಲ್ಲ", "ಬೇಡ", "కాదు", "లేదు", "లేవు", "రావు"];

const SKIP_PHRASES = [
  "don't know", "dont know", "do not know", "skip", "pata nahi", "pata nahin", "maloom nahi", "nahi pata",
  "पता नहीं", "मालूम नहीं", "नहीं पता", "माहित नाही", "माहिती नाही", "ખબર નથી", "জানি না", "ಗೊತ್ತಿಲ್ಲ", "తెలియదు",
];

// Month names in every language (and common Hinglish spellings) -> month number.
const MONTHS = [
  ["january", "jan", "janvari", "जनवरी", "जानेवारी", "જાન્યુઆરી", "জানুয়ারি", "জানুয়ারী", "ಜನವರಿ", "జనవరి"],
  ["february", "feb", "farvari", "pharvari", "फरवरी", "फ़रवरी", "फेब्रुवारी", "ફેબ્રુઆરી", "ফেব্রুয়ারি", "ಫೆಬ್ರವರಿ", "ఫిబ్రవరి"],
  ["march", "mar", "मार्च", "માર્ચ", "মার্চ", "ಮಾರ್ಚ್", "మార్చి"],
  ["april", "apr", "aprail", "अप्रैल", "एप्रिल", "એપ્રિલ", "এপ্রিল", "ಏಪ್ರಿಲ್", "ఏప్రిల్"],
  ["may", "mai", "मई", "मे", "મે", "মে", "ಮೇ", "మే"],
  ["june", "jun", "joon", "जून", "જૂન", "জুন", "ಜೂನ್", "జూన్"],
  ["july", "jul", "julai", "जुलाई", "जुलै", "જુલાઈ", "জুলাই", "ಜುಲೈ", "జూలై", "జులై"],
  ["august", "aug", "agast", "अगस्त", "ऑगस्ट", "ઓગસ્ટ", "আগস্ট", "ಆಗಸ್ಟ್", "ఆగస్టు"],
  ["september", "sep", "sept", "sitambar", "सितंबर", "सितम्बर", "सप्टेंबर", "સપ્ટેમ્બર", "সেপ্টেম্বর", "ಸೆಪ್ಟೆಂಬರ್", "సెప్టెంబర్"],
  ["october", "oct", "aktubar", "अक्टूबर", "अक्तूबर", "ऑक्टोबर", "ઓક્ટોબર", "অক্টোবর", "ಅಕ್ಟೋಬರ್", "అక్టోబర్"],
  ["november", "nov", "navambar", "नवंबर", "नवम्बर", "नोव्हेंबर", "નવેમ્બર", "নভেম্বর", "ನವೆಂಬರ್", "నవంబర్"],
  ["december", "dec", "disambar", "दिसंबर", "दिसम्बर", "डिसेंबर", "ડિસેમ્બર", "ডিসেম্বর", "ಡಿಸೆಂಬರ್", "డిసెంబర్"],
];

const RELATIVE_DAYS = [
  [0, ["today", "aaj", "आज", "આજે", "আজ", "ಇಂದು", "ಇವತ್ತು", "ఈరోజు", "ఈ రోజు", "ఇవాళ"]],
  // For "when did X last happen" questions, "kal" means yesterday.
  [1, ["yesterday", "kal", "कल", "काल", "ગઈકાલે", "ગઈ કાલે", "গতকাল", "কাল", "ನಿನ್ನೆ", "నిన్న"]],
  [2, ["day before yesterday", "parso", "parson", "परसों", "परवा", "પરમદિવસે", "পরশু", "ಮೊನ್ನೆ", "మొన్న"]],
];

// Spoken system messages (follow-up questions). {x} placeholders are filled in.
const MESSAGES = {
  noHear: {
    en: "I didn't hear anything. Please say it again.",
    hi: "मुझे कुछ सुनाई नहीं दिया। कृपया फिर से बोलिए।",
    mr: "मला काही ऐकू आलं नाही. कृपया पुन्हा सांगा.",
    gu: "મને કંઈ સંભળાયું નહીં. કૃપા કરીને ફરીથી બોલો.",
    bn: "আমি কিছু শুনতে পাইনি। দয়া করে আবার বলুন।",
    kn: "ನನಗೆ ಏನೂ ಕೇಳಿಸಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಮತ್ತೊಮ್ಮೆ ಹೇಳಿ.",
    te: "నాకు ఏమీ వినిపించలేదు. దయచేసి మళ్ళీ చెప్పండి.",
  },
  needNumber: {
    en: "Please say just the number.",
    hi: "कृपया सिर्फ़ संख्या बताइए।",
    mr: "कृपया फक्त संख्या सांगा.",
    gu: "કૃપા કરીને ફક્ત સંખ્યા કહો.",
    bn: "দয়া করে শুধু সংখ্যাটা বলুন।",
    kn: "ದಯವಿಟ್ಟು ಸಂಖ್ಯೆಯನ್ನು ಮಾತ್ರ ಹೇಳಿ.",
    te: "దయచేసి సంఖ్య మాత్రమే చెప్పండి.",
  },
  range: {
    en: "You said {a} and {b}. Which one is correct?",
    hi: "आपने {a} और {b} दोनों कहा। सही कौन सा है?",
    mr: "तुम्ही {a} आणि {b} दोन्ही सांगितलं. बरोबर कोणतं?",
    gu: "તમે {a} અને {b} બંને કહ્યું. સાચું કયું છે?",
    bn: "আপনি {a} আর {b} দুটোই বললেন। কোনটা ঠিক?",
    kn: "ನೀವು {a} ಮತ್ತು {b} ಎರಡನ್ನೂ ಹೇಳಿದಿರಿ. ಯಾವುದು ಸರಿ?",
    te: "మీరు {a} మరియు {b} రెండూ చెప్పారు. ఏది సరైనది?",
  },
  outOfRange: {
    en: "{n} seems unusual. Please say the number again.",
    hi: "{n} कुछ अलग लग रहा है। कृपया संख्या फिर से बताइए।",
    mr: "{n} जरा वेगळं वाटतंय. कृपया संख्या पुन्हा सांगा.",
    gu: "{n} થોડું અલગ લાગે છે. કૃપા કરીને સંખ્યા ફરીથી કહો.",
    bn: "{n} একটু অস্বাভাবিক লাগছে। দয়া করে সংখ্যাটা আবার বলুন।",
    kn: "{n} ಸ್ವಲ್ಪ ವಿಚಿತ್ರವಾಗಿದೆ. ದಯವಿಟ್ಟು ಸಂಖ್ಯೆಯನ್ನು ಮತ್ತೆ ಹೇಳಿ.",
    te: "{n} కొంచెం అసాధారణంగా ఉంది. దయచేసి సంఖ్యను మళ్ళీ చెప్పండి.",
  },
  yesNo: {
    en: "Please answer yes or no.",
    hi: "कृपया हाँ या नहीं में जवाब दीजिए।",
    mr: "कृपया हो किंवा नाही असं उत्तर द्या.",
    gu: "કૃપા કરીને હા કે ના માં જવાબ આપો.",
    bn: "দয়া করে হ্যাঁ বা না বলুন।",
    kn: "ದಯವಿಟ್ಟು ಹೌದು ಅಥವಾ ಇಲ್ಲ ಎಂದು ಉತ್ತರಿಸಿ.",
    te: "దయచేసి అవును లేదా కాదు అని చెప్పండి.",
  },
  choiceUnclear: {
    en: "Which one of these is it: {list}?",
    hi: "इनमें से कौन सा है: {list}?",
    mr: "यापैकी कोणतं आहे: {list}?",
    gu: "આમાંથી કયું છે: {list}?",
    bn: "এর মধ্যে কোনটা: {list}?",
    kn: "ಇವುಗಳಲ್ಲಿ ಯಾವುದು: {list}?",
    te: "వీటిలో ఏది: {list}?",
  },
  choiceTwo: {
    en: "You mentioned {a} and {b}. Which one mainly?",
    hi: "आपने {a} और {b} दोनों कहा। मुख्य रूप से कौन सा?",
    mr: "तुम्ही {a} आणि {b} दोन्ही सांगितलं. मुख्यतः कोणतं?",
    gu: "તમે {a} અને {b} બંને કહ્યું. મુખ્યત્વે કયું?",
    bn: "আপনি {a} আর {b} দুটোই বললেন। প্রধানত কোনটা?",
    kn: "ನೀವು {a} ಮತ್ತು {b} ಎರಡನ್ನೂ ಹೇಳಿದಿರಿ. ಮುಖ್ಯವಾಗಿ ಯಾವುದು?",
    te: "మీరు {a} మరియు {b} రెండూ చెప్పారు. ప్రధానంగా ఏది?",
  },
  needDate: {
    en: "Please tell the date, for example 15 July 2026.",
    hi: "कृपया तारीख बताइए, जैसे 15 जुलाई 2026।",
    mr: "कृपया तारीख सांगा, उदा. 15 जुलै 2026.",
    gu: "કૃપા કરીને તારીખ કહો, જેમ કે 15 જુલાઈ 2026.",
    bn: "দয়া করে তারিখটা বলুন, যেমন 15 জুলাই 2026।",
    kn: "ದಯವಿಟ್ಟು ದಿನಾಂಕ ಹೇಳಿ, ಉದಾ. 15 ಜುಲೈ 2026.",
    te: "దయచేసి తేదీ చెప్పండి, ఉదా. 15 జూలై 2026.",
  },
  futureDate: {
    en: "{d} is in the future. Please tell the date again.",
    hi: "{d} आगे की तारीख है। कृपया तारीख फिर से बताइए।",
    mr: "{d} ही पुढची तारीख आहे. कृपया तारीख पुन्हा सांगा.",
    gu: "{d} ભવિષ્યની તારીખ છે. કૃપા કરીને તારીખ ફરીથી કહો.",
    bn: "{d} ভবিষ্যতের তারিখ। দয়া করে তারিখটা আবার বলুন।",
    kn: "{d} ಮುಂದಿನ ದಿನಾಂಕ. ದಯವಿಟ್ಟು ದಿನಾಂಕವನ್ನು ಮತ್ತೆ ಹೇಳಿ.",
    te: "{d} భవిష్యత్ తేదీ. దయచేసి తేదీని మళ్ళీ చెప్పండి.",
  },
  listCount: {
    en: "I expected {n} numbers but heard {m}. Please tell all {n} again.",
    hi: "मुझे {n} संख्याएँ चाहिए थीं, पर {m} सुनाई दीं। कृपया सभी {n} फिर से बताइए।",
    mr: "मला {n} संख्या हव्या होत्या, पण {m} ऐकू आल्या. कृपया सर्व {n} पुन्हा सांगा.",
    gu: "મને {n} સંખ્યાઓ જોઈતી હતી, પણ {m} સંભળાઈ. કૃપા કરીને બધી {n} ફરીથી કહો.",
    bn: "আমার {n}টি সংখ্যা দরকার ছিল, কিন্তু {m}টি শুনলাম। দয়া করে সবগুলো আবার বলুন।",
    kn: "ನನಗೆ {n} ಸಂಖ್ಯೆಗಳು ಬೇಕಿತ್ತು, ಆದರೆ {m} ಕೇಳಿಸಿತು. ದಯವಿಟ್ಟು ಎಲ್ಲಾ {n} ಮತ್ತೆ ಹೇಳಿ.",
    te: "నాకు {n} సంఖ్యలు కావాలి, కానీ {m} వినిపించాయి. దయచేసి మొత్తం {n} మళ్ళీ చెప్పండి.",
  },
  overTotal: {
    en: "Together these make {sum}, more than the total of {total}. Please tell this number again.",
    hi: "इनका जोड़ {sum} है, जो कुल {total} से ज़्यादा है। कृपया यह संख्या फिर से बताइए।",
    mr: "यांची बेरीज {sum} होते, जी एकूण {total} पेक्षा जास्त आहे. कृपया ही संख्या पुन्हा सांगा.",
    gu: "આનો સરવાળો {sum} થાય છે, જે કુલ {total} કરતાં વધારે છે. કૃપા કરીને આ સંખ્યા ફરીથી કહો.",
    bn: "এগুলো যোগ করলে {sum} হয়, যা মোট {total}-এর চেয়ে বেশি। দয়া করে এই সংখ্যাটা আবার বলুন।",
    kn: "ಇವುಗಳ ಮೊತ್ತ {sum}, ಇದು ಒಟ್ಟು {total} ಕ್ಕಿಂತ ಹೆಚ್ಚು. ದಯವಿಟ್ಟು ಈ ಸಂಖ್ಯೆಯನ್ನು ಮತ್ತೆ ಹೇಳಿ.",
    te: "ఇవి కలిపితే {sum}, ఇది మొత్తం {total} కంటే ఎక్కువ. దయచేసి ఈ సంఖ్యను మళ్ళీ చెప్పండి.",
  },
  notAnswered: { en: "Not answered", hi: "जवाब नहीं दिया", mr: "उत्तर दिलं नाही", gu: "જવાબ આપ્યો નથી", bn: "উত্তর দেওয়া হয়নি", kn: "ಉತ್ತರಿಸಿಲ್ಲ", te: "జవాబు ఇవ్వలేదు" },
  yes: { en: "Yes", hi: "हाँ", mr: "हो", gu: "હા", bn: "হ্যাঁ", kn: "ಹೌದು", te: "అవును" },
  no: { en: "No", hi: "नहीं", mr: "नाही", gu: "ના", bn: "না", kn: "ಇಲ್ಲ", te: "కాదు" },
};

// Merge the extra languages' words and messages into the tables above.
YES_WORDS.push(...EXTRA.YES_WORDS);
SOFT_YES_WORDS.push(...EXTRA.SOFT_YES_WORDS);
NO_WORDS.push(...EXTRA.NO_WORDS);
SKIP_PHRASES.push(...EXTRA.SKIP_PHRASES);
EXTRA.MONTHS.forEach((words, i) => MONTHS[i].push(...words));
for (const [days, words] of EXTRA.RELATIVE_DAYS) RELATIVE_DAYS.find(([d]) => d === days)[1].push(...words);
for (const [key, byLang] of Object.entries(EXTRA.MESSAGES)) Object.assign(MESSAGES[key], byLang);

const fill = (s, vars) => s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ""));

// A message in every language, as { en, hi, mr, ... }.
function msgAll(key, vars = {}) {
  return Object.fromEntries(LANG_CODES.map((l) => [l, fill(MESSAGES[key][l] || MESSAGES[key].en, vars)]));
}

// Formats an ISO date (YYYY-MM-DD) like "15 July 2026" in the given language.
function formatDate(iso, lang) {
  const [y, m, d] = iso.split("-").map(Number);
  try {
    return new Intl.DateTimeFormat(LANGS[lang]?.locale || "en-IN", {
      day: "numeric", month: "long", year: "numeric", timeZone: "UTC", numberingSystem: "latn",
    }).format(new Date(Date.UTC(y, m - 1, d)));
  } catch {
    return iso;
  }
}

module.exports = {
  LANGS, LANG_CODES, DIGIT_ZEROS, ALL_NUMBER_WORDS, YES_WORDS, SOFT_YES_WORDS, NO_WORDS,
  SKIP_PHRASES, MONTHS, RELATIVE_DAYS, MESSAGES, msgAll, formatDate,
};
