"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { LANGS, LANG_CODES, pick } from "../lib/i18n";
import { speechSupported } from "../lib/voice";
import { apiFetch, can, useAuth } from "../lib/auth";
import { getWithCache } from "../lib/offline";

export default function Home() {
  const router = useRouter();
  const { user } = useAuth();
  const [health, setHealth] = useState(null);
  const [surveys, setSurveys] = useState([]);
  const [fromCache, setFromCache] = useState(false);
  const [surveyId, setSurveyId] = useState("");
  const [lang, setLang] = useState("hi");
  const [mode, setMode] = useState("interpret");
  const [slang, setSlang] = useState("en"); // the surveyor's own language
  const [block, setBlock] = useState("");
  const [voiceOk, setVoiceOk] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    setVoiceOk(speechSupported());
    try {
      setBlock(sessionStorage.getItem("bolo-block") || "");
      const savedMode = localStorage.getItem("bolo-mode");
      if (["assist", "interpret", "self"].includes(savedMode)) setMode(savedMode);
      const savedSlang = localStorage.getItem("bolo-slang");
      if (savedSlang && LANGS[savedSlang]) setSlang(savedSlang);
    } catch {}
    apiFetch("/api/health").then((r) => r.json()).then(setHealth).catch(() => setHealth({ ok: false }));
    getWithCache("/api/surveys", "surveys")
      .then(({ data, fromCache }) => {
        setSurveys(data);
        setFromCache(fromCache);
        // Online: save every survey on the phone so any of them can run offline later.
        if (!fromCache) for (const s of data) getWithCache(`/api/surveys/${encodeURIComponent(s.id)}`, `survey:${s.id}`).catch(() => {});
        if (data[0]) setSurveyId((cur) => cur || data[0].id);
      })
      .catch(() => setError("Could not load surveys. Check the network and that the backend is running."));
  }, []);

  // Enumerators/supervisors pick one of their assigned blocks; the admin may type any.
  const blocks = user?.role === "admin" ? null : user?.blocks || [];
  useEffect(() => {
    if (blocks && blocks.length && !blocks.includes(block)) setBlock(blocks[0]);
  }, [blocks, block]);

  const survey = surveys.find((s) => s.id === surveyId);
  const complete = survey?.languages || [];
  const noBlocks = blocks && blocks.length === 0;

  function start() {
    try {
      sessionStorage.setItem("bolo-block", block);
      localStorage.setItem("bolo-mode", mode);
      localStorage.setItem("bolo-slang", slang);
    } catch {}
    router.push(`/survey?id=${encodeURIComponent(surveyId)}&lang=${lang}&mode=${mode}&slang=${slang}`);
  }

  return (
    <>
      <div className="topbar">
        <span className="logo">Bolo<span>Survey</span></span>
        {health && (
          <span className={`pill ${health.engine === "gemini" ? "on" : ""}`} title={health.message}>
            {health.ok === false ? "Server offline" : health.engine === "gemini" ? "AI: Gemini" : "AI: offline rules"}
          </span>
        )}
      </div>

      <div className="card">
        <div className="muted small">बोलो · सुनो · पक्का करो — Speak · Hear it back · Confirm</div>
        <h1>Government surveys, in the resident’s own voice and language</h1>
        <p className="muted">Questions are spoken in the resident’s language, answers are understood and checked, every answer is read back for confirmation, and a supervisor verifies each record.</p>
      </div>

      {error && <div className="error">{error}</div>}
      {fromCache && <div className="note">📴 Showing surveys saved on this phone.</div>}

      <div className="card">
        <h2>Start an interview</h2>
        {noBlocks && <div className="error">No blocks are assigned to you yet. Ask the admin to assign your ward or village.</div>}

        <label className="field">
          <span>Survey</span>
          <select value={surveyId} onChange={(e) => setSurveyId(e.target.value)}>
            {surveys.map((s) => (
              <option key={s.id} value={s.id}>{pick(s.title, "en")} ({s.questions.length} questions)</option>
            ))}
          </select>
        </label>

        <label className="field">
          <span>Block / ward / village</span>
          {blocks ? (
            <select value={block} onChange={(e) => setBlock(e.target.value)} disabled={noBlocks}>
              {blocks.map((b) => <option key={b} value={b}>{b}</option>)}
            </select>
          ) : (
            <input value={block} onChange={(e) => setBlock(e.target.value)} placeholder="e.g. W1 or Rampur" />
          )}
        </label>

        <div className="field"><span>Resident’s language</span></div>
        <div className="lang-grid">
          {LANG_CODES.map((l) => (
            <button key={l} className={lang === l ? "active" : ""} onClick={() => setLang(l)} title={complete.includes(l) ? "" : "Some questions are not translated yet"}>
              {LANGS[l].native}
              {survey && !complete.includes(l) && <span className="tag">partial</span>}
            </button>
          ))}
        </div>

        <div className="field"><span>Do you speak the resident’s language?</span></div>
        <div className="mode-grid">
          <button className={mode === "assist" ? "active" : ""} onClick={() => setMode("assist")}>
            <b>🗣️ Yes — I will ask</b>
            <span>You ask each question yourself. The app listens to the resident and fills the answer in.</span>
          </button>
          <button className={mode === "interpret" ? "active" : ""} onClick={() => setMode("interpret")}>
            <b>🌐 No — the app asks</b>
            <span>The app asks every question in the resident’s language and fills the answers in. You see everything in your language.</span>
          </button>
          <button className={mode === "self" ? "active" : ""} onClick={() => setMode("self")}>
            <b>🙋 Resident alone</b>
            <span>No surveyor: the app asks, the resident answers.</span>
          </button>
        </div>

        {mode !== "self" && (
          <label className="field">
            <span>Your language (to follow the questions and answers)</span>
            <select value={slang} onChange={(e) => setSlang(e.target.value)}>
              {LANG_CODES.map((l) => <option key={l} value={l}>{LANGS[l].native} — {LANGS[l].name}</option>)}
            </select>
          </label>
        )}

        {!voiceOk && <div className="error">Voice recognition isn’t available in this browser. Answers can be typed. Use Chrome for voice.</div>}
        <button className="btn" onClick={start} disabled={!surveyId || noBlocks || (!blocks && !block.trim())}>🎤 Start interview</button>
      </div>

      <div className="card">
        <h2>{user?.role === "enumerator" ? "My work" : "Office"}</h2>
        <div className="hub">
          {can.buildSurveys(user) && <Link href="/builder" className="hub-item"><b>🛠️ Survey builder</b><span>Create questions by typing or speaking</span></Link>}
          <Link href="/responses" className="hub-item">
            <b>{can.verify(user) ? "✅ Verify responses" : "📋 My interviews"}</b>
            <span>{can.verify(user) ? "Recheck, correct and approve records" : "Interviews you collected and their status"}</span>
          </Link>
          {can.reports(user) && <Link href="/reports" className="hub-item"><b>📊 Reports</b><span>Results per question, CSV / JSON export</span></Link>}
          {can.manageUsers(user) && <Link href="/users" className="hub-item"><b>👥 People &amp; privacy</b><span>Enumerators, blocks, data retention, audit log</span></Link>}
        </div>
      </div>
    </>
  );
}
