// The voice assistant's brain on the client: sends a spoken sentence to
// /api/command, then runs the returned actions one by one:
//   create_survey -> add_question... -> save_survey -> start_survey -> next_household
// A survey being built by voice is kept as a "draft" in this browser until saved.

import { LANGS, LANG_CODES, pick } from "./i18n";
import { apiFetch } from "./auth";

const DRAFT_KEY = "bolo-voice-draft";
const LAST_KEY = "bolo-last-survey";
const CMD_LANG_KEY = "bolo-cmd-lang";

const read = (k, fallback = null) => {
  try {
    const v = localStorage.getItem(k);
    return v ? JSON.parse(v) : fallback;
  } catch {
    return fallback;
  }
};
const write = (k, v) => {
  try {
    if (v === null) localStorage.removeItem(k);
    else localStorage.setItem(k, JSON.stringify(v));
  } catch {}
  if (typeof window !== "undefined") window.dispatchEvent(new Event("bolo-assistant-changed"));
};

export const loadDraft = () => read(DRAFT_KEY);
export const saveDraft = (d) => write(DRAFT_KEY, d);
export const clearDraft = () => write(DRAFT_KEY, null);
export const getCmdLang = () => read(CMD_LANG_KEY, "en");
export const setCmdLang = (l) => write(CMD_LANG_KEY, l);
export const lastSurvey = () => read(LAST_KEY);
export const rememberSurvey = (s) => write(LAST_KEY, s);

// Replies the assistant speaks back (the person giving commands: English or Hindi).
const R = {
  en: {
    created: "Created survey “{title}”. Now add questions.",
    added: "Added question {n}: {text} ({type}).",
    needDraft: "First create a survey. Say: create a new survey, then its name.",
    needQuestions: "Add at least one question before saving.",
    choiceFix: "A choice question needs at least two options, so I saved it as free text.",
    saved: "Saved survey “{title}” with {n} questions.",
    translated: "Translated into {n} languages.",
    starting: "Starting “{title}” in {lang}.",
    notFound: "I couldn't find a survey called “{name}”.",
    noSurvey: "There is no survey to start yet.",
    opening: "Opening {where}.",
    notUnderstood: "Sorry, I didn't understand. Say “help” to hear what you can say.",
    adminOnly: "Only the admin can create or change surveys.",
    error: "Something went wrong: {msg}",
    help: "You can say: create a new survey Water check. Add question, is water coming, yes or no. Add question, when did water last come, date type. Save. Take the survey in Hindi. Next home. Open reports.",
    nextHint: "Saved. Say “next home” to start the next household.",
  },
  hi: {
    created: "सर्वे “{title}” बन गया। अब सवाल जोड़िए।",
    added: "सवाल {n} जोड़ा: {text} ({type})।",
    needDraft: "पहले सर्वे बनाइए। बोलिए: नया सर्वे, और उसका नाम।",
    needQuestions: "सेव करने से पहले कम से कम एक सवाल जोड़िए।",
    choiceFix: "विकल्प वाले सवाल में कम से कम दो विकल्प चाहिए, इसलिए इसे सामान्य जवाब वाला सवाल बनाया।",
    saved: "सर्वे “{title}” {n} सवालों के साथ सेव हो गया।",
    translated: "{n} भाषाओं में अनुवाद हो गया।",
    starting: "“{title}” {lang} में शुरू कर रहे हैं।",
    notFound: "“{name}” नाम का सर्वे नहीं मिला।",
    noSurvey: "शुरू करने के लिए अभी कोई सर्वे नहीं है।",
    opening: "{where} खोल रहे हैं।",
    notUnderstood: "माफ़ कीजिए, समझ नहीं आया। क्या बोल सकते हैं, यह सुनने के लिए “help” बोलिए।",
    adminOnly: "सर्वे बनाना या बदलना सिर्फ़ एडमिन कर सकते हैं।",
    error: "कुछ गड़बड़ हुई: {msg}",
    help: "आप बोल सकते हैं: नया सर्वे पानी जांच। पहला सवाल जोड़ो, क्या पानी आता है, हाँ या नहीं। सेव करो। water survey शुरू करो। अगला घर। Open reports.",
    nextHint: "सेव हो गया। अगले घर के लिए “अगला घर” बोलिए।",
  },
};
const TYPE_NAMES = {
  en: { yesno: "yes or no", number: "number", number_list: "list of numbers", date: "date", choice: "choice", text: "free text" },
  hi: { yesno: "हाँ या नहीं", number: "संख्या", number_list: "संख्याओं की सूची", date: "तारीख", choice: "विकल्प", text: "सामान्य जवाब" },
};
const WHERE = { home: { en: "home", hi: "होम" }, builder: { en: "the survey builder", hi: "सर्वे बिल्डर" }, responses: { en: "verification", hi: "जाँच" }, reports: { en: "reports", hi: "रिपोर्ट" } };

export function reply(key, vars = {}, lang = getCmdLang()) {
  const s = (R[lang] || R.en)[key] || R.en[key] || key;
  return s.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "");
}

const newId = () => `q_${Math.random().toString(36).slice(2, 7)}`;
const words = (s) => String(s).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w && w !== "survey");
const overlaps = (a, b) => words(a).some((w) => words(b).includes(w));

let healthCache = null;
async function geminiOn() {
  if (!healthCache) healthCache = apiFetch("/api/health").then((r) => r.json()).catch(() => ({}));
  return (await healthCache).engine === "gemini";
}

async function api(path, method = "GET", body) {
  const res = await apiFetch(path, { method, body: body ? JSON.stringify(body) : undefined });
  const out = await res.json();
  if (!res.ok) throw new Error(out.error || res.statusText);
  return out;
}

// Saves the voice draft (create or update). With Gemini, first fills missing languages.
async function persistDraft(draft, say) {
  if (!draft.questions.length) throw new Error(reply("needQuestions"));
  if (await geminiOn()) {
    try {
      const texts = { title: draft.title[draft.lang] };
      draft.questions.forEach((q, i) => {
        texts[`${i}.text`] = q.text[draft.lang];
        texts[`${i}.label`] = q.label[draft.lang];
        q.options.forEach((o, k) => (texts[`${i}.opt.${k}`] = o.label[draft.lang]));
      });
      const out = await api("/api/translate", "POST", { texts, from: draft.lang, to: LANG_CODES.filter((l) => l !== draft.lang) });
      for (const [lang, map] of Object.entries(out)) {
        for (const [key, val] of Object.entries(map)) {
          if (key === "title") { draft.title[lang] ||= val; continue; }
          const [i, field, k] = key.split(".");
          const q = draft.questions[Number(i)];
          if (!q) continue;
          if (field === "text") q.text[lang] ||= val;
          if (field === "label") q.label[lang] ||= val;
          if (field === "opt" && q.options[Number(k)]) q.options[Number(k)].label[lang] ||= val;
        }
      }
      await say(reply("translated", { n: Object.keys(out).length }));
    } catch {
      // keep going with the languages we have
    }
  }
  const body = { title: draft.title, description: draft.description, questions: draft.questions };
  const saved = draft.id ? await api(`/api/surveys/${encodeURIComponent(draft.id)}`, "PUT", body) : await api("/api/surveys", "POST", body);
  const next = { ...draft, id: saved.id, questions: saved.questions, title: saved.title };
  saveDraft(next);
  return next;
}

// Runs one action list. `say` speaks + shows a reply; `router` navigates;
// `onNextHousehold` (survey page) restarts the interview in place.
export async function runActions(actions, { router, say, onNextHousehold }) {
  if (!actions.length) return say(reply("notUnderstood"));
  const cmdLang = getCmdLang();
  for (const a of actions) {
    try {
      if (a.action === "create_survey") {
        const lang = a.lang || "en";
        saveDraft({ id: null, lang, title: { [lang]: a.title }, description: "Created by voice", questions: [] });
        await say(reply("created", { title: a.title }));
      } else if (a.action === "add_question") {
        const draft = loadDraft();
        if (!draft) { await say(reply("needDraft")); continue; }
        const lang = draft.lang;
        let type = a.type;
        if (type === "choice" && (a.options || []).length < 2) {
          type = "text";
          await say(reply("choiceFix"));
        }
        // Short report label: "Is water coming in your tap?" -> "Water coming in your tap"
        const core = a.text.replace(/[?？।]$/, "").replace(/^(?:is|are|was|were|does|do|did|has|have|what(?:\s+(?:is|was|are))?(?:\s+the)?|how\s+(?:many|much)|when|where|which|kya|क्या)\s+/i, "");
        const short = core.split(/\s+/).slice(0, 5).join(" ");
        const label = short.charAt(0).toUpperCase() + short.slice(1);
        draft.questions.push({
          id: newId(),
          type,
          text: { [lang]: a.text },
          label: { [lang]: label },
          options: type === "choice" ? a.options.map((o) => ({ value: "", label: { [lang]: o } })) : [],
          ...(type === "date" ? { pastOnly: true } : {}),
        });
        saveDraft(draft);
        // Already saved once? Keep the saved survey in step with every new question.
        if (draft.id) await persistDraft(draft, say);
        await say(reply("added", { n: draft.questions.length, text: a.text, type: TYPE_NAMES[cmdLang]?.[type] || type }));
      } else if (a.action === "save_survey") {
        const draft = loadDraft();
        if (!draft) { await say(reply("needDraft")); continue; }
        const saved = await persistDraft(draft, say);
        await say(reply("saved", { title: pick(saved.title, saved.lang), n: saved.questions.length }));
      } else if (a.action === "start_survey") {
        let draft = loadDraft();
        let id = null;
        let lang = a.lang;
        const useDraft = draft && draft.questions.length && (!a.surveyName || overlaps(pick(draft.title, draft.lang), a.surveyName) || !a.surveyId);
        if (a.surveyName && !a.surveyId && !useDraft) { await say(reply("notFound", { name: a.surveyName })); continue; }
        if (useDraft) {
          if (!draft.id) draft = await persistDraft(draft, say);
          id = draft.id;
          lang ||= draft.lang;
        } else if (a.surveyId) {
          id = a.surveyId;
        } else {
          id = lastSurvey()?.id || (await api("/api/surveys"))[0]?.id;
        }
        if (!id) { await say(reply("noSurvey")); continue; }
        const survey = await api(`/api/surveys/${encodeURIComponent(id)}`);
        lang ||= lastSurvey()?.id === id ? lastSurvey().lang : survey.languages?.includes("hi") ? "hi" : survey.languages?.[0] || "en";
        const mode = a.mode || lastSurvey()?.mode || "interpret";
        rememberSurvey({ id, lang, mode });
        await say(reply("starting", { title: pick(survey.title, cmdLang), lang: LANGS[lang]?.native || lang }));
        router.push(`/survey?id=${encodeURIComponent(id)}&lang=${lang}&mode=${mode}&auto=1`);
        return; // the interview takes over from here
      } else if (a.action === "next_household") {
        if (onNextHousehold) return onNextHousehold();
        const last = lastSurvey();
        if (!last) { await say(reply("noSurvey")); continue; }
        router.push(`/survey?id=${encodeURIComponent(last.id)}&lang=${last.lang}&mode=${last.mode}&auto=1`);
        return;
      } else if (a.action === "navigate") {
        const paths = { home: "/", builder: "/builder", responses: "/responses", reports: a.surveyId ? `/reports?id=${encodeURIComponent(a.surveyId)}` : "/reports" };
        await say(reply("opening", { where: WHERE[a.to]?.[cmdLang] || a.to }));
        router.push(paths[a.to] || "/");
        return;
      } else if (a.action === "help") {
        await say(reply("help"));
      } else if (a.action === "stop") {
        window.dispatchEvent(new Event("bolo-stop"));
      } else if (a.action === "error") {
        await say(reply(a.message === "create_needs_title" ? "needDraft" : "notUnderstood"));
      }
    } catch (e) {
      await say(reply("error", { msg: e.message }));
    }
  }
}

export async function runCommand(text, ctx) {
  const out = await api("/api/command", "POST", { text });
  if (out.notAllowed) await ctx.say(reply("adminOnly"));
  if (out.notAllowed && !(out.actions || []).length) return [];
  await runActions(out.actions || [], ctx);
  return out.actions || [];
}
