"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { setSession } from "../../lib/auth";

function LoginForm() {
  const params = useSearchParams();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const out = await res.json();
      if (!res.ok) throw new Error(out.error);
      setSession(out.token, out.user);
      // Only go back to a path inside this app.
      const next = params.get("next");
      window.location.href = next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
    } catch (err) {
      setError(err.message || "Could not log in.");
      setBusy(false);
    }
  }

  return (
    <>
      <div className="topbar"><span className="logo">Bolo<span>Survey</span></span></div>
      <form className="card" onSubmit={submit}>
        <h1>Log in</h1>
        <p className="muted">Surveyors, supervisors and office staff log in with the account the admin gave them.</p>
        <label className="field"><span>Username</span><input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" autoCapitalize="none" required /></label>
        <label className="field"><span>Password</span><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required /></label>
        {params.get("expired") && !error && (
          <div className="note">🔒 Your session ended (time limit, no activity, or signed out from another device). Please log in again. Interviews saved on this phone are kept and will sync after you log in.</div>
        )}
        {error && <div className="error">{error}</div>}
        <button className="btn" disabled={busy} style={{ marginTop: 8 }}>{busy ? "Logging in…" : "Log in"}</button>
      </form>
    </>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginForm />
    </Suspense>
  );
}
