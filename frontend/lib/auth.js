"use client";

// Login state for the browser. The session token is kept in localStorage so a
// field worker's phone stays logged in between houses (sessions expire on the
// server after 12 hours, or after a few idle hours). Every API call goes through apiFetch, which adds the
// token and sends the user to /login when the session has ended.

import { createContext, useCallback, useContext, useEffect, useState } from "react";

const TOKEN_KEY = "bolo-token";
const USER_KEY = "bolo-user";

const read = (k) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};

export const getToken = () => read(TOKEN_KEY);
export function getUser() {
  try {
    return JSON.parse(read(USER_KEY) || "null");
  } catch {
    return null;
  }
}

export function setSession(token, user) {
  try {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  } catch {}
  window.dispatchEvent(new Event("bolo-auth-changed"));
}

export function clearSession() {
  try {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  } catch {}
  window.dispatchEvent(new Event("bolo-auth-changed"));
}

const PUBLIC_PATHS = ["/login", "/setup"];
// Auth calls whose 401 means "wrong input", not "your session ended".
const AUTH_INPUT_PATHS = ["/api/auth/login", "/api/auth/setup", "/api/auth/status", "/api/auth/logout", "/api/auth/password"];

/** The server ended this session (expired, idle, or signed out from another device). */
export function sessionEnded() {
  clearSession();
  if (typeof window !== "undefined" && !PUBLIC_PATHS.includes(window.location.pathname)) {
    window.location.href = `/login?expired=1&next=${encodeURIComponent(window.location.pathname + window.location.search)}`;
  }
}

/** fetch() for our API: adds the login token; a 401 ends the session. */
export async function apiFetch(path, init = {}) {
  const token = getToken();
  const headers = new Headers(init.headers || {});
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const res = await fetch(path, { ...init, headers });
  if (res.status === 401 && !AUTH_INPUT_PATHS.some((p) => String(path).startsWith(p))) sessionEnded();
  return res;
}

export async function logout() {
  try {
    await apiFetch("/api/auth/logout", { method: "POST" });
  } catch {}
  clearSession();
  window.location.href = "/login";
}

export const ROLE_LABELS = { admin: "Admin", supervisor: "Supervisor", enumerator: "Enumerator" };

// What each role may open (the server enforces the same rules).
export const can = {
  buildSurveys: (u) => u?.role === "admin",
  verify: (u) => u?.role === "admin" || u?.role === "supervisor",
  reports: (u) => u?.role === "admin" || u?.role === "supervisor",
  manageUsers: (u) => u?.role === "admin",
  interview: (u) => !!u,
};

const AuthContext = createContext({ user: null, ready: false, refresh: () => {} });
export const useAuth = () => useContext(AuthContext);

/**
 * Wraps the app: first run -> /setup, not logged in -> /login, otherwise
 * refreshes the user (role, blocks) from the server.
 */
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);

  const refresh = useCallback(async () => {
    const path = window.location.pathname;
    const isPublic = PUBLIC_PATHS.includes(path);
    try {
      if (!getToken()) {
        const status = await fetch("/api/auth/status").then((r) => r.json());
        if (status.needsSetup && path !== "/setup") window.location.replace("/setup");
        else if (!status.needsSetup && !isPublic) window.location.replace(`/login?next=${encodeURIComponent(path + window.location.search)}`);
        setUser(null);
        setReady(true);
        return;
      }
      const res = await apiFetch("/api/auth/me");
      if (res.ok) {
        const me = await res.json();
        setSession(getToken(), me);
        setUser(me);
      }
    } catch {
      // Offline: trust the last known user so field work can continue.
      setUser(getUser());
    }
    setReady(true);
  }, []);

  useEffect(() => {
    setUser(getUser());
    refresh();
    const sync = () => setUser(getUser());
    window.addEventListener("bolo-auth-changed", sync);
    return () => window.removeEventListener("bolo-auth-changed", sync);
  }, [refresh]);

  return <AuthContext.Provider value={{ user, ready, refresh }}>{children}</AuthContext.Provider>;
}
