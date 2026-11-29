"use client";

// Survey report: one summary per question, by answer type, with CSV export and print.

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { LANGS, pick } from "../../lib/i18n";
import { apiFetch, useAuth } from "../../lib/auth";
import BackButton from "../../components/BackButton";

const fmtDate = (iso) => (iso ? new Date(iso + "T00:00:00Z").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "—");

function Bars({ items }) {
  const max = Math.max(1, ...items.map((i) => i.count));
  return items.map((i) => (
    <div className="bar" key={i.name}>
      <span className="name">{i.name}</span>
      <span className="track"><span className="fill" style={{ width: `${(i.count / max) * 100}%` }} /></span>
      <span className="c">{i.count}</span>
    </div>
  ));
}

const Stat = ({ n, l }) => <div className="stat"><div className="n">{n ?? "—"}</div><div className="l">{l}</div></div>;

function QuestionSummary({ q }) {
  const meta = (
    <div className="muted small">
      {q.answered} answered · {q.skipped} skipped{q.needsReview ? ` · ${q.needsReview} need review` : ""} · {q.clarified} clarified by a follow-up
    </div>
  );
  let body = null;
  if (q.type === "yesno" && q.answered) {
    body = (
      <>
        <div className="yesno-bar"><span style={{ width: `${q.yesPct}%` }}>Yes {q.yes}</span><span style={{ width: `${100 - q.yesPct}%` }}>No {q.no}</span></div>
        <div className="small">{q.yesPct}% answered yes</div>
      </>
    );
  } else if (q.type === "number" && q.answered) {
    body = <div className="stats mini"><Stat n={q.sum} l="Total" /><Stat n={q.avg} l="Average" /><Stat n={q.min} l="Lowest" /><Stat n={q.max} l="Highest" /></div>;
  } else if (q.type === "number_list" && q.totalItems) {
    body = (
      <>
        <div className="stats mini"><Stat n={q.totalItems} l="Values (e.g. people)" /><Stat n={q.avg} l="Average" /><Stat n={q.min} l="Lowest" /><Stat n={q.max} l="Highest" /></div>
        <Bars items={q.buckets} />
      </>
    );
  } else if (q.type === "date" && q.answered) {
    body = (
      <>
        <div className="stats mini"><Stat n={fmtDate(q.earliest)} l="Earliest" /><Stat n={fmtDate(q.latest)} l="Latest" /><Stat n={q.avgDaysAgo} l="Avg. days before interview" /><Stat n={q.maxDaysAgo} l="Longest gap (days)" /></div>
        <Bars items={q.byMonth.map((m) => ({ name: m.month, count: m.count }))} />
      </>
    );
  } else if (q.type === "choice") {
    body = <Bars items={q.counts.map((c) => ({ name: pick(c.label, "en"), count: c.count }))} />;
  } else if (q.type === "text" && q.samples?.length) {
    body = <ul className="samples">{q.samples.map((s, i) => <li key={i}>“{s.text}” <span className="muted small">#{s.responseId}</span></li>)}</ul>;
  }
  return (
    <div className="card">
      <h2 style={{ marginBottom: 2 }}>{pick(q.label, "en")}</h2>
      <div className="muted small" style={{ marginBottom: 6 }}>{pick(q.text, "en")}</div>
      {meta}
      <div style={{ marginTop: 10 }}>{body || <span className="muted">No answers yet.</span>}</div>
    </div>
  );
}

function Report() {
  const params = useSearchParams();
  const [surveys, setSurveys] = useState([]);
  const [surveyId, setSurveyId] = useState(params.get("id") || "");
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [personal, setPersonal] = useState(false);
  const { user } = useAuth();
  const [report, setReport] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    document.querySelector(".shell")?.classList.add("wide");
    apiFetch("/api/surveys").then((r) => r.json()).then((s) => {
      if (!Array.isArray(s)) return;
      setSurveys(s);
      setSurveyId((cur) => cur || s[0]?.id || "");
    }).catch(() => setError("Could not load surveys."));
    return () => document.querySelector(".shell")?.classList.remove("wide");
  }, []);

  useEffect(() => {
    if (!surveyId) return;
    setReport(null);
    apiFetch(`/api/surveys/${encodeURIComponent(surveyId)}/report${verifiedOnly ? "?status=verified" : ""}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((r) => (r.error ? setError(r.error) : (setError(""), setReport(r))))
      .catch(() => setError("Could not load the report."));
  }, [surveyId, verifiedOnly]);

  // Downloads need the login token, so fetch the file and save it from a blob.
  async function download(kind) {
    setError("");
    const qs = new URLSearchParams();
    if (verifiedOnly) qs.set("status", "verified");
    if (personal) qs.set("personal", "1");
    const res = await apiFetch(`/api/surveys/${encodeURIComponent(surveyId)}/export.${kind}?${qs}`);
    if (!res.ok) return setError((await res.json().catch(() => ({}))).error || "Export failed.");
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement("a");
    a.href = url;
    a.download = `${surveyId}-responses${personal ? "-with-personal-details" : ""}.${kind}`;
    a.click();
    URL.revokeObjectURL(url);
  }
  const t = report?.totals;

  return (
    <>
      <BackButton to="/" />
      <div className="topbar no-print">
        <Link href="/" className="logo">Bolo<span>Survey</span> <span className="crumb">· Reports</span></Link>
        <div className="row" style={{ flex: "none", gap: 8 }}>
          <button className="btn secondary small-btn" onClick={() => download("csv")}>⬇️ CSV</button>
          <button className="btn secondary small-btn" onClick={() => download("json")} title="Machine-readable export for other government systems">⬇️ JSON</button>
          <button className="btn small-btn" onClick={() => window.print()}>🖨️ Print</button>
        </div>
      </div>

      <div className="card filters no-print">
        <select value={surveyId} onChange={(e) => setSurveyId(e.target.value)}>
          {surveys.map((s) => <option key={s.id} value={s.id}>{pick(s.title, "en")}</option>)}
        </select>
        <label className="chk"><input type="checkbox" checked={verifiedOnly} onChange={(e) => setVerifiedOnly(e.target.checked)} /> Verified records only</label>
        {user?.role === "admin" && (
          <label className="chk" title="Adds household head, address and GPS. Logged in the audit log.">
            <input type="checkbox" checked={personal} onChange={(e) => setPersonal(e.target.checked)} /> Include personal details in export
          </label>
        )}
      </div>

      {error && <div className="error">{error}</div>}
      {report && (
        <>
          <div className="card">
            <h1 style={{ marginBottom: 4 }}>{pick(report.survey.title, "en")}</h1>
            <div className="muted small">{report.survey.description} · Report generated {new Date(report.generatedAt).toLocaleString("en-IN")}{verifiedOnly ? " · verified records only" : ""}</div>
          </div>
          <div className="stats">
            <Stat n={t.responses} l="Interviews" />
            <Stat n={t.verified} l="Verified" />
            <Stat n={t.pending} l="Waiting for verification" />
            <Stat n={t.flagged} l="Flagged" />
            <Stat n={t.assistMode ?? 0} l="Surveyor asked (knows the language)" />
            <Stat n={t.interpretMode ?? 0} l="App asked in resident’s language" />
            <Stat n={`${t.withGps} / ${t.responses}`} l="With GPS location" />
            <Stat n={`${t.withPhoto} / ${t.responses}`} l="With house photo" />
            <Stat n={Object.entries(t.byBlock || {}).map(([b, n]) => `${b} ${n}`).join(" · ") || "—"} l="Interviews per block" />
            <Stat n={t.selfMode} l="Resident alone" />
            <Stat n={Object.entries(t.byLanguage).map(([l, n]) => `${LANGS[l]?.native || l} ${n}`).join(" · ") || "—"} l="Languages used" />
          </div>
          {report.questions.map((q) => <QuestionSummary key={q.id} q={q} />)}
        </>
      )}
    </>
  );
}

export default function ReportsPage() {
  return (
    <Suspense fallback={<div className="card muted">Loading…</div>}>
      <Report />
    </Suspense>
  );
}
