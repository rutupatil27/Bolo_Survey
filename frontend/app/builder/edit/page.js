"use client";

// Survey editor. Questions can be typed or SPOKEN: dictate a question and the
// app fills in the text and guesses the answer type (yes/no, number, date...).
// Text is entered per language; "Auto-translate" fills the missing languages (Gemini).

import Link from "next/link";
import { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { LANGS, LANG_CODES, TYPE_LABELS, pick } from "../../../lib/i18n";
import { listen, speechSupported } from "../../../lib/voice";
import { apiFetch } from "../../../lib/auth";
import BackButton from "../../../components/BackButton";

const newId = () => `q_${Math.random().toString(36).slice(2, 7)}`;
const emptyQuestion = () => ({ id: newId(), type: "yesno", text: {}, label: {}, options: [] });

function Editor() {
  const router = useRouter();
  const params = useSearchParams();
  const existingId = params.get("id");

  const [survey, setSurvey] = useState(existingId ? null : { title: {}, description: "", questions: [emptyQuestion()] });
  const [editLang, setEditLang] = useState("en");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [listeningFor, setListeningFor] = useState(null); // which field is being dictated
  const [heard, setHeard] = useState("");
  const [voiceOk, setVoiceOk] = useState(true);
  const listenRef = useRef(null);

  useEffect(() => {
    document.querySelector(".shell")?.classList.add("wide");
    setVoiceOk(speechSupported());
    if (existingId) {
      apiFetch(`/api/surveys/${encodeURIComponent(existingId)}`)
        .then((r) => r.json())
        .then((s) => (s.error ? setError(s.error) : setSurvey(s)))
        .catch(() => setError("Could not load the survey."));
    }
    return () => {
      document.querySelector(".shell")?.classList.remove("wide");
      listenRef.current?.abort();
    };
  }, [existingId]);

  if (!survey) return <div className="card muted">{error || "Loading…"}</div>;

  const qs = survey.questions;
  const update = (patch) => setSurvey((s) => ({ ...s, ...patch }));
  const updateQ = (i, patch) => setSurvey((s) => ({ ...s, questions: s.questions.map((q, k) => (k === i ? { ...q, ...patch } : q)) }));
  const setLangText = (obj, value) => ({ ...(obj || {}), [editLang]: value });

  // ---- voice dictation ----
  async function dictate(key, onText) {
    if (listeningFor) return listenRef.current?.stop();
    setError("");
    setHeard("");
    setListeningFor(key);
    try {
      const h = listen({ lang: editLang, onInterim: setHeard });
      listenRef.current = h;
      const text = await h.promise;
      if (text) await onText(text);
      else setError("Didn't hear anything. Try again.");
    } catch (e) {
      setError(e.message === "mic-blocked" ? "Microphone is blocked in this browser. Type instead." : "Microphone problem. Type instead.");
    } finally {
      listenRef.current = null;
      setListeningFor(null);
      setHeard("");
    }
  }

  // Spoken question -> text + guessed type (+ options) from the server.
  async function draftFromSpeech(spoken) {
    const res = await apiFetch("/api/draft-question", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ spoken, lang: editLang }),
    });
    const d = await res.json();
    if (!res.ok) throw new Error(d.error);
    return {
      id: newId(),
      type: d.type,
      text: { [editLang]: d.text },
      label: { [editLang]: d.label || d.text },
      options: (d.options || []).map((o) => ({ value: "", label: { [editLang]: o } })),
    };
  }

  async function addSpokenQuestion() {
    await dictate("new", async (spoken) => {
      try {
        const q = await draftFromSpeech(spoken);
        setSurvey((s) => ({ ...s, questions: [...s.questions, q] }));
        setNotice(`Added: “${q.text[editLang]}” as ${TYPE_LABELS[q.type]}. Check the type and edit if needed.`);
      } catch {
        setError("Could not create the question. Try typing it.");
      }
    });
  }

  async function reDictateQuestion(i) {
    await dictate(`q${i}`, async (spoken) => {
      try {
        const d = await draftFromSpeech(spoken);
        const cur = survey.questions[i];
        updateQ(i, {
          text: setLangText(cur.text, d.text[editLang]),
          label: cur.label?.[editLang] ? cur.label : setLangText(cur.label, d.label[editLang]),
          ...(Object.keys(cur.text || {}).length === 0 ? { type: d.type, options: d.options } : {}),
        });
      } catch {
        updateQ(i, { text: setLangText(survey.questions[i].text, spoken) });
      }
    });
  }

  // ---- questions ----
  const move = (i, dir) => {
    const j = i + dir;
    if (j < 0 || j >= qs.length) return;
    const list = [...qs];
    [list[i], list[j]] = [list[j], list[i]];
    update({ questions: list });
  };
  const remove = (i) => update({ questions: qs.filter((_, k) => k !== i) });

  // ---- translation ----
  const missing = (obj) => LANG_CODES.filter((l) => !obj?.[l]);
  const questionLangsDone = (q) => LANG_CODES.filter((l) => q.text?.[l] && (q.type !== "choice" || (q.options || []).every((o) => o.label?.[l])));

  async function autoTranslate() {
    setError("");
    setNotice("");
    const src = editLang;
    const texts = {};
    if (survey.title?.[src]) texts.title = survey.title[src];
    qs.forEach((q, i) => {
      if (q.text?.[src]) texts[`${i}.text`] = q.text[src];
      if (q.label?.[src]) texts[`${i}.label`] = q.label[src];
      (q.options || []).forEach((o, k) => o.label?.[src] && (texts[`${i}.opt.${k}`] = o.label[src]));
    });
    if (!Object.keys(texts).length) return setError(`Write the survey in ${LANGS[src].name} first, then translate.`);
    setTranslating(true);
    try {
      const res = await apiFetch("/api/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ texts, from: src, to: LANG_CODES.filter((l) => l !== src) }),
      });
      const out = await res.json();
      if (!res.ok) throw new Error(out.error);
      // Fill only what is missing: never overwrite a translation someone typed.
      setSurvey((s) => {
        const next = structuredClone(s);
        for (const [lang, map] of Object.entries(out)) {
          for (const [key, val] of Object.entries(map)) {
            if (key === "title") { if (!next.title[lang]) next.title[lang] = val; continue; }
            const [i, field, k] = key.split(".");
            const q = next.questions[Number(i)];
            if (!q) continue;
            if (field === "text" && !q.text[lang]) q.text[lang] = val;
            if (field === "label") { q.label = q.label || {}; if (!q.label[lang]) q.label[lang] = val; }
            if (field === "opt" && q.options[Number(k)] && !q.options[Number(k)].label[lang]) q.options[Number(k)].label[lang] = val;
          }
        }
        return next;
      });
      setNotice("Translated into the missing languages. Please have a native speaker check them before field use.");
    } catch (e) {
      setError(e.message || "Translation failed.");
    } finally {
      setTranslating(false);
    }
  }

  // ---- save ----
  async function save() {
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const res = await apiFetch(existingId ? `/api/surveys/${encodeURIComponent(existingId)}` : "/api/surveys", {
        method: existingId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(survey),
      });
      const out = await res.json();
      if (!res.ok) throw new Error(out.error);
      setSurvey(out);
      setNotice("Saved.");
      if (!existingId) router.replace(`/builder/edit?id=${encodeURIComponent(out.id)}`);
    } catch (e) {
      setError(e.message || "Could not save.");
    } finally {
      setSaving(false);
    }
  }

  const earlier = (i, types) => qs.slice(0, i).filter((x) => types.includes(x.type));
  const qName = (x) => pick(x.label, editLang) || pick(x.text, editLang) || x.id;
  const mic = (key, onClick) => voiceOk && (
    <button type="button" className={`icon-btn ${listeningFor === key ? "live" : ""}`} onClick={onClick} title={`Speak in ${LANGS[editLang].name}`}>
      {listeningFor === key ? "⏹" : "🎤"}
    </button>
  );

  return (
    <>
      <BackButton to="/builder" />
      <div className="topbar">
        <Link href="/builder" className="logo">Bolo<span>Survey</span> <span className="crumb">· {existingId ? "Edit survey" : "New survey"}</span></Link>
        <div className="row" style={{ flex: "none", gap: 8 }}>
          {existingId && <Link className="btn secondary small-btn" href={`/survey?id=${encodeURIComponent(existingId)}&lang=${editLang}&mode=self`}>▶️ Try it</Link>}
          <button className="btn small-btn" onClick={save} disabled={saving}>{saving ? "Saving…" : "💾 Save"}</button>
        </div>
      </div>

      {error && <div className="error">{error}</div>}
      {notice && <div className="note">{notice}</div>}
      {listeningFor && <div className="note">🎙️ Listening in {LANGS[editLang].name}… {heard && <i>“{heard}”</i>}</div>}

      <div className="card">
        <div className="field"><span>Writing in (type or speak in this language)</span></div>
        <div className="lang-grid">
          {LANG_CODES.map((l) => (
            <button key={l} className={editLang === l ? "active" : ""} onClick={() => setEditLang(l)}>
              {LANGS[l].native}
              {missing(survey.title).includes(l) || qs.some((q) => !questionLangsDone(q).includes(l)) ? <span className="tag">missing</span> : <span className="tag ok">✓</span>}
            </button>
          ))}
        </div>
        <label className="field">
          <span>Survey title ({LANGS[editLang].name})</span>
          <div className="inline">
            <input value={survey.title?.[editLang] || ""} onChange={(e) => update({ title: setLangText(survey.title, e.target.value) })} placeholder={pick(survey.title, "en") || "e.g. Household census"} lang={editLang} />
            {mic("title", () => dictate("title", (t) => update({ title: setLangText(survey.title, t) })))}
          </div>
        </label>
        <label className="field">
          <span>Description (for the office)</span>
          <input value={survey.description || ""} onChange={(e) => update({ description: e.target.value })} placeholder="What is this survey for?" />
        </label>
        <button className="btn secondary" onClick={autoTranslate} disabled={translating}>
          {translating ? "Translating…" : `🌐 Auto-translate from ${LANGS[editLang].name} into missing languages`}
        </button>
      </div>

      {qs.map((q, i) => (
        <div className="card qcard" key={q.id}>
          <div className="qhead">
            <b>Q{i + 1}</b>
            <select value={q.type} onChange={(e) => updateQ(i, { type: e.target.value, options: e.target.value === "choice" ? (q.options?.length ? q.options : [{ value: "", label: {} }, { value: "", label: {} }]) : q.options })}>
              {Object.entries(TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <span className="small muted">{questionLangsDone(q).map((l) => LANGS[l].native).join(" · ") || "no language complete"}</span>
            <span style={{ flex: 1 }} />
            <button className="icon-btn" onClick={() => move(i, -1)} disabled={i === 0} title="Move up">↑</button>
            <button className="icon-btn" onClick={() => move(i, 1)} disabled={i === qs.length - 1} title="Move down">↓</button>
            <button className="icon-btn" onClick={() => remove(i)} title="Delete">🗑</button>
          </div>

          <label className="field">
            <span>Question ({LANGS[editLang].name})</span>
            <div className="inline">
              <input value={q.text?.[editLang] || ""} onChange={(e) => updateQ(i, { text: setLangText(q.text, e.target.value) })} placeholder={pick(q.text, "en") || "Type or 🎤 speak the question"} lang={editLang} />
              {mic(`q${i}`, () => reDictateQuestion(i))}
            </div>
          </label>
          <label className="field">
            <span>Short label for reports ({LANGS[editLang].name})</span>
            <input value={q.label?.[editLang] || ""} onChange={(e) => updateQ(i, { label: setLangText(q.label, e.target.value) })} placeholder={pick(q.label, "en") || "e.g. Members"} lang={editLang} />
          </label>

          {["number", "number_list"].includes(q.type) && (
            <div className="row">
              <label className="field"><span>Minimum</span><input type="number" value={q.min ?? ""} onChange={(e) => updateQ(i, { min: e.target.value === "" ? undefined : Number(e.target.value) })} /></label>
              <label className="field"><span>Maximum</span><input type="number" value={q.max ?? ""} onChange={(e) => updateQ(i, { max: e.target.value === "" ? undefined : Number(e.target.value) })} /></label>
            </div>
          )}

          {q.type === "number" && earlier(i, ["number"]).length > 0 && (
            <div className="rule">
              <span>✔ Check: this answer</span>
              {earlier(i, ["number"]).filter((x) => x.id !== q.maxTotal?.total).length > 0 && q.maxTotal?.total && (
                <span> plus{" "}
                  {earlier(i, ["number"]).filter((x) => x.id !== q.maxTotal.total).map((x) => (
                    <label key={x.id} className="chk">
                      <input type="checkbox" checked={(q.maxTotal.with || []).includes(x.id)} onChange={(e) => updateQ(i, { maxTotal: { ...q.maxTotal, with: e.target.checked ? [...(q.maxTotal.with || []), x.id] : q.maxTotal.with.filter((w) => w !== x.id) } })} />
                      {qName(x)}
                    </label>
                  ))}
                </span>
              )}
              <span> can’t be more than</span>
              <select value={q.maxTotal?.total || ""} onChange={(e) => updateQ(i, { maxTotal: e.target.value ? { total: e.target.value, with: [] } : undefined })}>
                <option value="">— no check —</option>
                {earlier(i, ["number"]).map((x) => <option key={x.id} value={x.id}>{qName(x)}</option>)}
              </select>
            </div>
          )}

          {q.type === "number_list" && earlier(i, ["number"]).length > 0 && (
            <div className="rule">
              <span>✔ Check: how many numbers must match</span>
              <select value={q.countOf || ""} onChange={(e) => updateQ(i, { countOf: e.target.value || undefined })}>
                <option value="">— no check —</option>
                {earlier(i, ["number"]).map((x) => <option key={x.id} value={x.id}>{qName(x)}</option>)}
              </select>
            </div>
          )}

          {q.type === "date" && (
            <label className="chk"><input type="checkbox" checked={q.pastOnly !== false} onChange={(e) => updateQ(i, { pastOnly: e.target.checked })} /> Date must be today or earlier</label>
          )}

          {q.type === "choice" && (
            <div className="options">
              <div className="field"><span>Options ({LANGS[editLang].name})</span></div>
              {(q.options || []).map((o, k) => (
                <div className="inline" key={k} style={{ marginBottom: 6 }}>
                  <input value={o.label?.[editLang] || ""} placeholder={pick(o.label, "en") || `Option ${k + 1}`} lang={editLang}
                    onChange={(e) => updateQ(i, { options: q.options.map((x, j) => (j === k ? { ...x, label: setLangText(x.label, e.target.value) } : x)) })} />
                  {mic(`o${i}.${k}`, () => dictate(`o${i}.${k}`, (t) => updateQ(i, { options: q.options.map((x, j) => (j === k ? { ...x, label: setLangText(x.label, t) } : x)) })))}
                  <button className="icon-btn" onClick={() => updateQ(i, { options: q.options.filter((_, j) => j !== k) })}>✕</button>
                </div>
              ))}
              <button className="btn ghost" style={{ width: "auto" }} onClick={() => updateQ(i, { options: [...(q.options || []), { value: "", label: {} }] })}>➕ Add option</button>
            </div>
          )}

          {earlier(i, ["yesno"]).length > 0 && (
            <div className="rule">
              <span>↪ Only ask if</span>
              <select value={q.showIf?.question || ""} onChange={(e) => updateQ(i, { showIf: e.target.value ? { question: e.target.value, equals: true } : undefined })}>
                <option value="">— always ask —</option>
                {earlier(i, ["yesno"]).map((x) => <option key={x.id} value={x.id}>{qName(x)}</option>)}
              </select>
              {q.showIf?.question && (
                <select value={String(q.showIf.equals)} onChange={(e) => updateQ(i, { showIf: { ...q.showIf, equals: e.target.value === "true" } })}>
                  <option value="true">is Yes</option>
                  <option value="false">is No</option>
                </select>
              )}
            </div>
          )}
        </div>
      ))}

      <div className="row">
        <button className="btn secondary" onClick={() => update({ questions: [...qs, emptyQuestion()] })}>⌨️ Add question (type)</button>
        {voiceOk && <button className={`btn ${listeningFor === "new" ? "live-btn" : ""}`} onClick={addSpokenQuestion}>{listeningFor === "new" ? "⏹ Stop" : "🎤 Add question by speaking"}</button>}
      </div>
      <p className="muted small" style={{ marginTop: 12 }}>
        Tip: speak a question like “Kya aapke ghar mein bijli aati hai?” (→ Yes/No), “Pichhli baar raashan kab mila?” (→ Date),
        or “Cooking fuel: LPG, wood, kerosene” (→ Choice with 3 options).
      </p>
    </>
  );
}

export default function EditPage() {
  return (
    <Suspense fallback={<div className="card muted">Loading…</div>}>
      <Editor />
    </Suspense>
  );
}
