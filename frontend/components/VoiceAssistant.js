"use client";

// Floating voice assistant, on every page except the interview itself
// (the interview has its own voice loop). Tap 🎙️ and speak a command, e.g.
//   "Create a new survey Water check, add question is water coming yes or no,
//    add question when did water last come date type, and take the survey in Hindi"

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { LANGS, TYPE_LABELS, pick } from "../lib/i18n";
import { listen, speak, speechSupported, stopSpeaking } from "../lib/voice";
import { clearDraft, getCmdLang, loadDraft, reply, runActions, runCommand, setCmdLang } from "../lib/assistant";
import { useAuth } from "../lib/auth";

export default function VoiceAssistant() {
  const router = useRouter();
  const pathname = usePathname();
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [listening, setListening] = useState(false);
  const [busy, setBusy] = useState(false);
  const [heard, setHeard] = useState("");
  const [log, setLog] = useState([]);
  const [typed, setTyped] = useState("");
  const [draft, setDraft] = useState(null);
  const [cmdLang, setLangState] = useState("en");
  const [voiceOk, setVoiceOk] = useState(true);
  const listenRef = useRef(null);

  useEffect(() => {
    setVoiceOk(speechSupported());
    setLangState(getCmdLang());
    const sync = () => setDraft(loadDraft());
    sync();
    window.addEventListener("bolo-assistant-changed", sync);
    return () => window.removeEventListener("bolo-assistant-changed", sync);
  }, []);

  if (pathname?.startsWith("/survey") || pathname === "/login" || pathname === "/setup" || !user) return null;

  const say = async (text) => {
    setLog((l) => [...l.slice(-6), { who: "bot", text }]);
    await speak(text, cmdLang);
  };
  const ctx = { router, say };

  async function handle(text) {
    setLog((l) => [...l.slice(-6), { who: "you", text }]);
    setBusy(true);
    try {
      await runCommand(text, ctx);
    } catch (e) {
      await say(reply("error", { msg: e.message }, cmdLang));
    } finally {
      setBusy(false);
    }
  }

  async function onMic() {
    setOpen(true);
    if (listening) return listenRef.current?.stop();
    stopSpeaking();
    setHeard("");
    setListening(true);
    try {
      const h = listen({ lang: cmdLang, onInterim: setHeard });
      listenRef.current = h;
      const text = await h.promise;
      setListening(false);
      setHeard("");
      if (text) await handle(text);
    } catch (e) {
      setListening(false);
      setLog((l) => [...l, { who: "bot", text: e.message === "mic-blocked" ? "Microphone is blocked. Type the command below." : "Microphone problem. Type the command below." }]);
    }
  }

  function onType(e) {
    e.preventDefault();
    const t = typed.trim();
    if (!t) return;
    setTyped("");
    handle(t);
  }

  function toggleLang() {
    const next = cmdLang === "en" ? "hi" : "en";
    setCmdLang(next);
    setLangState(next);
  }

  return (
    <>
      {open && (
        <div className="assistant" role="dialog" aria-label="Voice assistant">
          <div className="assistant-head">
            <b>🎙️ Voice assistant</b>
            <button className="pill" onClick={toggleLang} title="Language you give commands in">{cmdLang === "en" ? "English" : "हिंदी"} ⇄</button>
            <button className="icon-btn" onClick={() => setOpen(false)} aria-label="Close">✕</button>
          </div>
          <div className="assistant-log">
            {log.length === 0 && (
              <div className="muted small">
                Try: “Create a new survey Water check, add question is water coming yes or no, add question when did water last come date type, and take the survey in Hindi”. Say “help” for more.
              </div>
            )}
            {log.map((m, i) => (
              <div key={i} className={`msg ${m.who}`}>{m.text}</div>
            ))}
            {listening && <div className="msg you live-text">{heard || "…"}</div>}
          </div>

          {draft && (
            <div className="assistant-draft">
              <div className="small"><b>Survey being built:</b> {pick(draft.title, draft.lang)} {draft.id ? <span className="tag ok">saved</span> : <span className="tag">not saved</span>}</div>
              <ol>
                {draft.questions.map((q) => <li key={q.id}>{pick(q.text, draft.lang)} <span className="muted small">({TYPE_LABELS[q.type]})</span></li>)}
              </ol>
              <div className="row">
                <button className="btn secondary small-btn" disabled={busy} onClick={() => runActions([{ action: "save_survey" }], ctx).catch(() => {})}>💾 Save</button>
                <button className="btn small-btn" disabled={busy || !draft.questions.length} onClick={() => runActions([{ action: "start_survey", surveyName: null }], ctx).catch(() => {})}>▶️ Take survey</button>
                <button className="btn ghost small-btn" onClick={() => clearDraft()}>✕ Clear</button>
              </div>
            </div>
          )}

          <form className="typebox" onSubmit={onType}>
            <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Or type a command…" disabled={busy} />
            <button className="btn" type="submit" disabled={busy || !typed.trim()}>Go</button>
          </form>
        </div>
      )}
      <button className={`assistant-fab ${listening ? "live" : ""}`} onClick={voiceOk ? onMic : () => setOpen((o) => !o)} aria-label="Voice assistant" title="Voice assistant: tap and speak a command">
        {busy ? "…" : listening ? "⏹" : "🎙️"}
      </button>
    </>
  );
}
