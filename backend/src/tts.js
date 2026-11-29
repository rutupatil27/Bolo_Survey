// Gemini text-to-speech: a voice for every language, even when the phone has none.
//
// The free Gemini tier allows only a few speech requests per minute per model, so:
//   - fixed texts (questions, prompts) are saved to disk once and reused forever;
//   - other texts (read-backs that contain answers) are kept only in memory, never on disk;
//   - calls go out one at a time, and on a rate limit the next TTS model is tried;
//   - the same text asked twice at once is generated only once.
// Callers fall back to "show the text on screen" if this fails.

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const gemini = require("./gemini");

const API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const TIMEOUT_MS = 30000;
const MAX_CHARS = 1500;
const DEFAULT_MODELS = ["gemini-3.8-flash-lite-tts", "gemini-3.8-flash-tts", "gemini-3.1-flash-tts-preview"];

const models = () =>
  (process.env.GEMINI_TTS_MODEL || "").split(",").map((m) => m.trim()).filter(Boolean).concat(DEFAULT_MODELS).filter((m, i, a) => a.indexOf(m) === i);
const voiceName = () => (process.env.GEMINI_TTS_VOICE || "Kore").trim();
const ttsEnabled = () => gemini.geminiEnabled() && process.env.GEMINI_TTS !== "off";

const cacheDir = () => path.join(process.env.DATA_DIR || path.join(__dirname, "..", "data"), "tts-cache");
const keyFor = (text, lang) => crypto.createHash("sha256").update(`${voiceName()}|${lang}|${text}`).digest("hex");

// Small in-memory cache for everything (fixed + personal), newest kept.
const memory = new Map();
const MEMORY_MAX = 200;
function remember(key, buf) {
  memory.delete(key);
  memory.set(key, buf);
  if (memory.size > MEMORY_MAX) memory.delete(memory.keys().next().value);
}

// Models that hit the rate limit rest until this time (ms).
const restUntil = new Map();

// Wraps raw 16-bit PCM in a WAV header so every browser can play it.
function pcmToWav(pcm, rate = 24000, channels = 1) {
  const h = Buffer.alloc(44);
  h.write("RIFF", 0);
  h.writeUInt32LE(36 + pcm.length, 4);
  h.write("WAVE", 8);
  h.write("fmt ", 12);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(channels, 22);
  h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * channels * 2, 28);
  h.writeUInt16LE(channels * 2, 32);
  h.writeUInt16LE(16, 34);
  h.write("data", 36);
  h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

function toWav(inline) {
  const buf = Buffer.from(inline.data, "base64");
  const mime = String(inline.mimeType || "").toLowerCase();
  if (mime.includes("wav") || buf.subarray(0, 4).toString() === "RIFF") return buf;
  const rate = Number(/rate=(\d+)/.exec(mime)?.[1]) || 24000;
  const channels = Number(/channels=(\d+)/.exec(mime)?.[1]) || 1;
  return pcmToWav(buf, rate, channels);
}

// How long Gemini says to wait after a 429. The per-day free limit says e.g.
// "retry in 12h47m20.9s" (RetryInfo "46040s"), so hours and minutes must count too.
function retryWaitSeconds(body) {
  try {
    for (const d of JSON.parse(body)?.error?.details || []) {
      const s = Number(/^([\d.]+)s$/.exec(d?.retryDelay || "")?.[1]);
      if (s > 0) return s;
    }
  } catch {}
  const m = /retry in ((?:\d+h)?(?:\d+m(?!s))?(?:[\d.]+s)?)/i.exec(body)?.[1] || "";
  const part = (re) => Number(re.exec(m)?.[1]) || 0;
  const total = part(/(\d+)h/) * 3600 + part(/(\d+)m(?!s)/) * 60 + part(/([\d.]+)s/);
  return total > 0 ? total : 60;
}

async function callModel(model, text) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${API_BASE}/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY.trim() },
      body: JSON.stringify({
        contents: [{ parts: [{ text }] }],
        generationConfig: {
          responseModalities: ["AUDIO"],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voiceName() } } },
        },
      }),
    });
    if (res.status === 429) {
      const body = await res.text();
      const wait = retryWaitSeconds(body);
      restUntil.set(model, Date.now() + wait * 1000);
      const err = new Error(`rate limited for ${Math.ceil(wait)}s`);
      err.rateLimited = true;
      err.wait = wait;
      throw err;
    }
    if (!res.ok) throw new Error(`Gemini TTS HTTP ${res.status}: ${(await res.text()).slice(0, 160)}`);
    const data = await res.json();
    const inline = data?.candidates?.[0]?.content?.parts?.find((p) => p.inlineData)?.inlineData;
    if (!inline?.data) throw new Error("Gemini TTS returned no audio");
    return toWav(inline);
  } finally {
    clearTimeout(timer);
  }
}

// One call at a time; tries each model that is not resting.
let chain = Promise.resolve();
function queued(fn) {
  const run = chain.then(fn, fn);
  chain = run.catch(() => {});
  return run;
}

async function generate(text, maxWaitMs) {
  const started = Date.now();
  let lastErr = new Error("No TTS model available");
  for (;;) {
    const now = Date.now();
    const ready = models().filter((m) => (restUntil.get(m) || 0) <= now);
    for (const m of ready) {
      try {
        return await callModel(m, text);
      } catch (e) {
        lastErr = e;
        if (!e.rateLimited && e.name !== "AbortError") break; // a real error: don't burn other models' quota
      }
    }
    // Every model is resting: wait for the first one, if the caller can wait that long.
    const soonest = Math.min(...models().map((m) => restUntil.get(m) || 0));
    const wait = soonest - Date.now();
    if (wait <= 0 && !lastErr.rateLimited) throw lastErr;
    if (Date.now() - started + Math.max(wait, 0) > maxWaitMs || wait > 10 * 60 * 1000) {
      const err = new Error(
        wait > 10 * 60 * 1000
          ? "Gemini's free daily voice limit is used up. Questions are shown on screen until it resets."
          : "Voice is busy (free Gemini limit). Try again in a minute."
      );
      err.busy = true;
      err.retryAfter = Math.ceil(Math.max(wait, 1000) / 1000);
      throw err;
    }
    await new Promise((r) => setTimeout(r, Math.max(wait, 250)));
  }
}

const inflight = new Map();

// Returns a WAV buffer. `fixed` texts (survey questions, prompts) are saved to disk.
async function speech(text, lang, { fixed = false, maxWaitMs = 20000 } = {}) {
  text = String(text || "").trim().slice(0, MAX_CHARS);
  if (!text) throw new Error("No text");
  const key = keyFor(text, lang);
  if (memory.has(key)) return memory.get(key);
  const file = path.join(cacheDir(), `${key}.wav`);
  if (fixed && fs.existsSync(file)) {
    const buf = fs.readFileSync(file);
    remember(key, buf);
    return buf;
  }
  if (inflight.has(key)) return inflight.get(key);
  const job = queued(() => generate(text, maxWaitMs))
    .then((buf) => {
      remember(key, buf);
      if (fixed) {
        fs.mkdirSync(cacheDir(), { recursive: true });
        fs.writeFileSync(file, buf);
      }
      return buf;
    })
    .finally(() => inflight.delete(key));
  inflight.set(key, job);
  return job;
}

// Is this text already ready (no Gemini call needed)?
function isCached(text, lang) {
  const key = keyFor(String(text || "").trim().slice(0, MAX_CHARS), lang);
  return memory.has(key) || fs.existsSync(path.join(cacheDir(), `${key}.wav`));
}

// Can a new sentence be spoken soon? False when every TTS model has hit its
// limit for more than a few minutes (e.g. the free tier's daily cap).
function available() {
  if (!ttsEnabled()) return false;
  const soon = Date.now() + 5 * 60 * 1000;
  return models().some((m) => (restUntil.get(m) || 0) <= soon);
}

module.exports = { speech, isCached, ttsEnabled, available, pcmToWav, voiceName };
