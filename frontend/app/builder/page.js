"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { LANGS, pick } from "../../lib/i18n";
import { apiFetch } from "../../lib/auth";
import BackButton from "../../components/BackButton";

export default function BuilderList() {
  const [surveys, setSurveys] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    document.querySelector(".shell")?.classList.add("wide");
    apiFetch("/api/surveys")
      .then((r) => r.json())
      .then((s) => (Array.isArray(s) ? setSurveys(s) : setError(s.error)))
      .catch(() => setError("Could not load surveys."));
    return () => document.querySelector(".shell")?.classList.remove("wide");
  }, []);

  return (
    <>
      <BackButton to="/" />
      <div className="topbar">
        <Link href="/" className="logo">Bolo<span>Survey</span> <span className="crumb">· Survey builder</span></Link>
        <Link href="/builder/edit" className="btn" style={{ width: "auto", padding: "10px 16px", fontSize: 15 }}>➕ New survey</Link>
      </div>
      {error && <div className="error">{error}</div>}
      {surveys?.map((s) => (
        <div className="card" key={s.id}>
          <div className="row" style={{ alignItems: "flex-start" }}>
            <div style={{ flex: 3 }}>
              <h2 style={{ marginBottom: 4 }}>{pick(s.title, "en")}</h2>
              <div className="muted small">{s.description}</div>
              <div className="small" style={{ marginTop: 8 }}>
                {s.questions.length} questions · {s.responseCount} responses · languages:{" "}
                {s.languages.length ? s.languages.map((l) => LANGS[l].native).join(", ") : "none complete"}
              </div>
            </div>
            <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 8 }}>
              <Link className="btn secondary" href={`/builder/edit?id=${encodeURIComponent(s.id)}`}>✏️ Edit</Link>
              <Link className="btn secondary" href={`/reports?id=${encodeURIComponent(s.id)}`}>📊 Report</Link>
            </div>
          </div>
        </div>
      ))}
      {surveys?.length === 0 && <div className="card muted">No surveys yet. Create the first one.</div>}
    </>
  );
}
