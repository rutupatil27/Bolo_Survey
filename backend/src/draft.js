// Offline "speak a question" helper: guesses the answer type from the words
// the survey designer used, in any of the 7 languages. Gemini does this better
// when a key is set; this keeps the builder useful without one.

const { normalize } = require("./rules");

const has = (text, words) => {
  const t = ` ${normalize(text)} `;
  return words.some((w) => t.includes(` ${normalize(w)} `) || t.includes(normalize(w)));
};

const DATE_WORDS = ["date", "tarikh", "tareekh", "तारीख", "तारखे", "तारीख़", "તારીખ", "তারিখ", "ದಿನಾಂಕ", "తేదీ", "when", "kab", "कब", "कधी", "ક્યારે", "কবে", "ಯಾವಾಗ", "ఎప్పుడు"];
const EACH_WORDS = ["each", "every member", "har sadasya", "har ek", "हर सदस्य", "प्रत्येक", "દરેક", "প্রত্যেক", "ಪ್ರತಿಯೊಬ್ಬ", "ప్రతి"];
const COUNT_WORDS = ["how many", "how much", "kitne", "kitni", "kitna", "कितने", "कितनी", "कितना", "किती", "કેટલા", "કેટલી", "কত", "কতজন", "ಎಷ್ಟು", "ఎన్ని", "ఎంత", "ఎంతమంది"];
// Yes/no markers anywhere in the sentence (Indian languages)...
const YESNO_WORDS = ["kya", "क्या", "का?", "का ", "શું", "কি ", "ki ", "yes or no", "haan ya nahi", "हाँ या नहीं", "ಇದೆಯೇ", "ಯೇ?", "ా?"];
// ...or an English helper verb at the START ("Is water coming?", "Does your home…").
const YESNO_START = /^(?:is|are|was|were|does|do|did|has|have|had|can|will|would|should)\s/i;
// Open questions ("What is the name…", "नाम क्या है") are free text.
const OPEN_START = /^(?:what|which|who|whom|whose|where|why|how)\s/i;
const NAME_WORDS = ["name", "naam", "नाम", "नाव", "નામ", "নাম", "ಹೆಸರು", "పేరు", "address", "pata", "पता", "पत्ता"];

function draftOffline(spoken) {
  let text = String(spoken || "").trim();
  let options = [];
  // "Where does water come from: tap, handpump, well" -> choice with options
  const colon = text.split(/[:：]/);
  if (colon.length > 1 && colon[1].includes(",")) {
    options = colon[1].split(/,| or | ya | या | किंवा | અથવા | বা | ಅಥವಾ | లేదా /).map((s) => s.trim()).filter(Boolean);
    text = colon[0].trim();
  }
  let type = "text";
  if (options.length >= 2) type = "choice";
  else if (has(text, DATE_WORDS)) type = "date";
  else if (has(text, EACH_WORDS)) type = "number_list";
  else if (has(text, COUNT_WORDS)) type = "number";
  else if (has(text, NAME_WORDS) || OPEN_START.test(text)) type = "text";
  else if (YESNO_START.test(text) || has(` ${text} `, YESNO_WORDS)) type = "yesno";
  if (!/[?？।.]$/.test(text)) text += "?";
  const label = text.replace(/[?？।.]$/, "").split(/\s+/).slice(0, 3).join(" ");
  return { type, text, label, options };
}

module.exports = { draftOffline };
