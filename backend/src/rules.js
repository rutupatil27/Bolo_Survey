// Offline interpreter: works with NO API key, in all 7 languages.
// Turns one spoken answer into a structured value for its question type,
// or asks ONE clarifying follow-up when the answer is ambiguous.
//
// Question types: yesno, number, number_list, date, choice, text.

const L = require("./languages");

const ALONE_WORDS = ["akela", "akeli", "akele", "alone", "अकेला", "अकेली", "अकेले", "एकटा", "एकटी"];
const BROKEN_PHRASES = ["kaam nahi", "kaam nahin", "kharab", "broken", "not working", "काम नहीं", "खराब", "बंद"];

// Converts every supported script's digits (Devanagari, Bengali, Odia, Urdu…) to 0-9.
const DIGIT_RE = new RegExp(`[${L.DIGIT_ZEROS.map((z) => `\\u${z.toString(16).padStart(4, "0")}-\\u${(z + 9).toString(16).padStart(4, "0")}`).join("")}]`, "g");
function asciiDigits(text) {
  return String(text || "").replace(DIGIT_RE, (ch) => {
    const code = ch.charCodeAt(0);
    const zero = L.DIGIT_ZEROS.find((z) => code >= z && code <= z + 9);
    return String(code - zero);
  });
}

function normalize(text) {
  return asciiDigits(text)
    .toLowerCase()
    .replace(/[.,!?।॥"'`:;()؟،۔]/g, " ")
    .replace(/(\d)\s*-\s*(\d)/g, "$1 $2") // "3-4" -> "3 4"
    .replace(/[-/]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const tokens = (text) => normalize(text).split(" ").filter(Boolean);

function hasPhrase(text, phrases) {
  const padded = ` ${normalize(text)} `;
  return phrases.some((p) => p && padded.includes(` ${normalize(p)} `));
}

function hasToken(text, words) {
  const set = new Set(tokens(text));
  return words.some((w) => set.has(w));
}

// Every number mentioned, in order (digits in any script, or number words).
function extractNumbers(text) {
  const out = [];
  for (const tok of tokens(text)) {
    if (/^\d+$/.test(tok)) out.push(Number(tok));
    else if (Object.prototype.hasOwnProperty.call(L.ALL_NUMBER_WORDS, tok)) out.push(L.ALL_NUMBER_WORDS[tok]);
  }
  return out;
}

const allLangs = (fn) => Object.fromEntries(L.LANG_CODES.map((l) => [l, fn(l)]));
const pick = (obj, lang) => (obj && (obj[lang] || obj.en || Object.values(obj).find(Boolean))) || "";

// Human-readable version of a value in every language (used by both engines).
function displayFor(question, status, value) {
  if (status === "skipped") return L.msgAll("notAnswered");
  if (status !== "clear") return null;
  switch (question.type) {
    case "yesno":
      return L.msgAll(value ? "yes" : "no");
    case "date":
      return allLangs((l) => L.formatDate(value, l));
    case "choice": {
      const o = (question.options || []).find((x) => x.value === value);
      return allLangs((l) => (o ? pick(o.label, l) : String(value)));
    }
    case "number_list":
    case "text_list":
      return allLangs(() => value.join(", "));
    default:
      return allLangs(() => String(value));
  }
}

const clear = (question, value) => ({ status: "clear", value, display: displayFor(question, "clear", value), followUp: null, engine: "rules" });
const unclear = (key, vars) => ({ status: "unclear", value: null, display: null, followUp: L.msgAll(key, vars), engine: "rules" });
const skipped = (question) => ({ status: "skipped", value: null, display: displayFor(question, "skipped"), followUp: null, engine: "rules" });

function interpretNumber(q, text) {
  const min = q.min ?? 0;
  const max = q.max ?? 1000;
  if (hasToken(text, ALONE_WORDS) && min <= 1) return clear(q, 1);
  const nums = [...new Set(extractNumbers(text))];
  if (nums.length === 0) return unclear("needNumber");
  if (nums.length > 1) return unclear("range", { a: nums[0], b: nums[1] });
  const n = nums[0];
  if (n < min || n > max) return unclear("outOfRange", { n });
  return clear(q, n);
}

function interpretNumberList(q, text) {
  const min = q.min ?? 0;
  const max = q.max ?? 120;
  const nums = extractNumbers(text); // keep order and repeats: "8, 8" are two people
  if (nums.length === 0) return unclear("needNumber");
  const bad = nums.find((n) => n < min || n > max);
  if (bad !== undefined) return unclear("outOfRange", { n: bad });
  return clear(q, nums);
}

function interpretYesNo(q, text) {
  if (hasPhrase(text, BROKEN_PHRASES)) return clear(q, false); // "hai par kharab hai" -> not working
  const yes = hasToken(text, L.YES_WORDS);
  const no = hasToken(text, L.NO_WORDS);
  const softYes = hasToken(text, L.SOFT_YES_WORDS);
  if (no && !yes) return clear(q, false);
  if (no && yes) return unclear("yesNo");
  if (yes || softYes) return clear(q, true);
  return unclear("yesNo");
}

// Every phrase that identifies an option: its value, labels in all languages
// (each part of "A / B" separately) and any extra keywords.
function optionPhrases(o) {
  const labels = Object.values(o.label || {}).flatMap((s) => String(s).split("/"));
  return [o.value, ...labels, ...(o.keywords || [])].map((s) => String(s).trim()).filter(Boolean);
}

function interpretChoice(q, text, lang) {
  const padded = ` ${normalize(text)} `;
  let matches = [];
  for (const o of q.options || []) {
    const hits = optionPhrases(o).map(normalize).filter((p) => p && padded.includes(` ${p} `));
    if (hits.length) matches.push({ o, best: hits.sort((a, b) => b.length - a.length)[0] });
  }
  // "public tap" also contains "tap": drop an option whose phrase sits inside another's.
  matches = matches.filter((m) => !matches.some((x) => x !== m && x.best.length > m.best.length && x.best.includes(m.best)));
  if (matches.length === 1) return clear(q, matches[0].o.value);
  if (matches.length > 1) {
    const [a, b] = matches;
    return { ...unclear("choiceTwo"), followUp: allLangs((l) => L.MESSAGES.choiceTwo[l].replace("{a}", pick(a.o.label, l)).replace("{b}", pick(b.o.label, l))) };
  }
  return {
    ...unclear("choiceUnclear"),
    followUp: allLangs((l) => L.MESSAGES.choiceUnclear[l].replace("{list}", (q.options || []).map((o) => pick(o.label, l)).join(", "))),
  };
}

const iso = (y, m, d) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const validDate = (y, m, d) => {
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
};

function findMonth(text) {
  for (const tok of tokens(text)) {
    for (let i = 0; i < L.MONTHS.length; i++) {
      // Short names must match exactly ("mai" must not match "main" = "I").
      if (L.MONTHS[i].some((w) => (w.length <= 4 ? tok === w : tok.startsWith(w)))) return i + 1;
    }
  }
  return null;
}

function interpretDate(q, text, now) {
  const today = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
  const raw = asciiDigits(text).toLowerCase();
  let y, m, d, yearAssumed = false;

  const rel = L.RELATIVE_DAYS.slice().reverse().find(([, words]) => hasPhrase(text, words));
  const numeric = raw.match(/(\d{1,2})\s*[/.-]\s*(\d{1,2})\s*[/.-]\s*(\d{2,4})/);
  const isoMatch = raw.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);

  if (isoMatch) {
    [y, m, d] = [Number(isoMatch[1]), Number(isoMatch[2]), Number(isoMatch[3])];
  } else if (numeric) {
    // Indian order: day/month/year
    [d, m, y] = [Number(numeric[1]), Number(numeric[2]), Number(numeric[3])];
    if (y < 100) y += 2000;
  } else {
    const month = findMonth(text);
    const nums = extractNumbers(text);
    const year = nums.find((n) => n >= 1900 && n <= 2100);
    const day = nums.find((n) => n >= 1 && n <= 31);
    if (month && day) {
      m = month;
      d = day;
      if (year) y = year;
      else {
        // "15 July" -> the most recent 15 July; the read-back lets the resident correct it.
        y = today.getUTCFullYear();
        if (Date.UTC(y, m - 1, d) > today.getTime()) y -= 1;
        yearAssumed = true;
      }
    } else if (rel) {
      const dt = new Date(today.getTime() - rel[0] * 86400000);
      [y, m, d] = [dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate()];
    } else {
      return unclear("needDate");
    }
  }
  if (!validDate(y, m, d)) return unclear("needDate");
  const value = iso(y, m, d);
  if (q.pastOnly !== false && Date.UTC(y, m - 1, d) > today.getTime()) {
    return { ...unclear("futureDate"), followUp: allLangs((l) => L.MESSAGES.futureDate[l].replace("{d}", L.formatDate(value, l))) };
  }
  return { ...clear(q, value), yearAssumed };
}

function interpretText(q, text) {
  return clear(q, String(text).trim());
}

// Several names (or other short texts) said in one go: "Parag Patil, Rutuja Patil and Om Patil".
const LIST_SPLIT = /\s*(?:,|،|;|\band\b|\baur\b|\sऔर\s|\sआणि\s|\sઅને\s|\sএবং\s|\sಮತ್ತು\s|\sమరియు\s|\sଏବଂ\s|\sਅਤੇ\s|\sআৰু\s|\sاور\s)\s*/i;
function interpretTextList(q, text) {
  const items = String(text).split(LIST_SPLIT).map((s) => s.trim()).filter(Boolean);
  return items.length ? clear(q, items) : unclear("noHear");
}

function interpretOne(question, transcript, lang, now) {
  const text = String(transcript || "").trim();
  if (!text) return unclear("noHear");
  if (hasPhrase(text, L.SKIP_PHRASES)) return skipped(question);
  switch (question.type) {
    case "number": return interpretNumber(question, text);
    case "number_list": return interpretNumberList(question, text);
    case "yesno": return interpretYesNo(question, text);
    case "choice": return interpretChoice(question, text, lang);
    case "date": return interpretDate(question, text, now);
    case "text_list": return interpretTextList(question, text);
    default: return interpretText(question, text);
  }
}

// `transcript` may hold several attempts joined by " | " (answer | reply to follow-up).
// The latest reply wins when it is clear on its own ("teen chaar | chaar" -> 4);
// otherwise the attempts are read together ("15 | July 2026").
function interpretWithRules(question, transcript, lang = "en", now = new Date()) {
  const parts = String(transcript || "").split("|").map((p) => p.trim()).filter(Boolean);
  if (parts.length <= 1) return interpretOne(question, parts[0] || "", lang, now);
  const latest = interpretOne(question, parts[parts.length - 1], lang, now);
  if (latest.status !== "unclear") return latest;
  const combined = interpretOne(question, parts.join(" "), lang, now);
  return combined.status === "clear" ? combined : latest;
}

module.exports = { interpretWithRules, displayFor, extractNumbers, normalize, pick };
