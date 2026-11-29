// Browser voice helpers: speech-to-text (Web Speech API) and text-to-speech.
// Speech-to-text is free and needs no API key; speaking falls back to Gemini's voice.
// Both browser parts are free. Speech recognition works in Chrome, Edge
// and Safari (all 7 Indian locales); other browsers get a typing fallback.

import { CONFIRM_EXTRA, LANGS } from "./i18n";
import { apiFetch } from "./auth";

const localeFor = (lang) => LANGS[lang]?.locale || "en-IN";

export function speechSupported() {
  if (typeof window === "undefined") return false;
  return !!(window.SpeechRecognition || window.webkitSpeechRecognition);
}

// Starts listening once. Resolves with the final transcript ("" if nothing was heard).
// Keeps listening through short pauses: it stops only after `silenceMs` of silence
// once the person has started speaking (so "house number 12 ... Gandhi road" is
// heard as one answer), after `startMs` if nobody speaks, or after `maxMs` in total.
export function listen({ lang, onInterim, silenceMs = 2500, startMs = 9000, maxMs = 30000 }) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const rec = new SR();
  rec.lang = localeFor(lang);
  rec.interimResults = true;
  rec.continuous = true;
  rec.maxAlternatives = 1;

  let finalText = "";
  let interimText = "";
  let settled = false;
  let silenceTimer = null;
  const stopNow = () => {
    try {
      rec.stop();
    } catch {}
  };
  const startTimer = setTimeout(() => {
    if (!finalText && !interimText) stopNow();
  }, startMs);
  const maxTimer = setTimeout(stopNow, maxMs);
  const clearTimers = () => {
    clearTimeout(startTimer);
    clearTimeout(maxTimer);
    clearTimeout(silenceTimer);
  };

  const promise = new Promise((resolve, reject) => {
    rec.onresult = (e) => {
      // Rebuild from all results. Android Chrome repeats earlier words in each new
      // final result ("my", "my name", "my name is ..."), so a final that starts
      // with what we already have replaces it instead of being added.
      let acc = "";
      let interim = "";
      for (let i = 0; i < e.results.length; i++) {
        const r = e.results[i];
        const part = r[0].transcript.trim();
        if (!part) continue;
        if (r.isFinal) acc = acc && part.toLowerCase().startsWith(acc.toLowerCase()) ? part : acc ? `${acc} ${part}` : part;
        else interim += ` ${part}`;
      }
      finalText = acc;
      interimText = interim.trim();
      onInterim?.(`${finalText} ${interimText}`.trim());
      clearTimeout(silenceTimer);
      silenceTimer = setTimeout(stopNow, silenceMs);
    };
    rec.onerror = (e) => {
      if (e.error === "no-speech" || e.error === "aborted") return; // ends quietly -> onend
      if (settled) return;
      settled = true;
      clearTimers();
      reject(new Error(e.error === "not-allowed" ? "mic-blocked" : e.error));
    };
    rec.onend = () => {
      clearTimers();
      if (!settled) {
        settled = true;
        resolve(`${finalText} ${interimText}`.trim());
      }
    };
  });
  rec.start();
  return {
    promise,
    stop: stopNow,
    abort: () => {
      clearTimers();
      try {
        rec.abort();
      } catch {}
    },
  };
}

function findVoice(lang) {
  if (typeof window === "undefined" || !window.speechSynthesis) return null;
  const voices = window.speechSynthesis.getVoices();
  const want = localeFor(lang).toLowerCase();
  const prefix = want.split("-")[0];
  return voices.find((v) => v.lang.toLowerCase().replace("_", "-") === want) || voices.find((v) => v.lang.toLowerCase().startsWith(prefix)) || null;
}

// ---- Speaking ----
// 1. The phone's own voice, when it has one for the language (free, instant, works offline).
// 2. Otherwise Gemini's voice from our server (every language; needs internet + a Gemini key).
// 3. Otherwise the question is only shown on screen.

let serverVoice = null; // null = not checked yet
let serverVoiceCheck = null;
function checkServerVoice() {
  if (serverVoice !== null) return Promise.resolve(serverVoice);
  if (!serverVoiceCheck) {
    serverVoiceCheck = fetch("/api/health", { cache: "no-store" })
      .then((r) => r.json())
      .then((h) => (serverVoice = !!h.tts && h.ttsAvailable !== false))
      .catch(() => false); // offline: try again later
  }
  return serverVoiceCheck.finally(() => (serverVoiceCheck = null));
}

// Voices load asynchronously in Chrome; resolves true/false once they are known.
export function hasDeviceVoice(lang) {
  return new Promise((resolve) => {
    if (typeof window === "undefined" || !window.speechSynthesis) return resolve(false);
    if (window.speechSynthesis.getVoices().length) return resolve(!!findVoice(lang));
    const done = () => resolve(!!findVoice(lang));
    window.speechSynthesis.addEventListener("voiceschanged", done, { once: true });
    setTimeout(done, 1500);
  });
}

// Can the app speak this language at all (phone voice or Gemini voice)?
export async function hasVoice(lang) {
  if (await hasDeviceVoice(lang)) return true;
  return checkServerVoice();
}

// Which voice will be used: "device" | "gemini" | "none".
export async function voiceSource(lang) {
  if (await hasDeviceVoice(lang)) return "device";
  return (await checkServerVoice()) ? "gemini" : "none";
}

const audioCache = new Map(); // "lang|text" -> Promise<object URL>
function geminiAudio(text, lang, fixed) {
  const key = `${lang}|${text}`;
  if (!audioCache.has(key)) {
    const p = apiFetch("/api/tts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, lang, fixed }),
    }).then(async (r) => {
      // 429/501/502: the Gemini voice limit is used up or voice is off: stop asking for it.
      if (r.status === 429 || r.status === 501) serverVoice = false;
      if (!r.ok) throw new Error(`tts ${r.status}`);
      return URL.createObjectURL(await r.blob());
    });
    p.catch(() => audioCache.delete(key)); // let a later try fetch it again
    audioCache.set(key, p);
  }
  return audioCache.get(key);
}

let current = null; // { audio, finish } while Gemini audio plays
let speakToken = 0;

function speakWithDevice(text, lang) {
  return new Promise((resolve) => {
    const voice = findVoice(lang);
    const u = new SpeechSynthesisUtterance(text);
    u.lang = localeFor(lang);
    if (voice) u.voice = voice;
    u.rate = 0.9;
    let done = false;
    const finish = () => {
      if (!done) {
        done = true;
        resolve(true);
      }
    };
    u.onend = finish;
    u.onerror = finish;
    // Some browsers never fire onend; don't let the survey get stuck.
    setTimeout(finish, 2500 + text.length * 90);
    window.speechSynthesis.speak(u);
  });
}

async function speakWithGemini(text, lang, fixed, token) {
  let url;
  try {
    url = await geminiAudio(text, lang, fixed);
  } catch {
    return false; // busy or offline: the text stays on screen
  }
  if (token !== speakToken) return true; // stopped while loading (not a failure)
  return new Promise((resolve) => {
    const audio = new Audio(url);
    audio.playbackRate = 0.92; // a little slower: clearer for older residents (pitch is kept)
    let done = false;
    const finish = (ok = true) => {
      if (done) return;
      done = true;
      if (current?.audio === audio) current = null;
      resolve(ok);
    };
    current = { audio, finish };
    audio.onended = finish;
    audio.onerror = () => finish(false);
    audio.play().catch(() => finish(false)); // autoplay blocked: carry on silently
  });
}

// Speaks text aloud. Resolves true once spoken, false if no voice could speak it
// (the text is then only on screen). fixed = a question or prompt (the server may
// keep its audio); leave false for anything with personal answers.
export async function speak(text, lang, { fixed = false } = {}) {
  if (typeof window === "undefined" || !text) return false;
  stopSpeaking();
  const token = ++speakToken;
  if (window.speechSynthesis && (findVoice(lang) || lang === "en")) return speakWithDevice(text, lang);
  if (await checkServerVoice()) {
    if (token !== speakToken) return true;
    return speakWithGemini(text, lang, fixed, token);
  }
  return false; // no voice for this language: show text only
}

// Prepares Gemini audio for upcoming questions, one at a time, so they play
// without waiting. Does nothing when the phone has its own voice.
export async function prefetchSpeech(texts, lang) {
  if (await hasDeviceVoice(lang)) return;
  if (!(await checkServerVoice())) return;
  for (const text of [...new Set(texts.filter(Boolean))]) {
    try {
      await apiFetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, lang, fixed: true, prefetch: true }),
      });
    } catch {
      return; // offline: stop warming
    }
  }
}

export function stopSpeaking() {
  speakToken++;
  if (typeof window !== "undefined" && window.speechSynthesis) window.speechSynthesis.cancel();
  if (current) {
    current.audio.pause();
    current.finish();
  }
}

// Understands the resident's reply to "Is everything correct?" in any language.
const YES = ["haan", "han", "ha", "yes", "sahi", "theek", "thik", "ok", "okay", "correct", "हाँ", "हां", "सही", "ठीक", "हो", "होय", "बरोबर", "હા", "સાચું", "બરાબર", "হ্যাঁ", "ঠিক", "ಹೌದು", "ಸರಿ", "అవును", "సరే", "సరైనవే"];
const NO = ["nahi", "nahin", "no", "galat", "badlo", "change", "wrong", "नहीं", "नही", "गलत", "बदलो", "नाही", "चूक", "ના", "ખોટું", "না", "ভুল", "ಇಲ್ಲ", "ತಪ್ಪು", "కాదు", "తప్పు", "లేదు"];
YES.push(...CONFIRM_EXTRA.yes);
NO.push(...CONFIRM_EXTRA.no);

export function confirmIntent(text) {
  const t = ` ${String(text || "").toLowerCase().replace(/[.,!?।]/g, " ")} `;
  const has = (words) => words.some((w) => t.includes(` ${w} `));
  if (has(NO)) return "no";
  if (has(YES)) return "yes";
  return "unknown";
}
