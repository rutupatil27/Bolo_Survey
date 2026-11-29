// Voice commands: turns one spoken sentence into a list of actions.
// A sentence may chain several commands:
//   "Create a new survey Water check, add first question is water coming yes or no,
//    add second question when did water last come date type, and take the survey in Telugu"
// -> create_survey, add_question, add_question, start_survey
//
// Understands English and Hinglish / Hindi command words. Gemini (if set) is used
// only when these rules can't make sense of the sentence.

const L = require("./languages");
const { draftOffline } = require("./draft");

const B = "(?<=^|[\\s,.;:!?।])"; // word start that also works for Indian scripts
const E = "(?=$|[\\s,.;:!?।])"; // word end

// Phrases that START a command. The text between two starts belongs to the first one.
const TRIGGERS = [
  `(?:create|make)\\s+(?:a\\s+)?(?:new\\s+)?survey${E}`,
  `naya\\s+survey`, `नया\\s+सर्वे`,
  `add\\s+(?:the\\s+|a\\s+)?(?:(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|next|another|new|one\\s+more)\\s+)?question${E}`,
  `(?:(?:pehla|pahla|dusra|doosra|teesra|tisra|agla|ek\\s+aur|ek)\\s+)?(?:sawal|savaal|sawaal|prashn)\\s+(?:jodo|jodiye|add\\s+karo)${E}`,
  `(?:(?:पहला|दूसरा|तीसरा|अगला|एक\\s+और)\\s+)?(?:सवाल|प्रश्न)\\s+(?:जोड़ो|जोड़िए|जोडो)`,
  `save${E}(?=\\s*(?:$|[,.;!]|and\\b|then\\b|the\\s+survey|survey|it\\b|karo))`, `सेव\\s+करो`,
  `(?:start|take|begin|conduct|run)${E}(?=(?:\\s+\\S+){0,6}?\\s+(?:survey|interview|सर्वे)${E})`,
  `(?:start|take|begin)\\s+(?:it|the\\s+survey|survey|interview)${E}`,
  `next\\s+(?:home|house|household|family|survey)${E}`, `agla\\s+ghar`, `अगला\\s+घर`,
  `(?:open|show|go\\s+to)\\s+(?:the\\s+)?(?:reports?|verification|verify|responses|builder|survey\\s+builder|home|surveys)${E}`,
  `go\\s+(?:back\\s+)?home${E}`,
  `(?:stop|cancel)${E}(?=\\s*$)`,
];
const TRIGGER_RE = new RegExp(`${B}(?:${TRIGGERS.join("|")})`, "giu");

const LANG_NAMES = {
  ...require("./languages-extra").LANG_NAMES,
  en: ["english", "angrezi", "अंग्रेज़ी", "अंग्रेजी"],
  hi: ["hindi", "हिंदी", "हिन्दी"],
  mr: ["marathi", "मराठी"],
  gu: ["gujarati", "ગુજરાતી", "गुजराती"],
  bn: ["bengali", "bangla", "বাংলা", "बंगाली"],
  kn: ["kannada", "ಕನ್ನಡ", "कन्नड़", "कन्नड"],
  te: ["telugu", "తెలుగు", "तेलुगु"],
};

// Language of a piece of text, from its script.
function scriptLang(text) {
  const s = String(text);
  if (/[؀-ۿ]/.test(s)) return "ur";
  if (/[਀-੿]/.test(s)) return "pa";
  if (/[଀-୿]/.test(s)) return "or";
  if (/[ഀ-ൿ]/.test(s)) return "ml";
  if (/[ఀ-౿]/.test(s)) return "te";
  if (/[ಀ-೿]/.test(s)) return "kn";
  if (/[ঀ-৿]/.test(s)) return "bn";
  if (/[઀-૿]/.test(s)) return "gu";
  if (/[ऀ-ॿ]/.test(s)) return "hi";
  return "en";
}

const clean = (s) => String(s || "").replace(/^[\s,.;:\-–—]+|[\s,.;:\-–—]+$/g, "").replace(/\s+/g, " ").trim();
const stripTrailingJoiners = (s) => clean(String(s).replace(/(?:[\s,]+(?:and|then|and then|aur|phir|और|फिर))+\s*$/i, ""));
const capitalize = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const words = (s) => String(s).toLowerCase().normalize("NFC").split(/[^\p{L}\p{N}]+/u).filter(Boolean);

// ---- type hints spoken with a question: "..., yes or no type" ----
const TYPE_HINTS = [
  ["yesno", /[\s,(-]*(?:(?:it'?s|it\s+is|answer(?:\s+is)?|type(?:\s+is)?)\s+)?(?:a\s+)?(?:yes\s*(?:or|\/)?\s*no|haan\s+ya\s+nahi|हाँ\s+या\s+नहीं)(?:\s+(?:type|question|answer))?[\s.)]*$/iu],
  ["date", /[\s,(-]*(?:(?:(?:it'?s|it\s+is|answer(?:\s+is)?|type(?:\s+is)?)\s+(?:a\s+)?date)|(?:date|tarikh|तारीख)\s+(?:type|question|answer))[\s.)]*$/iu],
  ["number_list", /[\s,(-]*(?:(?:list\s+of\s+numbers|number\s+list|list)\s+(?:type|question|answer)?|(?:type|answer)\s+(?:is\s+)?(?:a\s+)?list(?:\s+of\s+numbers)?)[\s.)]*$/iu],
  ["number", /[\s,(-]*(?:(?:(?:it'?s|it\s+is|answer(?:\s+is)?|type(?:\s+is)?)\s+(?:a\s+)?number)|number\s+(?:type|question|answer)|sankhya)[\s.)]*$/iu],
  ["text", /[\s,(-]*(?:free\s+text|text\s+(?:type|question|answer)|(?:type|answer)\s+(?:is\s+)?text)[\s.)]*$/iu],
];
const OPTIONS_RE = /[\s,(-]*(?:with\s+)?(?:options?|choices|vikalp|विकल्प)\s*(?:are|is|:)?\s*(.+)$/iu;

function parseQuestion(raw) {
  let text = clean(clean(raw).replace(/^(?:that|saying|which\s+says)\s+/i, ""));
  let type = null;
  let options = [];
  const opt = text.match(OPTIONS_RE);
  if (opt) {
    options = opt[1].split(/\s*(?:,|\bor\b|\band\b|\bya\b|या|और)\s*/iu).map(clean).filter(Boolean);
    text = clean(text.slice(0, opt.index));
    if (options.length >= 2) type = "choice";
  }
  for (const [t, re] of TYPE_HINTS) {
    if (re.test(text)) {
      if (!type) type = t;
      text = clean(text.replace(re, ""));
      break;
    }
  }
  if (!text) return null;
  const guess = draftOffline(text);
  const final = type || guess.type;
  const q = clean(guess.text.replace(/[?？।]+$/, "")) + "?";
  return { text: capitalize(q), type: final, options: final === "choice" ? (options.length ? options : guess.options) : [], hinted: !!type };
}

// ---- survey name matching ----
const NAME_STOP = new Set(["a", "the", "new", "survey", "surveys", "interview", "for", "of", "in", "on", "with", "mode", "language", "now", "please", "karo", "kijiye", "shuru", "सर्वे", "का", "की", "के", "mein", "में", "and", "it"]);
function matchSurvey(name, surveys) {
  const want = words(name).filter((w) => !NAME_STOP.has(w));
  if (!want.length) return null;
  let best = null;
  for (const s of surveys) {
    const have = new Set([...words(s.id.replace(/-/g, " ")), ...Object.values(s.title || {}).flatMap(words)]);
    const score = want.filter((w) => have.has(w)).length;
    if (score > 0 && (!best || score > best.score)) best = { id: s.id, title: s.title, score };
  }
  return best;
}

function findLang(text) {
  const t = ` ${String(text).toLowerCase()} `;
  for (const [code, names] of Object.entries(LANG_NAMES)) {
    for (const n of names) {
      const re = new RegExp(`${B}(?:in\\s+)?${n}(?:\\s+(?:language|mein|में|me))?${E}`, "iu");
      const m = t.match(re);
      if (m) return { code, phrase: m[0] };
    }
  }
  return null;
}

function findMode(text) {
  if (/\b(?:i\s+speak|i\s+know|assist|surveyor\s+asks)\b/i.test(text)) return "assist";
  if (/\b(?:with\s+(?:a\s+)?surveyor|surveyor\s+mode|surveyor|interpret|app\s+asks)\b/i.test(text)) return "interpret";
  if (/\b(?:self\s+mode|resident\s+alone|by\s+themselves|self)\b/i.test(text)) return "self";
  return null;
}

// ---- classify one segment ----
function classify(seg, surveys) {
  const s = clean(seg);
  const low = s.toLowerCase();

  let m = s.match(new RegExp(`^(?:(?:create|make)\\s+(?:a\\s+)?(?:new\\s+)?survey|naya\\s+survey|नया\\s+सर्वे)${E}\\s*(.*)$`, "iu"));
  if (m) {
    const title = clean(m[1].replace(/^(?:called|named|titled|for|on|about|banao|banaiye|बनाओ|बनाइए)\s+/i, "").replace(/\s+(?:banao|banaiye|बनाओ|बनाइए)$/i, "").replace(/\s+survey$/i, ""));
    return title ? { action: "create_survey", title: capitalize(title), lang: scriptLang(title) } : { action: "error", message: "create_needs_title" };
  }

  m = s.match(new RegExp(`^(?:add\\s+(?:the\\s+|a\\s+)?(?:\\S+\\s+){0,2}?question|(?:\\S+\\s+)?(?:\\S+\\s+)?(?:sawal|savaal|sawaal|prashn|सवाल|प्रश्न)\\s+(?:jodo|jodiye|add\\s+karo|जोड़ो|जोड़िए|जोडो))${E}\\s*(.*)$`, "iu"));
  if (m) {
    const q = parseQuestion(m[1]);
    return q ? { action: "add_question", ...q, lang: scriptLang(q.text) } : { action: "error", message: "question_needs_text" };
  }

  if (/^(?:save|सेव\s+करो)/iu.test(s)) return { action: "save_survey" };

  if (new RegExp(`^(?:next\\s+(?:home|house|household|family|survey)|agla\\s+ghar|अगला\\s+घर)${E}`, "iu").test(s)) return { action: "next_household" };

  m = s.match(/^(?:open|show|go\s+to)\s+(?:the\s+)?(.+)$/i);
  if (m || /^go\s+(?:back\s+)?home/i.test(s)) {
    const what = (m ? m[1] : "home").toLowerCase();
    if (/report/.test(what)) {
      const hit = matchSurvey(what.replace(/reports?/g, ""), surveys);
      return { action: "navigate", to: "reports", surveyId: hit?.id || null };
    }
    if (/verif|response/.test(what)) return { action: "navigate", to: "responses" };
    if (/builder|surveys/.test(what)) return { action: "navigate", to: "builder" };
    return { action: "navigate", to: "home" };
  }

  if (/^(?:stop|cancel)$/i.test(s)) return { action: "stop" };

  // start / take a survey (also "<name> survey shuru karo")
  const hindiStart = s.match(/^(.*?)\s*(?:shuru\s+karo|shuru\s+kijiye|chalu\s+karo|शुरू\s+करो|शुरू\s+करें|चालू\s+करो)$/iu);
  m = s.match(/^(?:start|take|begin|conduct|run)\s+(.*)$/i);
  if (m || hindiStart) {
    let rest = m ? m[1] : hindiStart[1];
    const lang = findLang(rest);
    if (lang) rest = rest.replace(new RegExp(lang.phrase.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"), " ");
    const mode = findMode(rest);
    rest = rest.replace(/\b(?:with\s+(?:a\s+)?surveyor|surveyor\s+mode|surveyor|self\s+mode|resident\s+alone|self)\b/gi, " ");
    const name = clean(rest.replace(/\b(?:it|a|the|new|survey|interview|for|of|now|please)\b/gi, " "));
    const hit = matchSurvey(name, surveys);
    return { action: "start_survey", surveyName: name || null, surveyId: hit?.id || null, lang: lang?.code || null, mode };
  }

  // A sentence that is only "yes, this is all correct" etc. is not a command.
  if (/^(?:help|what\s+can\s+i\s+say)/i.test(low)) return { action: "help" };
  return null;
}

function parseCommand(text, surveys) {
  const input = String(text || "").trim();
  if (!input) return { actions: [] };
  const starts = [...input.matchAll(TRIGGER_RE)].map((m) => m.index);
  const segments = [];
  if (!starts.length || starts[0] > 0) {
    // Text before the first trigger, e.g. "water supply survey shuru karo" or "help"
    segments.push(input.slice(0, starts[0] ?? input.length));
  }
  starts.forEach((start, i) => segments.push(input.slice(start, starts[i + 1] ?? input.length)));
  const actions = segments.map((seg) => classify(stripTrailingJoiners(seg), surveys)).filter(Boolean);
  return { actions };
}

// ---- Gemini fallback ----
const COMMAND_PROMPT = `You control "Bolo Survey", a voice-first government survey app, from one spoken sentence (English, Hindi or Hinglish).
Turn it into a JSON list of actions, in order. Possible actions:
{"action":"create_survey","title":"..."}
{"action":"add_question","text":"the question","type":"yesno|number|number_list|date|choice|text","options":["..."]}
{"action":"save_survey"}
{"action":"start_survey","surveyId":"<id from the list or null for the survey just created>","lang":"en|hi|mr|gu|bn|kn|te|null","mode":"assist|interpret|self|null"}
{"action":"next_household"}
{"action":"navigate","to":"home|builder|responses|reports","surveyId":null}
Reply with JSON only: {"actions":[...]}. If the sentence is not a command, reply {"actions":[]}.`;

async function parseWithGemini(gemini, text, surveys) {
  const list = surveys.map((s) => `${s.id}: ${s.title?.en || Object.values(s.title || {})[0]}`).join("\n");
  const out = await gemini.callGemini(COMMAND_PROMPT, `Existing surveys:\n${list}\n\nSentence: "${text}"`);
  const ok = ["create_survey", "add_question", "save_survey", "start_survey", "next_household", "navigate"];
  return {
    actions: (out?.actions || []).filter((a) => ok.includes(a.action)).map((a) => ({
      ...a,
      lang: a.action === "start_survey" ? (L.LANGS[a.lang] ? a.lang : null) : scriptLang(a.text || a.title || ""),
      surveyId: a.surveyId && surveys.some((s) => s.id === a.surveyId) ? a.surveyId : null,
      type: a.type,
      options: Array.isArray(a.options) ? a.options : [],
    })),
    engine: "gemini",
  };
}

module.exports = { parseCommand, parseWithGemini, scriptLang };
