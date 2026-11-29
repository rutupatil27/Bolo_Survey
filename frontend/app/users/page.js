"use client";

// Admin: people (enumerators, supervisors, admins) and the blocks each one
// covers, data-retention settings, and the audit log of sensitive actions.

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ROLE_LABELS, apiFetch, useAuth } from "../../lib/auth";
import BackButton from "../../components/BackButton";

const emptyForm = { username: "", name: "", role: "enumerator", password: "", blocks: "" };

function UserRow({ u, me, onSaved }) {
  const [edit, setEdit] = useState(false);
  const [form, setForm] = useState({ name: u.name, role: u.role, blocks: u.blocks.join(", "), password: "" });
  const [error, setError] = useState("");

  async function save(patch) {
    setError("");
    const res = await apiFetch(`/api/users/${u.id}`, { method: "PATCH", body: JSON.stringify(patch) });
    const out = await res.json();
    if (!res.ok) return setError(out.error);
    setEdit(false);
    onSaved();
  }

  async function signOutAll() {
    if (!window.confirm(`Sign ${u.name} out on every device? They will have to log in again.`)) return;
    setError("");
    const res = await apiFetch(`/api/users/${u.id}/logout-all`, { method: "POST" });
    const out = await res.json();
    if (!res.ok) return setError(out.error);
    onSaved();
  }

  return (
    <tr>
      <td data-label="Name" className="cell-title"><b>{u.name}</b><div className="muted small">@{u.username}{u.id === me?.id ? " (you)" : ""}</div></td>
      <td data-label="Role">
        {edit ? (
          <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
            {Object.entries(ROLE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        ) : ROLE_LABELS[u.role]}
      </td>
      <td data-label="Blocks">
        {edit ? (
          <input value={form.blocks} onChange={(e) => setForm({ ...form, blocks: e.target.value })} placeholder="W1, W2" />
        ) : u.role === "admin" ? <span className="muted">all</span> : u.blocks.join(", ") || <span className="tag">none</span>}
      </td>
      <td data-label="Status">
        {u.active ? <span className="tag ok">active</span> : <span className="tag">off</span>}
        <div className="muted small">{u.sessions ? `💻 ${u.sessions} device${u.sessions > 1 ? "s" : ""} logged in` : "not logged in"}</div>
      </td>
      <td className="cell-action">
        {edit ? (
          <>
            <input type="password" placeholder="New password (optional)" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} autoComplete="new-password" />
            <div className="row" style={{ marginTop: 6 }}>
              <button className="btn small-btn" onClick={() => save({ name: form.name, role: form.role, blocks: form.blocks, ...(form.password ? { password: form.password } : {}) })}>Save</button>
              <button className="btn ghost small-btn" onClick={() => setEdit(false)}>Cancel</button>
            </div>
          </>
        ) : (
          <div className="row">
            <button className="btn secondary small-btn" onClick={() => setEdit(true)}>Edit</button>
            <button className="btn ghost small-btn" onClick={() => save({ active: !u.active })}>{u.active ? "Deactivate" : "Activate"}</button>
            {u.sessions > 0 && <button className="btn ghost small-btn" onClick={signOutAll} title="Lost phone, or the person left: end every login of this person">🚪 Sign out everywhere</button>}
          </div>
        )}
        {error && <div className="error small">{error}</div>}
      </td>
    </tr>
  );
}

export default function UsersPage() {
  const { user: me } = useAuth();
  const [users, setUsers] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [retention, setRetention] = useState(0);
  const [audit, setAudit] = useState([]);

  const load = useCallback(async () => {
    const [u, p, a] = await Promise.all([
      apiFetch("/api/users").then((r) => r.json()),
      apiFetch("/api/privacy").then((r) => r.json()),
      apiFetch("/api/audit").then((r) => r.json()),
    ]);
    if (Array.isArray(u)) setUsers(u);
    else setError(u.error);
    if (p && typeof p.retentionDays === "number") setRetention(p.retentionDays);
    if (Array.isArray(a)) setAudit(a);
  }, []);

  useEffect(() => {
    document.querySelector(".shell")?.classList.add("wide");
    load();
    return () => document.querySelector(".shell")?.classList.remove("wide");
  }, [load]);

  async function addUser(e) {
    e.preventDefault();
    setError("");
    setNotice("");
    const res = await apiFetch("/api/users", { method: "POST", body: JSON.stringify(form) });
    const out = await res.json();
    if (!res.ok) return setError(out.error);
    setNotice(`Added ${out.name} (@${out.username}). Give them their username and password.`);
    setForm(emptyForm);
    load();
  }

  async function saveRetention() {
    setNotice("");
    const res = await apiFetch("/api/privacy", { method: "PUT", body: JSON.stringify({ retentionDays: Number(retention) }) });
    const out = await res.json();
    if (!res.ok) return setError(out.error);
    setNotice(out.retentionDays ? `Personal details of verified records will be wiped after ${out.retentionDays} days.` : "Personal details are kept (no automatic wipe).");
    load();
  }

  async function purgeNow() {
    if (!retention) return setError("Set a number of days first.");
    if (!window.confirm(`Permanently wipe names, addresses, GPS, photos and consent of VERIFIED records older than ${retention} days? Answers are kept. This cannot be undone.`)) return;
    const res = await apiFetch("/api/privacy/purge", { method: "POST", body: JSON.stringify({ olderThanDays: Number(retention) }) });
    const out = await res.json();
    if (!res.ok) return setError(out.error);
    setNotice(`Wiped personal details from ${out.purged} record(s).`);
    load();
  }

  if (me && me.role !== "admin") return <div className="card">Only the admin can manage people. <Link href="/">Home</Link></div>;

  return (
    <>
      <BackButton to="/" />
      <div className="topbar">
        <Link href="/" className="logo">Bolo<span>Survey</span> <span className="crumb">· People &amp; privacy</span></Link>
      </div>
      {error && <div className="error">{error}</div>}
      {notice && <div className="note">{notice}</div>}

      <form className="card" onSubmit={addUser}>
        <h2>Add a person</h2>
        <div className="row">
          <label className="field"><span>Name</span><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></label>
          <label className="field"><span>Username</span><input value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} autoCapitalize="none" required /></label>
        </div>
        <div className="row">
          <label className="field"><span>Role</span>
            <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
              {Object.entries(ROLE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label className="field"><span>Assigned blocks / wards / villages</span><input value={form.blocks} onChange={(e) => setForm({ ...form, blocks: e.target.value })} placeholder="e.g. W1, W2, Rampur" /></label>
          <label className="field"><span>Password</span><input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} autoComplete="new-password" required /></label>
        </div>
        <p className="muted small">Enumerators can only interview in their blocks and see only their own records. Supervisors verify and see reports for their blocks.</p>
        <button className="btn">➕ Add person</button>
      </form>

      <div className="card">
        <h2>People</h2>
        <div className="table-wrap">
          <table className="stack">
            <thead><tr><th>Name</th><th>Role</th><th>Blocks</th><th>Status</th><th /></tr></thead>
            <tbody>{users.map((u) => <UserRow key={u.id} u={u} me={me} onSaved={load} />)}</tbody>
          </table>
        </div>
      </div>

      <div className="card">
        <h2>🔒 Privacy: data retention</h2>
        <p className="muted small">Names, addresses, GPS, house photos and consent are encrypted in the database. After a record is verified, keep these personal details for:</p>
        <div className="inline">
          <input type="number" min="0" max="3650" value={retention} onChange={(e) => setRetention(e.target.value)} style={{ maxWidth: 140 }} />
          <span>days (0 = keep)</span>
          <button className="btn secondary small-btn" onClick={saveRetention}>Save</button>
          <button className="btn ghost small-btn" onClick={purgeNow}>Wipe now</button>
        </div>
        <p className="muted small">Answers and block are kept, so reports still work. Wiping runs automatically every day.</p>
      </div>

      <div className="card">
        <h2>📜 Audit log</h2>
        <div className="table-wrap">
          <table className="stack">
            <thead><tr><th>When</th><th>Who</th><th>Action</th><th>Details</th></tr></thead>
            <tbody>
              {audit.slice(0, 100).map((a) => (
                <tr key={a.id}>
                  <td className="small" data-label="When">{a.at}</td>
                  <td data-label="Who">{a.username || "system"}</td>
                  <td data-label="Action"><code>{a.action}</code></td>
                  <td className="small muted" data-label="Details">{a.detail ? JSON.stringify(a.detail) : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
