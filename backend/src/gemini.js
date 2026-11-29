// Gemini: optional, used only when GEMINI_API_KEY is set.
//   interpret()      understands free-form answers in any of the 7 languages
//   translate()      translates new questions/options into the other languages
//   draftQuestion()  turns a spoken question into text + type + options
// Every caller falls back to the offline rules if Gemini fails.

const L = require("./languages");

const API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const TIMEOUT_MS = 15000;

const apiKey = () => (process.env.GEMINI_API_KEY || "").trim();
const model = () => (process.env.GEMINI_MODEL || "gemini-3.5-flash-lite").trim();
const geminiEnabled = () => apiKey().length > 0 && apiKey() !== "your-gemini-api-key";

async function callGemini(system, user) {
  if (!geminiEnabled()) throw new Error("GEMINI_API_KEY not set");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${API_BASE}/${encodeURIComponent(model())}:generateContent`, {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey() },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: user }] }],
        generationConfig: { responseMimeType: "application/json", temperature: 0.1 },
      }),
    });
    if (!res.ok) throw new Error(`Gemini HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
    return JSON.parse(text);
  } finally {
    clearTimeout(timer);
  }
}

const LANG_LIST = L.LANG_CODES.map((c) => `${c} = ${L.LANGS[c].name}`).join(", ");

// ---------- interpret ----------

const INTERPRET_PROMPT = `You are the interpreter inside "Bolo Survey", a voice-first government household survey in India.
A resident answered ONE survey question out loud. Speech recognition transcribed it, so expect any of these languages (${LANG_LIST}), code-mixing, filler words and small transcription errors.

Decide whether the answer is CLEAR enough to record. If not, write ONE short, polite follow-up question.

Rules:
- Never guess. If the answer could mean two different things, it is "unclear".
- A range ("teen-chaar", "3 or 4") is unclear: ask which one.
- "don't know" / "pata nahi" / "skip" in any language means status "skipped".
- Earlier attempts may be joined with " | ": the later part answers your previous follow-up. Combine them.
- The follow-up must be in the resident's language AND in English.

Value format by question type:
- number: an integer.
- number_list: an array of integers in the order spoken (repeats allowed), e.g. ages [45, 40, 12, 8].
- date: "YYYY-MM-DD". Spoken dates like "15 July 2026", "15/07/2026" (day first), "kal" (= yesterday for past events). If the year is missing, use the most recent past occurrence.
- yesno: true or false. Something that exists but does not work counts as false.
- choice: exactly one of the allowed option values.
- text: the answer, cleaned up, in the resident's words.

Reply with JSON only:
{"status": "clear" | "unclear" | "skipped", "value": <value or null>, "followUp": {"<resident language code>": "...", "en": "..."} | null}`;

function interpretUserPrompt(question, transcript, lang, today) {
  const lines = [
    `Today: ${today}`,
    `Question type: ${question.type}`,
    `Question: ${question.text?.en || Object.values(question.text || {})[0] || ""}`,
    `Resident's language: ${lang} (${L.LANGS[lang]?.name || lang})`,
  ];
  if (question.type === "choice") {
    lines.push(`Allowed option values: ${(question.options || []).map((o) => `${o.value} (${o.label?.en || o.value})`).join(", ")}`);
  }
  if (question.min !== undefined || question.max !== undefined) lines.push(`Valid range: ${question.min ?? 0} to ${question.max ?? "any"}`);
  lines.push(`Transcript: "${transcript}"`);
  return lines.join("\n");
}

function validValue(question, v) {
  const inRange = (n) => Number.isInteger(n) && n >= (question.min ?? 0) && n <= (question.max ?? (question.type === "number_list" ? 120 : 1000));
  switch (question.type) {
    case "number": return inRange(v);
    case "number_list": return Array.isArray(v) && v.length > 0 && v.every(inRange);
    case "date": return typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
    case "text_list": return Array.isArray(v) && v.length > 0 && v.every((s) => typeof s === "string" && s.trim());
    case "yesno": return typeof v === "boolean";
    case "choice": return (question.options || []).some((o) => o.value === v);
    default: return typeof v === "string" && v.trim().length > 0;
  }
}

async function interpret(question, transcript, lang) {
  const today = new Date().toISOString().slice(0, 10);
  const out = await callGemini(INTERPRET_PROMPT, interpretUserPrompt(question, transcript, lang, today));
  if (!out || !["clear", "unclear", "skipped"].includes(out.status)) throw new Error("bad status");
  if (out.status === "clear" && !validValue(question, out.value)) throw new Error("bad value");
  if (out.status === "clear" && question.type === "date" && question.pastOnly !== false && out.value > today) {
    throw new Error("future date"); // let the rules produce the localized follow-up
  }
  if (out.status === "unclear" && !(out.followUp && (out.followUp[lang] || out.followUp.en))) throw new Error("no follow-up");
  const followUp = out.status === "unclear" ? { en: out.followUp.en || out.followUp[lang], [lang]: out.followUp[lang] || out.followUp.en } : null;
  return { status: out.status, value: out.status === "clear" ? out.value : null, followUp, engine: "gemini" };
}

// ---------- translate ----------

const TRANSLATE_PROMPT = `You translate short survey texts for Indian government household surveys.
Translate into simple, everyday spoken language that rural and semi-urban residents understand, in the native script of each language.
Keep numbers as digits. Reply with JSON only: {"<language code>": {"<key>": "<translation>"}}.`;

// texts: { key: "text" } in language `from`; returns { lang: { key: "..." } } for every target.
async function translate(texts, from, targets) {
  const user = `Source language: ${from} (${L.LANGS[from]?.name})\nTarget languages: ${targets.map((c) => `${c} (${L.LANGS[c]?.name})`).join(", ")}\nTexts: ${JSON.stringify(texts)}`;
  const out = await callGemini(TRANSLATE_PROMPT, user);
  const result = {};
  for (const t of targets) {
    if (!out?.[t]) continue;
    result[t] = {};
    for (const k of Object.keys(texts)) if (typeof out[t][k] === "string") result[t][k] = out[t][k];
  }
  return result;
}

// ---------- draft a question from speech ----------

const DRAFT_PROMPT = `A survey designer spoke a question they want to add to an Indian government household survey.
Turn it into a clean survey question. Choose the best type:
yesno (answer is yes/no), number (a count), number_list (one number per person, e.g. ages), date, choice (one of a few options; list them), text (free answer).
Write the question in the designer's language, plus a 1-3 word label. Reply with JSON only:
{"type": "...", "text": "...", "label": "...", "options": ["...", "..."]}  (options only for choice)`;

async function draftQuestion(spoken, lang) {
  const out = await callGemini(DRAFT_PROMPT, `Designer's language: ${lang} (${L.LANGS[lang]?.name})\nSpoken: "${spoken}"`);
  return { type: out.type, text: out.text, label: out.label, options: Array.isArray(out.options) ? out.options : [] };
}

module.exports = { interpret, translate, draftQuestion, geminiEnabled, model, callGemini };
