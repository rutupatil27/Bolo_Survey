"use client";

// Verification: an office supervisor rechecks every interview. For each answer
// they see what the resident SAID next to what was RECORDED, can correct it,
// then mark the record Verified or Flagged (with a note).

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { LANGS, pick } from "../../lib/i18n";
import { apiFetch, can, useAuth } from "../../lib/auth";
import BackButton from "../../components/BackButton";

const STATUSES = [["pending", "⏳ Pending"], ["verified", "✅ Verified"], ["flagged", "🚩 Flagged"], ["", "All"]];

function EditControl({ q, answer, onSave }) {
  const [val, setVal] = useState(() => {
    const v = answer?.value;
    if (["number_list", "text_list"].includes(q.type)) return Array.isArray(v) ? v.join(", ") : "";
    if (q.type === "yesno") return v === false ? "false" : "true";
    return v ?? "";
  });
  const input =
    q.type === "yesno" ? (
      <select value={val} onChange={(e) => setVal(e.target.value)}><option value="true">Yes</option><option value="false">No</option></select>
    ) : q.type === "choice" ? (
      <select value={val} onChange={(e) => setVal(e.target.value)}>
        <option value="">—</option>
        {q.options.map((o) => <option key={o.value} value={o.value}>{pick(o.label, "en")}</option>)}
      </select>
    ) : q.type === "date" ? (
      <input type="date" value={val} onChange={(e) => setVal(e.target.value)} />
    ) : (
      <input type={q.type === "number" ? "number" : "text"} value={val} onChange={(e) => setVal(e.target.value)} placeholder={q.type === "number_list" ? "e.g. 45, 40, 12" : ""} />
    );
  return (
    <div className="inline">
      {input}
      <button className="btn small-btn" onClick={() => onSave(q.type === "yesno" ? val === "true" : val)}>Save</button>
    </div>
  );
}

// The house photo needs the login token, so it is fetched and shown as a blob.
function HousePhoto({ id }) {
  const [url, setUrl] = useState(null);
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!show) return;
    let objectUrl;
    apiFetch(`/api/responses/${id}/photo`)
      .then((r) => (r.ok ? r.blob() : null))
      .then((b) => b && setUrl((objectUrl = URL.createObjectURL(b))));
    return () => objectUrl && URL.revokeObjectURL(objectUrl);
  }, [id, show]);
  if (!show) return <button className="btn ghost small-btn" onClick={() => setShow(true)}>📷 Show house photo</button>;
  return url ? <img src={url} alt="House" className="photo-thumb" /> : <span className="muted small">Loading photo…</span>;
}

function Evidence({ r }) {
  const c = r.consent;
  return (
    <div className="check" style={{ margin: "8px 0" }}>
      <div className="small">
        🧑‍💼 <b>{r.surveyor || "—"}</b> · 🗺️ Block <b>{r.block || "—"}</b> · 🏠 {r.location || "—"}
        {r.gps ? (
          <> · <a className="gps-chip" href={`https://www.openstreetmap.org/?mlat=${r.gps.lat}&mlon=${r.gps.lng}#map=18/${r.gps.lat}/${r.gps.lng}`} target="_blank" rel="noreferrer">📍 {r.gps.lat.toFixed(5)}, {r.gps.lng.toFixed(5)} ±{r.gps.accuracy ?? "?"} m</a></>
        ) : <> · <span className="gps-chip off">📍 no GPS</span></>}
      </div>
      <div className="small" style={{ marginTop: 6 }}>
        🔒 Consent: {c ? (c.method === "voice" ? `🎤 said “${c.said}”` : c.method === "signature" ? "✍️ signed" : "✅ tapped yes") : r.piiPurgedAt ? "removed (retention)" : "—"}
        {c?.at ? <span className="muted"> · {c.at.slice(0, 16).replace("T", " ")}</span> : null}
      </div>
      {c?.method === "signature" && c.signature && <img src={c.signature} alt="Signature" className="sig-thumb" style={{ marginTop: 6 }} />}
      {r.hasPhoto && <div style={{ marginTop: 6 }}><HousePhoto id={r.id} /></div>}
      {r.piiPurgedAt && <div className="small muted">Personal details removed on {r.piiPurgedAt} (data retention).</div>}
    </div>
  );
}

function ResponseCard({ r, survey, onChange, canVerify }) {
  const [editing, setEditing] = useState(null);
  const [notes, setNotes] = useState(r.notes || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const byId = Object.fromEntries(r.answers.map((a) => [a.questionId, a]));

  async function patch(body) {
    setBusy(true);
    setError("");
    try {
      const res = await apiFetch(`/api/responses/${r.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const out = await res.json();
      if (!res.ok) throw new Error(out.error);
      onChange(out);
      setEditing(null);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const flagged = r.answers.filter((a) => a.status === "needs_review").length;

  return (
    <div className={`card status-${r.status}`}>
      <div className="resp-head">
        <div>
          <b>#{r.id}</b> · {pick(survey?.title, "en")} · {LANGS[r.lang]?.native}
          {r.respondentName && <> · 👤 <b>{r.respondentName}</b></>}
          <div className="muted small">
            {r.mode === "assist" ? "🗣️ Surveyor asked" : r.mode === "interpret" || r.mode === "surveyor" ? "🌐 App asked (surveyor present)" : "🙋 Resident alone"} · {r.createdAt}
          </div>
        </div>
        <span className={`badge ${r.status}`}>{r.status}</span>
      </div>
      <Evidence r={r} />
      {flagged > 0 && <div className="note">⚠️ {flagged} answer(s) could not be understood automatically{r.answers.some((a) => a.offline) ? " (recorded offline)" : ""}. Please check them.</div>}

      <div className="table-wrap">
        <table className="stack">
          <thead><tr><th>Question</th><th>Resident said</th><th>Recorded</th><th /></tr></thead>
          <tbody>
            {(survey?.questions || []).map((q) => {
              const a = byId[q.id];
              return (
                <tr key={q.id}>
                  <td data-label="Question" className="cell-title">{pick(q.label, "en")}</td>
                  <td className="said" data-label="Resident said">
                    {a?.said ? `“${a.said}”` : "—"}
                    {a?.followUps?.map((f, k) => <div key={k} className="small">↳ asked: {f}</div>)}
                  </td>
                  <td data-label="Recorded">
                    {editing === q.id ? (
                      <EditControl q={q} answer={a} onSave={(v) => patch({ edits: [{ questionId: q.id, value: v }] })} />
                    ) : (
                      <>
                        <b>{a ? pick(a.display, "en") || "—" : <span className="muted">not asked</span>}</b>
                        {a && r.lang !== "en" && a.display?.[r.lang] && a.display[r.lang] !== a.display.en && <div className="small muted">{a.display[r.lang]}</div>}
                        <div>
                          {a?.followUps?.length > 0 && <span className="tag ok">clarified</span>}
                          {a?.corrected && <span className="tag ok">changed at read-back</span>}
                          {a?.surveyorChecked && <span className="tag ok">surveyor checked</span>}
                          {a?.editedByVerifier && <span className="tag">edited by office (was: {Array.isArray(a.originalValue) ? a.originalValue.join(", ") : String(a.originalValue)})</span>}
                          {a?.status === "skipped" && <span className="tag">skipped</span>}
                          {a?.status === "needs_review" && <span className="tag">needs review</span>}
                        </div>
                      </>
                    )}
                  </td>
                  <td className="cell-action">
                    {canVerify && <button className="icon-btn" onClick={() => setEditing(editing === q.id ? null : q.id)} title="Correct this answer">{editing === q.id ? "✕" : "✎"}</button>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {error && <div className="error">{error}</div>}
      {canVerify ? (
        <div className="row" style={{ marginTop: 10, alignItems: "center" }}>
          <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Note (e.g. confirmed by phone, house locked…)" style={{ flex: 3 }} />
          <button className="btn small-btn" disabled={busy} onClick={() => patch({ status: "verified", notes })}>✅ Verify</button>
          <button className="btn secondary small-btn" disabled={busy} onClick={() => patch({ status: "flagged", notes })}>🚩 Flag</button>
          {r.status !== "pending" && <button className="btn ghost small-btn" disabled={busy} onClick={() => patch({ status: "pending", notes })}>↩ Pending</button>}
        </div>
      ) : r.notes ? <div className="small muted" style={{ marginTop: 8 }}>📝 Office note: {r.notes}</div> : null}
    </div>
  );
}

export default function Responses() {
  const { user } = useAuth();
  const canVerify = can.verify(user);
  const [surveys, setSurveys] = useState([]);
  const [surveyId, setSurveyId] = useState("");
  const [status, setStatus] = useState("");
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    document.querySelector(".shell")?.classList.add("wide");
    apiFetch("/api/surveys").then((r) => r.json()).then((s) => Array.isArray(s) && setSurveys(s)).catch(() => {});
    return () => document.querySelector(".shell")?.classList.remove("wide");
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const qs = new URLSearchParams();
      if (surveyId) qs.set("surveyId", surveyId);
      if (status) qs.set("status", status);
      const out = await apiFetch(`/api/responses?${qs}`, { cache: "no-store" }).then((r) => r.json());
      if (!Array.isArray(out)) throw new Error(out.error);
      setRows(out);
    } catch (e) {
      setError(e.message || "Could not load responses");
    } finally {
      setLoading(false);
    }
  }, [surveyId, status]);

  useEffect(() => { load(); }, [load]);

  const surveyFor = (id) => surveys.find((s) => s.id === id);

  return (
    <>
      <BackButton to="/" />
      <div className="topbar">
        <Link href="/" className="logo">Bolo<span>Survey</span> <span className="crumb">· {canVerify ? "Verify responses" : "My interviews"}</span></Link>
        <button className="btn secondary small-btn" onClick={load} disabled={loading}>{loading ? "Loading…" : "↻ Refresh"}</button>
      </div>

      <div className="card filters">
        <select value={surveyId} onChange={(e) => setSurveyId(e.target.value)}>
          <option value="">All surveys</option>
          {surveys.map((s) => <option key={s.id} value={s.id}>{pick(s.title, "en")}</option>)}
        </select>
        <div className="tabs">
          {STATUSES.map(([v, label]) => <button key={v} className={status === v ? "active" : ""} onClick={() => setStatus(v)}>{label}</button>)}
        </div>
      </div>

      {error && <div className="error">{error}</div>}
      {!loading && rows.length === 0 && <div className="card muted">No {status || ""} responses.</div>}
      {rows.map((r) => (
        <ResponseCard key={r.id} r={r} survey={surveyFor(r.surveyId)} canVerify={canVerify} onChange={(updated) => setRows((list) => (status && updated.status !== status ? list.filter((x) => x.id !== updated.id) : list.map((x) => (x.id === updated.id ? updated : x))))} />
      ))}
    </>
  );
}
