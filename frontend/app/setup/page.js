"use client";

// First run only: create the administrator account. There is no default
// password anywhere — the person installing Bolo Survey chooses it here.

import { useEffect, useState } from "react";
import { setSession } from "../../lib/auth";

export default function SetupPage() {
  const [form, setForm] = useState({ name: "", username: "", password: "", confirm: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    fetch("/api/auth/status").then((r) => r.json()).then((s) => !s.needsSetup && setDone(true)).catch(() => {});
  }, []);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    if (form.password !== form.confirm) return setError("The two passwords don't match.");
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/auth/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: form.name, username: form.username, password: form.password }),
      });
      const out = await res.json();
      if (!res.ok) throw new Error(out.error);
      setSession(out.token, out.user);
      window.location.href = "/users";
    } catch (err) {
      setError(err.message || "Setup failed.");
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div className="card">
        <h1>Already set up</h1>
        <p><a href="/login">Go to log in →</a></p>
      </div>
    );
  }

  return (
    <>
      <div className="topbar"><span className="logo">Bolo<span>Survey</span></span></div>
      <form className="card" onSubmit={submit}>
        <h1>Welcome — create the admin account</h1>
        <p className="muted">This runs once. The admin builds surveys, adds supervisors and enumerators, assigns their blocks, and verifies records.</p>
        <label className="field"><span>Your name</span><input value={form.name} onChange={set("name")} required /></label>
        <label className="field"><span>Username</span><input value={form.username} onChange={set("username")} autoCapitalize="none" autoComplete="username" required /></label>
        <label className="field"><span>Password (8+ characters, letters and numbers)</span><input type="password" value={form.password} onChange={set("password")} autoComplete="new-password" required /></label>
        <label className="field"><span>Confirm password</span><input type="password" value={form.confirm} onChange={set("confirm")} autoComplete="new-password" required /></label>
        {error && <div className="error">{error}</div>}
        <button className="btn" disabled={busy} style={{ marginTop: 8 }}>{busy ? "Creating…" : "Create admin account"}</button>
      </form>
    </>
  );
}
