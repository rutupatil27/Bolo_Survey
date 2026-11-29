"use client";

// My account: who I am, change my password, and the devices where I am logged in
// (sign out one device, or every other device — e.g. after losing a phone).

import { useCallback, useEffect, useState } from "react";
import { ROLE_LABELS, apiFetch, logout, setSession, useAuth } from "../../lib/auth";
import BackButton from "../../components/BackButton";

// "Chrome on Android phone" from a browser's user-agent string.
function deviceName(ua = "") {
  if (!ua) return "Unknown device";
  const browser = /Edg\//.test(ua) ? "Edge" : /OPR\/|Opera/.test(ua) ? "Opera" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const os = /Android/.test(ua) ? (/Mobile/.test(ua) ? "Android phone" : "Android tablet")
    : /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad"
    : /Windows/.test(ua) ? "Windows PC" : /Mac OS X|Macintosh/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "device";
  return `${browser} on ${os}`;
}

// SQLite times are UTC "YYYY-MM-DD HH:MM:SS".
const when = (t) => (t ? new Date(t.replace(" ", "T") + "Z").toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—");

export default function AccountPage() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [pw, setPw] = useState({ current: "", next: "", again: "" });
  const [pwMsg, setPwMsg] = useState({ ok: "", error: "" });

  const load = useCallback(async () => {
    setError("");
    try {
      const res = await apiFetch("/api/auth/sessions", { cache: "no-store" });
      const out = await res.json();
      if (!res.ok) return setError(out.error || "Could not load sessions.");
      setData(out);
    } catch {
      setError("You are offline. Sessions can be seen when the network is back.");
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  async function endOne(s) {
    if (!window.confirm(`Sign out ${deviceName(s.userAgent)}?`)) return;
    const res = await apiFetch(`/api/auth/sessions/${s.id}`, { method: "DELETE" });
    const out = await res.json();
    if (!res.ok) return setError(out.error);
    setNote(`Signed out ${deviceName(s.userAgent)}.`);
    load();
  }

  async function endOthers() {
    if (!window.confirm("Sign out every other device? Only this device stays logged in.")) return;
    const res = await apiFetch("/api/auth/logout-others", { method: "POST" });
    const out = await res.json();
    if (!res.ok) return setError(out.error);
    setNote(out.ended ? `Signed out ${out.ended} other device${out.ended > 1 ? "s" : ""}.` : "No other devices were logged in.");
    load();
  }

  async function changePassword(e) {
    e.preventDefault();
    setPwMsg({ ok: "", error: "" });
    if (pw.next !== pw.again) return setPwMsg({ ok: "", error: "The two new passwords are not the same." });
    const res = await apiFetch("/api/auth/password", { method: "POST", body: JSON.stringify({ current: pw.current, next: pw.next }) });
    const out = await res.json();
    if (!res.ok) return setPwMsg({ ok: "", error: out.error || "Could not change the password." });
    // The server signs out every device on a password change and gives this one a new session.
    setSession(out.token, user);
    setPw({ current: "", next: "", again: "" });
    setPwMsg({ ok: "Password changed. All other devices have been signed out.", error: "" });
    load();
  }

  const sessions = data?.sessions || [];
  const others = sessions.filter((s) => !s.current).length;

  return (
    <>
      <BackButton to="/" />
      <div className="topbar"><span className="logo">Bolo<span>Survey</span> <span className="crumb">· My account</span></span></div>

      {user && (
        <div className="card">
          <h1 style={{ marginBottom: 4 }}>{user.name}</h1>
          <div className="muted">@{user.username} · {ROLE_LABELS[user.role]}{user.role !== "admin" && user.blocks?.length ? ` · blocks ${user.blocks.join(", ")}` : ""}</div>
        </div>
      )}

      <div className="card">
        <h2>Where you are logged in</h2>
        {data && (
          <p className="muted small">
            For safety, a login ends after {data.rules.hours} hours, or after {data.rules.idleHours} hours without use. You can be logged in on up to 5 devices; logging in on a 6th signs out the oldest.
          </p>
        )}
        {error && <div className="error">{error}</div>}
        {note && <div className="note">{note}</div>}
        {!data && !error && <div className="muted">Loading…</div>}
        {sessions.length > 0 && (
          <table className="stack">
            <thead><tr><th>Device</th><th>Logged in</th><th>Last active</th><th>Ends</th><th /></tr></thead>
            <tbody>
              {sessions.map((s) => (
                <tr key={s.id}>
                  <td data-label="Device" className="cell-title">
                    <b>{deviceName(s.userAgent)}</b> {s.current && <span className="tag ok">this device</span>}
                    {s.ip && <div className="muted small">IP {s.ip}</div>}
                  </td>
                  <td data-label="Logged in" className="small">{when(s.createdAt)}</td>
                  <td data-label="Last active" className="small">{when(s.lastSeenAt)}</td>
                  <td data-label="Ends" className="small">{when(s.expiresAt)}</td>
                  <td className="cell-action">
                    {s.current ? (
                      <button className="btn ghost small-btn" onClick={logout}>Log out</button>
                    ) : (
                      <button className="btn ghost small-btn" onClick={() => endOne(s)}>Sign out</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {others > 0 && (
          <button className="btn secondary" style={{ marginTop: 12 }} onClick={endOthers}>🚪 Sign out all other devices ({others})</button>
        )}
        <p className="muted small" style={{ marginTop: 10 }}>Lost a phone? Sign it out here, then change your password.</p>
      </div>

      <form className="card" onSubmit={changePassword}>
        <h2>Change password</h2>
        <label className="field"><span>Current password</span><input type="password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} autoComplete="current-password" required /></label>
        <label className="field"><span>New password</span><input type="password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} autoComplete="new-password" required /></label>
        <label className="field"><span>New password again</span><input type="password" value={pw.again} onChange={(e) => setPw({ ...pw, again: e.target.value })} autoComplete="new-password" required /></label>
        {pwMsg.error && <div className="error">{pwMsg.error}</div>}
        {pwMsg.ok && <div className="note">✅ {pwMsg.ok}</div>}
        <button className="btn" style={{ marginTop: 8 }}>Change password</button>
      </form>
    </>
  );
}
