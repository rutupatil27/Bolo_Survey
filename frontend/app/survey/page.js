"use client";

// The interview. For each (visible) question:
//   speak question in the resident's language -> listen -> interpret (Gemini or offline rules)
//   -> consistency checks against earlier answers
//   -> if unclear: speak ONE follow-up and listen again (max 2)
//   -> self mode: record and move on
//      surveyor mode: surveyor checks the recorded value, then accepts or re-records
// At the end every answer is read back; the resident confirms or changes any of them.

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { DETAILS, FULL_NAME, LANGS, fill, pick, pickLang, ui } from "../../lib/i18n";
import { confirmIntent, listen, prefetchSpeech, speak, speechSupported, stopSpeaking, voiceSource } from "../../lib/voice";
import { getCmdLang, rememberSurvey, reply, runActions } from "../../lib/assistant";
import { apiFetch } from "../../lib/auth";
import { getWithCache, isNetworkError, newClientId, outboxAdd, sendInterview } from "../../lib/offline";
import { compressImage, getLocation } from "../../lib/media";
import SignaturePad from "../../components/SignaturePad";

// Offline fallback when the server can't be reached: exact for taps and plain
// numbers; anything else is kept as said and marked for the office to check.
function localInterpret(question, text) {
  const t = String(text).trim();
  const done = (value, display) => ({ status: "clear", value, display: { en: display }, engine: "offline" });
  if (question.type === "yesno" && /^(yes|no)$/i.test(t)) return done(/^yes$/i.test(t), /^yes$/i.test(t) ? "Yes" : "No");
  if (question.type === "choice") {
    const o = (question.options || []).find((x) => x.value === t);
    if (o) return { status: "clear", value: o.value, display: o.label, engine: "offline" };
  }
  if (question.type === "number" && /^\d+$/.test(t)) return done(Number(t), t);
  return { status: "unclear", value: null, display: null, engine: "offline" };
}

const MAX_FOLLOW_UPS = 2;

// ---- per-member ("roster") questions: asked once per household member ----
// e.g. names: "Person 1 of 4: full name?"   ages: "How old is Parag?"
const fillVars = (s, vars) => String(s).replace(/\{(\w+)\}/g, (m, k) => (vars[k] ?? m));
const firstWord = (s) => String(s || "").trim().split(/\s+/)[0] || "";
const NAME_FILLERS = new Set(["my", "his", "her", "their", "name", "is", "full", "मेरा", "मेरी", "उनका", "उसका", "नाम", "है", "पूरा", "माझं", "माझे", "त्यांचं", "नाव", "आहे", "पूर्ण", "naam", "hai", "mera", "unka"]);
function cleanName(text) {
  const w = String(text || "").replace(/[.,!?।॥:;"“”'’()]/g, " ").split(/\s+/).filter(Boolean);
  while (w.length && NAME_FILLERS.has(w[0].toLowerCase())) w.shift();
  while (w.length && NAME_FILLERS.has(w[w.length - 1].toLowerCase())) w.pop();
  return w.join(" ");
}
const isFullName = (s) => String(s || "").split(/\s+/).filter((w) => /\p{L}/u.test(w)).length >= 2;
// How many people to ask about (0 = ask as one normal question).
function rosterTotal(q, ctx) {
  if (!q?.itemText || !q.countOf) return 0;
  const n = ctx[q.countOf];
  return Number.isInteger(n) && n > 0 ? Math.min(n, 20) : 0;
}
function itemPromptObj(q, k, ctx) {
  const total = rosterTotal(q, ctx);
  const names = q.namesFrom && Array.isArray(ctx[q.namesFrom]) ? ctx[q.namesFrom] : null;
  const name = names?.[k] ? firstWord(names[k]) : "";
  const src = name || !q.namesFrom ? q.itemText : q.itemTextNoName || q.itemText;
  return Object.fromEntries(Object.entries(src).map(([l, s]) => [l, fillVars(s, { n: k + 1, total, name })]));
}
// How long a pause ends the answer: longer for names and addresses.
const pauseFor = (type) => (["text", "text_list"].includes(type) ? 4000 : type === "yesno" ? 2000 : 2500);

// Should this question be asked, given the answers so far? (mirror of backend skip logic)
function isVisible(q, ctx) {
  if (!q.showIf?.question) return true;
  return ctx[q.showIf.question] === q.showIf.equals;
}

function Interview() {
  const params = useSearchParams();
  const surveyId = params.get("id") || "";
  const lang = LANGS[params.get("lang")] ? params.get("lang") : "hi";
  // Scenarios:
  //   assist    — the surveyor speaks the resident's language and asks each question;
  //               the app stays silent, listens to the answer and fills it in.
  //   interpret — the surveyor doesn't speak the resident's language: the app asks in
  //               the resident's language and fills the answers in; the surveyor
  //               follows everything in their own language (slang).
  //   self      — resident alone.  ("surveyor" in old links = interpret.)
  const rawMode = params.get("mode");
  const mode = ["assist", "interpret", "self"].includes(rawMode) ? rawMode : rawMode === "surveyor" ? "interpret" : "self";
  const slang = LANGS[params.get("slang")] ? params.get("slang") : "en";
  const withSurveyor = mode !== "self";
  const surveyorAsks = mode === "assist";
  const showMine = withSurveyor && slang !== lang; // show the surveyor's own language too
  const mine = ui(slang);
  const auto = params.get("auto") === "1"; // opened by a voice command: start without a tap
  const router = useRouter();
  const t = ui(lang);

  const [survey, setSurvey] = useState(null);
  const [idx, setIdx] = useState(0);
  const [phase, setPhase] = useState("start"); // start | speaking | listening | thinking | idle | check | review | review-listening | saving | done
  const [followUp, setFollowUp] = useState(null);
  const [heard, setHeard] = useState("");
  const [answers, setAnswers] = useState([]);
  const [error, setError] = useState("");
  const [typed, setTyped] = useState("");
  const [voiceOk, setVoiceOk] = useState(true);
  const [ttsOk, setTtsOk] = useState(true);
  const [voiceFrom, setVoiceFrom] = useState(null); // "device" | "gemini" | "none"
  const [savedId, setSavedId] = useState(null);
  const [choices, setChoices] = useState(null); // surveys to pick from when the link has no valid id
  const [detailStep, setDetailStep] = useState(0); // 0 = household head's name, 1 = address
  const [details, setDetails] = useState({ name: "", address: "" });
  const [doneMsg, setDoneMsg] = useState("");
  const detailsRef = useRef({ name: "", address: "" });
  const detailStepRef = useRef(0);
  const autoStarted = useRef(false);
  // Field evidence for this household.
  const [gps, setGps] = useState(null); // null = locating, { ok, lat, lng, accuracy } or { ok: false }
  const [photo, setPhoto] = useState(null);
  const [showSig, setShowSig] = useState(false);
  const [savedOffline, setSavedOffline] = useState(false);
  const [lastFilled, setLastFilled] = useState(null); // { label, value } of the answer just filled in
  const [item, setItem] = useState(null); // per-member question: { index, total, prompt }
  const itemRef = useRef(null);
  const [detailHint, setDetailHint] = useState(null); // "please tell the full name"
  const [notSpoken, setNotSpoken] = useState(false); // a follow-up could not be read aloud
  const detailTries = useRef(0);
  const [fromCache, setFromCache] = useState(false);
  const gpsRef = useRef(null);
  const photoRef = useRef(null);
  const consentRef = useRef(null);
  const clientIdRef = useRef(null);

  const surveyRef = useRef(null);
  const idxRef = useRef(0);
  const attempt = useRef({ said: [], followUps: [] });
  const answersRef = useRef([]);
  const redoRef = useRef(null);
  const reviewedRef = useRef(false); // true once the read-back has been reached
  const listenRef = useRef(null);
  const alive = useRef(true);
  // Every voice step remembers the flow number it started in. Typing, tapping or
  // skipping bumps the number, so a stale "speak then listen" step stops itself.
  const flowRef = useRef(0);
  const isStale = (run) => !alive.current || run !== flowRef.current;

  function cancelFlow() {
    flowRef.current++;
    listenRef.current?.abort();
    stopSpeaking();
  }

  useEffect(() => {
    alive.current = true;
    setVoiceOk(speechSupported());
    voiceSource(lang).then((src) => {
      setVoiceFrom(src);
      setTtsOk(src !== "none");
    });
    // An old or hand-typed link may have no survey id (or a deleted one): let the user pick a survey.
    // Surveys come from the network, or from this phone's cache when offline.
    const showChoices = () =>
      getWithCache("/api/surveys", "surveys")
        .then(({ data }) => setChoices(Array.isArray(data) ? data : []))
        .catch(() => setError(ui(lang).serverError));
    if (!surveyId) {
      showChoices();
    } else {
      getWithCache(`/api/surveys/${encodeURIComponent(surveyId)}`, `survey:${surveyId}`)
        .then(({ data: s, fromCache: cached }) => {
          if (!s || s.error || !Array.isArray(s.questions) || s.questions.length === 0) return showChoices();
          surveyRef.current = s;
          setSurvey(s);
          setFromCache(cached);
        })
        .catch(() => showChoices());
    }
    return () => {
      alive.current = false;
      listenRef.current?.abort();
      stopSpeaking();
    };
  }, [lang, surveyId]);

  // No phone voice for this language: get Gemini's voice for the fixed texts ready
  // in the background (in the order they are needed), so questions play without waiting.
  useEffect(() => {
    if (!survey || voiceFrom !== "gemini" || surveyorAsks) return;
    const texts = [`${t.consent} ${t.consentAsk}`];
    if (withSurveyor) texts.push(pick(DETAILS.name, lang), pick(DETAILS.address, lang));
    for (const x of survey.questions) texts.push(pick(x.text, lang));
    texts.push(t.thanks);
    prefetchSpeech(texts, lang);
  }, [survey, voiceFrom]); // eslint-disable-line react-hooks/exhaustive-deps

  const questions = survey?.questions || [];
  const q = questions[idx];
  const qText = item?.prompt || q?.text; // per-member prompt ("How old is Parag?") or the question

  const context = () => Object.fromEntries(answersRef.current.filter((a) => a.status === "clear").map((a) => [a.questionId, a.value]));
  const visibleQuestions = () => surveyRef.current.questions.filter((x) => isVisible(x, context()));

  function setAllAnswers(list) {
    answersRef.current = list;
    setAnswers(list);
  }

  // Speak text in the resident's language (or whichever language the text exists in).
  const say = (obj, fixed = true) => speak(pick(obj, lang), pickLang(obj, lang), { fixed });

  async function listenOnce(listenLang = lang, silenceMs = 2500) {
    if (!speechSupported()) return null;
    stopSpeaking();
    setHeard("");
    setError("");
    try {
      const handle = listen({ lang: listenLang, onInterim: setHeard, silenceMs });
      listenRef.current = handle;
      const text = await handle.promise;
      listenRef.current = null;
      if (!alive.current) return null;
      if (!text) { setError(t.noSpeech); return null; }
      return text;
    } catch (e) {
      listenRef.current = null;
      setError(e.message === "mic-blocked" ? t.micBlocked : e.message === "network" ? t.offlineVoice : t.micError);
      return null;
    }
  }

  // ---- start of an interview: household details first (surveyor mode) ----

  function begin() {
    rememberSurvey({ id: surveyId, lang, mode });
    clientIdRef.current = newClientId(); // one id per household: offline re-sends never duplicate
    consentRef.current = null;
    // Locate the house in the background while the interview starts.
    gpsRef.current = null;
    setGps(null);
    getLocation().then((g) => {
      gpsRef.current = g.ok ? g : null;
      setGps(g);
    });
    askConsent();
  }

  // Consent comes first: nothing is recorded unless the resident agrees.
  function afterConsent() {
    if (withSurveyor) askDetail(0);
    else askQuestion(0);
  }

  async function askConsent() {
    const run = ++flowRef.current;
    setShowSig(false);
    setHeard("");
    setError("");
    setTyped("");
    setPhase("consent");
    if (surveyorAsks) return; // scenario 1: the surveyor reads it out, then taps the mic
    await speak(`${t.consent} ${t.consentAsk}`, lang, { fixed: true });
    if (isStale(run)) return;
    await listenForConsent(run);
  }

  async function listenForConsent(run = flowRef.current) {
    setPhase("consent-listening");
    const text = await listenOnce();
    if (isStale(run)) return;
    setPhase("consent");
    if (text) handleConsentAnswer(text);
  }

  function handleConsentAnswer(text) {
    const intent = confirmIntent(text);
    if (intent === "yes") giveConsent("voice", { said: text });
    else if (intent === "no") declineConsent();
  }

  function giveConsent(method, extra = {}) {
    cancelFlow();
    consentRef.current = { agreed: true, method, at: new Date().toISOString(), ...extra };
    setShowSig(false);
    afterConsent();
  }

  function declineConsent() {
    cancelFlow();
    consentRef.current = null;
    setPhase("declined");
    speak(t.consentDeclined, lang);
  }

  // Opened by a voice command ("take the water survey"): start right away.
  useEffect(() => {
    if (survey && auto && !autoStarted.current) {
      autoStarted.current = true;
      begin();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [survey]);

  async function askDetail(step, hint = null) {
    const run = ++flowRef.current;
    if (!hint) detailTries.current = 0;
    setDetailHint(hint);
    detailStepRef.current = step;
    setDetailStep(step);
    setHeard("");
    setError("");
    setTyped("");
    setPhase("details");
    // Scenario 1: the surveyor asks, then taps the mic. The app's own cross-question
    // ("please tell the full name") is always read aloud, in every mode.
    if (surveyorAsks && !hint) return;
    const prompt = hint || (step === 0 ? DETAILS.name : DETAILS.address);
    const spoken = await speak(pick(prompt, lang), pickLang(prompt, lang), { fixed: true });
    setNotSpoken(!!hint && !spoken);
    if (isStale(run)) return;
    await listenForDetail(run);
  }

  async function listenForDetail(run = flowRef.current) {
    setPhase("details-listening");
    const text = await listenOnce(lang, 4000); // names and addresses have pauses
    if (isStale(run)) return;
    if (text) handleDetail(text);
    else setPhase("details");
  }

  function handleDetail(text) {
    cancelFlow();
    const key = detailStepRef.current === 0 ? "name" : "address";
    const value = key === "name" ? cleanName(text) : String(text || "").trim();
    // "Parag" alone: ask for the full name (accepted as said after two tries).
    if (key === "name" && !isFullName(value) && detailTries.current < 2) {
      detailTries.current += 1;
      return askDetail(0, FULL_NAME);
    }
    detailsRef.current = { ...detailsRef.current, [key]: value };
    setDetails(detailsRef.current);
    if (detailStepRef.current === 0) askDetail(1);
    else askQuestion(0);
  }

  // ---- after saving: wait for "next home" (or any other voice command) ----

  async function sayCmd(text) {
    setDoneMsg(text);
    await speak(text, getCmdLang());
  }

  async function listenForCommand() {
    const run = ++flowRef.current;
    setPhase("done-listening");
    const text = await listenOnce(getCmdLang());
    if (isStale(run)) return;
    setPhase("done");
    if (!text) return;
    setDoneMsg(`“${text}”`);
    // Quick path for the most common command.
    if (/\b(?:next|agla|agle)\b|अगला|अगले/i.test(text)) return startNext();
    try {
      const out = await apiFetch("/api/command", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) }).then((r) => r.json());
      await runActions(out.actions || [], { router, say: sayCmd, onNextHousehold: startNext });
    } catch {
      setError(t.serverError);
    }
  }

  function startNext() {
    cancelFlow();
    setAllAnswers([]);
    reviewedRef.current = false;
    redoRef.current = null;
    detailsRef.current = { name: "", address: "" };
    setDetails(detailsRef.current);
    setSavedId(null);
    setSavedOffline(false);
    setFollowUp(null);
    setError("");
    setDoneMsg("");
    removePhoto();
    begin();
  }

  // nextItem = stay on the same per-member question (next person, or repeat).
  async function askQuestion(i, followUpObj = null, nextItem = false) {
    const run = ++flowRef.current;
    idxRef.current = i;
    setIdx(i);
    setFollowUp(followUpObj);
    setHeard("");
    setError("");
    setTyped("");
    if (!followUpObj) attempt.current = { said: [], followUps: [] };
    const question = surveyRef.current.questions[i];
    const total = rosterTotal(question, context());
    if (!total) itemRef.current = null;
    else if (!followUpObj && !nextItem) itemRef.current = { qid: question.id, total, index: 0, values: [], saids: [], followUps: [], review: false };
    const promptObj = itemRef.current ? itemPromptObj(question, itemRef.current.index, context()) : null;
    setItem(itemRef.current ? { index: itemRef.current.index, total, prompt: promptObj } : null);
    setNotSpoken(false);
    if (surveyorAsks && !followUpObj) {
      // Scenario 1: the surveyor reads the question aloud, then taps the mic for
      // the answer (so the surveyor's own voice is never taken as the answer).
      // Cross-questions come from the app, so the app reads those itself (below).
      setPhase("idle");
      return;
    }
    setPhase("speaking");
    // Questions are fixed text (their voice can be saved); follow-ups may repeat an answer.
    // A prompt with a member's name in it is personal: its voice is never saved.
    // Cross-questions are short standard sentences ("Please say a number"), never
    // personal, so their voice is kept and replays instantly next time.
    const spoken = await (followUpObj ? say(followUpObj) : promptObj ? say(promptObj, !question.namesFrom) : say(question.text));
    if (followUpObj && !spoken && !isStale(run)) setNotSpoken(true);
    if (isStale(run)) return;
    await listenForAnswer(run);
  }

  async function listenForAnswer(run = flowRef.current) {
    setPhase("listening");
    const asked = surveyRef.current.questions[idxRef.current];
    const type = itemRef.current ? asked.itemType || (asked.type === "number_list" ? "number" : "text") : asked.type;
    const text = await listenOnce(lang, pauseFor(type));
    if (isStale(run)) return;
    if (text) await handleAnswer(text);
    else setPhase("idle");
  }

  async function handleAnswer(text) {
    const run = ++flowRef.current;
    const question = surveyRef.current.questions[idxRef.current];
    attempt.current.said.push(text);
    setHeard(text);
    setPhase("thinking");
    let out;
    try {
      if (navigator.onLine === false) throw new TypeError("offline");
      const res = await apiFetch("/api/interpret", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ surveyId, questionId: question.id, transcript: attempt.current.said.join(" | "), lang, context: context(), item: itemRef.current?.index }),
      });
      out = await res.json();
      if (!res.ok) throw new Error(out.error);
    } catch (e) {
      if (!isNetworkError(e)) {
        attempt.current.said.pop();
        setError(t.serverError);
        setPhase("idle");
        return;
      }
      // No network: keep going. Taps and plain numbers are exact; anything else
      // is saved as said and flagged for the office to check.
      out = localInterpret(itemRef.current ? { ...question, type: question.itemType || (question.type === "number_list" ? "number" : "text") } : question, text);
    }
    if (isStale(run)) return;
    // Follow-ups need the server; offline answers go straight to the office check.
    if (out.status === "unclear" && out.engine !== "offline" && attempt.current.followUps.length < MAX_FOLLOW_UPS) {
      attempt.current.followUps.push(pick(out.followUp, lang));
      return askQuestion(idxRef.current, out.followUp, true);
    }
    if (itemRef.current) return recordItem(question, out);
    // The answer fills in by itself and the interview moves on; everything is
    // checked once, together, on the summary at the end.
    commit(buildAnswer(question, out));
  }

  // One member's answer is in: next member, or put all of them together.
  function personName(question, k) {
    const names = context()[question.namesFrom];
    return Array.isArray(names) && names[k] ? firstWord(names[k]) : `#${k + 1}`;
  }
  function recordItem(question, out) {
    const r = itemRef.current;
    const said = attempt.current.said.join(" | ");
    r.saids.push(said);
    r.followUps.push(...attempt.current.followUps);
    if (out.status === "clear") r.values.push(out.value);
    else {
      r.values.push(null);
      if (out.status !== "skipped") r.review = true;
    }
    const who = question.namesFrom ? ` · ${personName(question, r.index)}` : "";
    const shown = out.status === "clear" ? pick(out.display, lang) ?? String(out.value) : out.status === "skipped" ? "—" : said;
    setLastFilled({ label: `${pick(question.label, withSurveyor ? slang : lang)} ${r.index + 1}/${r.total}${who}`, value: shown });
    if (r.index + 1 < r.total) {
      r.index += 1;
      return askQuestion(idxRef.current, null, true);
    }
    itemRef.current = null;
    setItem(null);
    commit(rosterAnswer(question, r));
  }
  function rosterAnswer(question, r) {
    const allSkipped = r.values.every((x) => x === null) && !r.review;
    const status = allSkipped ? "skipped" : r.review || r.values.some((x) => x === null) ? "needs_review" : "clear";
    const text = question.namesFrom
      ? r.values.map((x, k) => `${personName(question, k)} ${x ?? "—"}`).join(", ")
      : r.values.map((x) => x ?? "—").join(", ");
    const display = status === "skipped" ? { en: "Not answered" } : Object.fromEntries([...new Set(["en", lang, slang])].map((l) => [l, text]));
    return {
      questionId: question.id,
      said: r.saids.join(" | "),
      followUps: r.followUps,
      status,
      value: status === "clear" ? r.values : null,
      display,
      engine: "roster",
      corrected: redoRef.current !== null,
      surveyorChecked: withSurveyor,
      offline: false,
    };
  }

  function buildAnswer(question, out) {
    const said = attempt.current.said.join(" | ");
    const unresolved = out.status === "unclear";
    return {
      questionId: question.id,
      said,
      followUps: [...attempt.current.followUps],
      status: unresolved ? "needs_review" : out.status,
      value: unresolved ? null : out.value,
      display: unresolved ? { en: said, [lang]: said } : out.display,
      engine: out.engine,
      corrected: redoRef.current !== null,
      surveyorChecked: withSurveyor, // a surveyor was present and confirmed on the summary
      offline: out.engine === "offline",
    };
  }

  function commit(answer) {
    const prev = answersRef.current.find((a) => a.questionId === answer.questionId);
    let list = answersRef.current.filter((a) => a.questionId !== answer.questionId);
    // Members changed from 4 to 3 (or names changed): ask names / ages again.
    if (prev && JSON.stringify(prev.value) !== JSON.stringify(answer.value)) {
      const deps = surveyRef.current.questions.filter((x) => x.countOf === answer.questionId || x.namesFrom === answer.questionId).map((x) => x.id);
      list = list.filter((a) => !deps.includes(a.questionId));
    }
    list.push(answer);
    setAllAnswers(list);
    // Brief "✓ filled" note on the next screen, in the surveyor's language.
    const question = surveyRef.current.questions.find((x) => x.id === answer.questionId);
    setLastFilled({ label: pick(question.label, withSurveyor ? slang : lang), value: pick(answer.display, withSurveyor ? slang : lang) });
    goNext();
  }


  function goNext() {
    const visible = visibleQuestions();
    // Drop answers to questions that are no longer asked (skip logic changed).
    const keep = answersRef.current.filter((a) => visible.some((v) => v.id === a.questionId));
    if (keep.length !== answersRef.current.length) setAllAnswers(keep);
    const all = surveyRef.current.questions;
    redoRef.current = null;
    if (reviewedRef.current) {
      // Changing an answer at read-back can make a new question appear:
      // ask only what is still unanswered, then go back to the read-back.
      const missing = visible.find((v) => !answersRef.current.some((a) => a.questionId === v.id));
      if (missing) return askQuestion(all.indexOf(missing));
      return startReview();
    }
    const next = all.findIndex((x, i) => i > idxRef.current && isVisible(x, context()));
    if (next >= 0) askQuestion(next);
    else startReview();
  }

  // A tapped option goes through the same path as speech, so the consistency checks still apply.
  function tapOption(value, label) {
    cancelFlow();
    handleAnswer(value === true ? "yes" : value === false ? "no" : value);
  }

  function skip() {
    cancelFlow();
    itemRef.current = null;
    setItem(null);
    const question = surveyRef.current.questions[idxRef.current];
    const s = { status: "skipped", value: null, display: { en: "Not answered" }, engine: "manual" };
    commit(buildAnswer(question, s));
  }

  async function startReview() {
    const run = ++flowRef.current;
    reviewedRef.current = true;
    setPhase("review");
    setFollowUp(null);
    setHeard("");
    const order = surveyRef.current.questions.map((x) => x.id);
    const sorted = [...answersRef.current].sort((a, b) => order.indexOf(a.questionId) - order.indexOf(b.questionId));
    setAllAnswers(sorted);
    setLastFilled(null);
    // Scenario 1: the surveyor reads the summary to the resident (or taps "Read aloud").
    if (surveyorAsks) return;
    await readBack(run);
  }

  // Reads every question and answer aloud in the resident's language, then listens for "yes".
  async function readBack(run = ++flowRef.current) {
    setPhase("review");
    const byId = Object.fromEntries(surveyRef.current.questions.map((x) => [x.id, x]));
    const summary = answersRef.current.map((a) => `${pick(byId[a.questionId].label, lang)}: ${pick(a.display, lang)}`).join(". ");
    await speak(`${t.reviewIntro} ${summary}. ${t.reviewAsk}`, lang);
    if (isStale(run) || !speechSupported()) return;
    await listenForConfirm(run);
  }

  async function listenForConfirm(run = flowRef.current) {
    setPhase("review-listening");
    const text = await listenOnce();
    if (isStale(run)) return;
    setPhase("review");
    handleConfirm(text);
  }

  function handleConfirm(text) {
    const intent = confirmIntent(text);
    if (intent === "yes") return save();
    if (intent === "no") speak(t.whichToChange, lang, { fixed: true });
  }

  function redo(questionId) {
    cancelFlow();
    redoRef.current = questionId;
    askQuestion(surveyRef.current.questions.findIndex((x) => x.id === questionId));
  }

  async function save() {
    cancelFlow();
    setPhase("saving");
    let block = "";
    try {
      block = sessionStorage.getItem("bolo-block") || "";
    } catch {}
    const body = {
      surveyId,
      mode,
      lang,
      block,
      location: detailsRef.current.address,
      respondentName: detailsRef.current.name,
      answers: answersRef.current,
      gps: gpsRef.current,
      photo: photoRef.current,
      consent: consentRef.current,
      clientId: clientIdRef.current,
      collectedAt: new Date().toISOString(),
    };
    let offline = false;
    try {
      if (navigator.onLine === false) throw new TypeError("offline");
      const data = await sendInterview(body);
      setSavedId(data.id);
    } catch (e) {
      if (!isNetworkError(e) && !(e.status >= 500)) {
        // The server refused it (e.g. block not assigned): show why, stay on the read-back.
        setError(e.message || t.serverError);
        setPhase("review");
        return;
      }
      // No network (or server down): keep it on this phone; it uploads later.
      await outboxAdd({ clientId: body.clientId, body, savedAt: body.collectedAt, title: pick(surveyRef.current.title, "en") });
      offline = true;
    }
    setSavedOffline(offline);
    setPhase("done");
    const run = flowRef.current;
    await speak(offline ? t.savedOffline : t.thanks, lang, { fixed: true });
    if (isStale(run)) return;
    await sayCmd(reply("nextHint"));
    if (isStale(run) || !speechSupported() || offline) return;
    await listenForCommand();
  }

  async function onPhoto(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const data = await compressImage(file);
      photoRef.current = data;
      setPhoto(data);
    } catch (err) {
      setError(err.message);
    }
  }

  function removePhoto() {
    photoRef.current = null;
    setPhoto(null);
  }

  function onMic() {
    if (["listening", "review-listening", "details-listening", "done-listening", "consent-listening"].includes(phase)) return listenRef.current?.stop();
    cancelFlow();
    if (phase === "consent") return listenForConsent();
    if (phase === "details") return listenForDetail();
    if (phase === "done") return listenForCommand();
    if (phase === "review") return listenForConfirm();
    listenForAnswer();
  }

  function onTypedSubmit(e) {
    e.preventDefault();
    const text = typed.trim();
    if (!text) return;
    setTyped("");
    cancelFlow();
    if (phase === "consent" || phase === "consent-listening") {
      setPhase("consent");
      return handleConsentAnswer(text);
    }
    if (phase === "details" || phase === "details-listening") return handleDetail(text);
    if (phase === "review" || phase === "review-listening") {
      setPhase("review");
      return handleConfirm(text);
    }
    handleAnswer(text);
  }

  const busy = phase === "thinking" || phase === "saving";
  const live = ["listening", "review-listening", "details-listening", "done-listening", "consent-listening"].includes(phase);
  const statusText = { speaking: t.speaking, listening: t.listening, thinking: t.thinking, idle: t.idle, saving: t.saving, "review-listening": t.listening, details: t.idle, "details-listening": t.listening, consent: t.idle, "consent-listening": t.listening }[phase];
  const rtl = LANGS[lang]?.dir === "rtl";
  const gpsChip =
    gps === null ? <span className="gps-chip off">📍 locating…</span>
    : gps.ok ? <a className="gps-chip" href={`https://www.openstreetmap.org/?mlat=${gps.lat}&mlon=${gps.lng}#map=18/${gps.lat}/${gps.lng}`} target="_blank" rel="noreferrer">📍 ±{gps.accuracy} m</a>
    : <span className="gps-chip off" title={gps.reason}>📍 no location ({gps.reason})</span>;
  const visibleCount = survey ? questions.filter((x) => isVisible(x, Object.fromEntries(answers.filter((a) => a.status === "clear").map((a) => [a.questionId, a.value])))).length : 0;
  const position = survey && q ? questions.slice(0, idx + 1).filter((x) => isVisible(x, Object.fromEntries(answers.filter((a) => a.status === "clear").map((a) => [a.questionId, a.value])))).length : 0;

  const typeBox = (
    <form className="typebox" onSubmit={onTypedSubmit}>
      <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={t.typeHere} disabled={busy} lang={lang} />
      <button className="btn" type="submit" disabled={busy || !typed.trim()}>{t.send}</button>
    </form>
  );

  const inQuestion = survey && q && ["speaking", "listening", "thinking", "idle"].includes(phase);

  return (
    <>
      <div className="topbar">
        <Link href="/" className="logo">Bolo<span>Survey</span></Link>
        <span className="pill">{LANGS[lang].native} · {mode === "assist" ? "🗣️ You ask" : mode === "interpret" ? "🌐 App asks" : "🙋 Self"}{inQuestion ? ` · ${position}/${visibleCount}` : ""}</span>
      </div>

      {error && <div className="error">{error}</div>}
      {!ttsOk && phase !== "done" && <div className="note">🔇 {fill(t.noVoice, { lang: LANGS[lang].native })}</div>}
      {voiceFrom === "gemini" && phase === "start" && <div className="note">🔊 This phone has no {LANGS[lang].name} voice, so the app uses Gemini’s {LANGS[lang].native} voice (needs internet).</div>}
      {fromCache && <div className="note">📴 Using the copy of this survey saved on this phone.</div>}
      {survey && !["start", "done", "done-listening", "declined"].includes(phase) && <div style={{ margin: "0 0 10px" }}>{gpsChip}</div>}

      {survey && phase.startsWith("consent") && (
        <div className="card" dir={rtl ? "rtl" : undefined}>
          <div className="details-step">🔒 Consent</div>
          <p className="question" lang={lang} style={{ fontSize: 20 }}>{t.consent}</p>
          <p lang={lang}><b>{t.consentAsk}</b></p>
          {showMine && (
            <div className="translation" dir={LANGS[slang]?.dir}>
              <small>{LANGS[slang].native}</small>
              {mine.consent} {mine.consentAsk}
            </div>
          )}
          {surveyorAsks && <div className="ask-hint">🗣️ Read this to the resident, then tap 🎤 while they answer.</div>}
          {showSig ? (
            <SignaturePad labels={t} onSave={(png) => giveConsent("signature", { signature: png })} onCancel={() => setShowSig(false)} />
          ) : (
            <>
              <div className="mic-wrap" style={{ margin: "10px 0" }}>
                <button className={`mic small-mic ${live ? "live" : ""}`} onClick={onMic} disabled={!voiceOk} aria-label="Microphone">{live ? "⏹" : "🎤"}</button>
                <div className="status">{statusText}</div>
              </div>
              {heard && <div className="heard">“{heard}”</div>}
              <div className="row" style={{ marginTop: 10 }}>
                <button className="btn" onClick={() => giveConsent("tap")}>{t.agree}</button>
                <button className="btn secondary" onClick={declineConsent}>{t.disagree}</button>
              </div>
              <button className="btn ghost" onClick={() => { cancelFlow(); setShowSig(true); }}>{t.signInstead}</button>
            </>
          )}
        </div>
      )}

      {phase === "declined" && (
        <div className="card center">
          <div className="big-emoji">🙏</div>
          <p lang={lang}>{t.consentDeclined}</p>
          <div className="row">
            <button className="btn" onClick={startNext}>➡️ Next home</button>
            <Link className="btn secondary" href="/">🏠</Link>
          </div>
        </div>
      )}
      {!survey && !error && !choices && <div className="card muted">…</div>}

      {!survey && choices && (
        <div className="card">
          <h2>Choose a survey</h2>
          {choices.length === 0 && <p className="muted">No surveys yet. <Link href="/builder">Create one in the builder →</Link></p>}
          {choices.map((s) => (
            <a key={s.id} className="btn secondary" style={{ marginBottom: 8 }} href={`/survey?id=${encodeURIComponent(s.id)}&lang=${lang}&mode=${mode}&slang=${slang}`}>
              {pick(s.title, lang)} ({s.questions.length})
            </a>
          ))}
        </div>
      )}

      {survey && phase === "start" && (
        <div className="card">
          <h2>{pick(survey.title, lang)}</h2>
          <p>{fill(t.ready, { n: questions.length })}</p>
          <p className="muted small">🔒 {t.consent}</p>
          <button className="btn" onClick={begin}>▶️ {t.start}</button>
        </div>
      )}

      {inQuestion && (
        <div className="card">
          <div className="progress"><div style={{ width: `${((position - 1) / Math.max(1, visibleCount)) * 100}%` }} /></div>
          {lastFilled && <div className="filled-flash">✓ {lastFilled.label}: {lastFilled.value}</div>}
          {item && <div className="member-chip">👤 {item.index + 1} / {item.total}</div>}
          <div className="question" lang={pickLang(qText, lang)} dir={LANGS[pickLang(qText, lang)]?.dir}>{pick(qText, lang)}</div>
          {/* The surveyor follows along in their own language. */}
          {showMine && (
            <div className="translation" dir={LANGS[slang]?.dir}>
              <small>{LANGS[slang].native}</small>
              {pick(qText, slang)}
            </div>
          )}
          {followUp && (
            <div className="followup" dir={rtl ? "rtl" : undefined}>
              ❓ {pick(followUp, lang)}
              {showMine && pick(followUp, slang) !== pick(followUp, lang) && <div className="small">{LANGS[slang].native}: {pick(followUp, slang)}</div>}
              {notSpoken && <div className="small not-spoken">🔇 The voice is not available right now: please read this cross-question to the resident.</div>}
            </div>
          )}
          {surveyorAsks && (
            <div className="ask-hint">
              {followUp ? "🔊 The app reads this cross-question aloud and listens for the answer." : `🗣️ Ask this question in ${LANGS[lang].native}, then tap 🎤 while the resident answers.`}
            </div>
          )}

          <div className="mic-wrap">
            <button className={`mic ${live ? "live" : ""}`} onClick={onMic} disabled={busy || !voiceOk} aria-label="Microphone">{live ? "⏹" : "🎤"}</button>
            <div className="status">{surveyorAsks && phase === "idle" ? "Tap 🎤 for the resident’s answer" : statusText}</div>
          </div>
          {heard && <div className="heard">“{heard}”</div>}

          {q.type === "choice" && (
            <div className="choice wrap">
              {q.options.map((o) => (
                <button key={o.value} onClick={() => tapOption(o.value, o.label)} disabled={busy}>
                  {pick(o.label, lang)}
                  {showMine && pick(o.label, slang) !== pick(o.label, lang) && <div className="small muted">{pick(o.label, slang)}</div>}
                </button>
              ))}
            </div>
          )}
          {q.type === "yesno" && (
            <div className="choice">
              <button onClick={() => tapOption(true, { en: "yes" })} disabled={busy}>{t.yes}{showMine && <div className="small muted">{mine.yes}</div>}</button>
              <button onClick={() => tapOption(false, { en: "no" })} disabled={busy}>{t.no}{showMine && <div className="small muted">{mine.no}</div>}</button>
            </div>
          )}

          {typeBox}
          <div className="row" style={{ marginTop: 8 }}>
            {surveyorAsks ? (
              <button className="btn ghost" onClick={() => speak(pick(followUp || qText, lang), pickLang(followUp || qText, lang), { fixed: !!followUp || !q.namesFrom })} disabled={busy}>🔊 Let the app read it</button>
            ) : (
              <button className="btn ghost" onClick={() => askQuestion(idx, followUp, true)} disabled={busy}>{t.repeat}</button>
            )}
            <button className="btn ghost" onClick={skip} disabled={busy}>{t.skip}</button>
          </div>
        </div>
      )}

      {survey && ["review", "review-listening", "saving"].includes(phase) && (
        <div className="card">
          <h2>{t.reviewTitle}{showMine ? ` · ${mine.reviewTitle}` : ""}</h2>
          {withSurveyor && (details.name || details.address) && (
            <div className="muted small" style={{ marginBottom: 6 }}>👤 {details.name || "—"} · 🏠 {details.address || "—"}</div>
          )}
          {/* All questions and answers together: check once, then submit. */}
          <div className="table-wrap">
            <table className="stack summary-table">
              <thead>
                <tr><th>#</th><th>Question</th><th>Answer</th><th /></tr>
              </thead>
              <tbody>
                {answers.map((a, i) => {
                  const question = questions.find((x) => x.id === a.questionId);
                  return (
                    <tr key={a.questionId}>
                      <td className="cell-title">{i + 1}. {pick(question.label, lang)}{showMine && pick(question.label, slang) !== pick(question.label, lang) ? <span className="mine"> · {pick(question.label, slang)}</span> : null}</td>
                      <td data-label="Question">
                        <div dir={LANGS[lang]?.dir}>{pick(question.text, lang)}</div>
                        {showMine && <div className="mine">{pick(question.text, slang)}</div>}
                      </td>
                      <td data-label="Answer">
                        <div className="resident" dir={LANGS[lang]?.dir}>{pick(a.display, lang)}</div>
                        {showMine && pick(a.display, slang) !== pick(a.display, lang) && <div className="mine">{pick(a.display, slang)}</div>}
                        {a.said && <div className="said small">{t.youSaid}: “{a.said}”</div>}
                        <div>
                          {a.followUps.length > 0 && <span className="tag ok">{t.clarified}</span>}
                          {a.corrected && <span className="tag ok">{t.corrected}</span>}
                          {a.status === "needs_review" && <span className="tag">needs review</span>}
                          {a.status === "skipped" && <span className="tag">skipped</span>}
                        </div>
                      </td>
                      <td className="cell-action">
                        <button className="btn secondary small-btn" onClick={() => redo(a.questionId)} disabled={phase === "saving"}>{t.change}</button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {surveyorAsks && (
            <div className="ask-hint">🗣️ Read these answers to the resident and ask if everything is correct — or let the app read them.</div>
          )}
          {surveyorAsks && (
            <button className="btn secondary" style={{ marginTop: 8 }} onClick={() => readBack()} disabled={phase === "saving"}>🔊 Read all answers aloud</button>
          )}
          {voiceOk && (
            <div className="mic-wrap" style={{ margin: "14px 0 4px" }}>
              <button className={`mic small-mic ${live ? "live" : ""}`} onClick={onMic} disabled={phase === "saving"}>{live ? "⏹" : "🎤"}</button>
              <div className="status">{live ? t.listening : t.sayYesNo}</div>
              {heard && <div className="heard" style={{ width: "100%" }}>“{heard}”</div>}
            </div>
          )}
          {withSurveyor && (
            <div className="check" style={{ marginTop: 12 }}>
              <div className="small"><b>📷 Photo of the house</b> <span className="muted">(optional, proof of visit)</span></div>
              {photo ? (
                <>
                  <img src={photo} alt="House" className="photo-thumb" />
                  <button className="btn ghost small-btn" onClick={removePhoto}>✕ Remove photo</button>
                </>
              ) : (
                <label className="btn secondary small-btn" style={{ marginTop: 8 }}>
                  📷 Take photo
                  <input type="file" accept="image/*" capture="environment" onChange={onPhoto} hidden />
                </label>
              )}
              <div className="small muted" style={{ marginTop: 6 }}>
                Consent: {consentRef.current ? (consentRef.current.method === "signature" ? "✍️ signed" : consentRef.current.method === "voice" ? `🎤 “${consentRef.current.said}”` : "✅ tapped yes") : "—"} · {gpsChip}
              </div>
            </div>
          )}
          <button className="btn" onClick={save} disabled={phase === "saving"} style={{ marginTop: 10 }}>{t.confirm}</button>
        </div>
      )}

      {survey && phase.startsWith("details") && (
        <div className="card">
          <div className="details-step">{pick(DETAILS.title, lang)} · {detailStep + 1}/2</div>
          <div className="question" lang={lang}>{pick(detailStep === 0 ? DETAILS.name : DETAILS.address, lang)}</div>
          {detailHint && <div className="followup">❓ {pick(detailHint, lang)}{showMine && pick(detailHint, slang) !== pick(detailHint, lang) && <div className="small">{LANGS[slang].native}: {pick(detailHint, slang)}</div>}{notSpoken && <div className="small not-spoken">🔇 The voice is not available right now: please read this to the resident.</div>}</div>}
          {showMine && <div className="translation" dir={LANGS[slang]?.dir}><small>{LANGS[slang].native}</small>{pick(detailStep === 0 ? DETAILS.name : DETAILS.address, slang)}</div>}
          {surveyorAsks && <div className="ask-hint">🗣️ Ask this, then tap 🎤 while the resident answers.</div>}
          {detailStep === 1 && details.name && <div className="muted small">👤 {details.name}</div>}
          <div className="mic-wrap">
            <button className={`mic ${live ? "live" : ""}`} onClick={onMic} disabled={!voiceOk} aria-label="Microphone">{live ? "⏹" : "🎤"}</button>
            <div className="status">{statusText}</div>
          </div>
          {heard && <div className="heard">“{heard}”</div>}
          {typeBox}
          <div className="row" style={{ marginTop: 8 }}>
            <button className="btn ghost" onClick={() => askDetail(detailStep)}>{t.repeat}</button>
            <button className="btn ghost" onClick={() => handleDetail("")}>{t.skip}</button>
          </div>
        </div>
      )}

      {(phase === "done" || phase === "done-listening") && (
        <div className="card center">
          <div className="big-emoji">{savedOffline ? "📴" : "✅"}</div>
          <h1>{t.doneTitle}</h1>
          <p>{savedOffline ? t.savedOffline : t.doneBody}</p>
          <p className="muted small">
            {savedOffline ? "Waiting to upload" : `Record #${savedId}`}{details.name ? ` · ${details.name}` : ""} · {savedOffline ? "will be verified after upload" : "waiting for verification"}
          </p>
          <div className="mic-wrap" style={{ margin: "10px 0" }}>
            <button className={`mic small-mic ${live ? "live" : ""}`} onClick={onMic} disabled={!voiceOk} aria-label="Voice command">{live ? "⏹" : "🎙️"}</button>
            <div className="status">{live ? (heard ? `“${heard}”` : "🎙️ …") : doneMsg || reply("nextHint")}</div>
          </div>
          <div className="row">
            <button className="btn" onClick={startNext}>➡️ Next home</button>
            <Link className="btn secondary" href="/">🏠</Link>
          </div>
        </div>
      )}
    </>
  );
}

export default function SurveyPage() {
  return (
    <Suspense fallback={<div className="card muted">…</div>}>
      <Interview />
    </Suspense>
  );
}
