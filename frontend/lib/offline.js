"use client";

// Offline support for field work in villages with weak network.
//
//   * Surveys are cached on the phone, so an interview can start without network.
//   * A finished interview that can't be sent goes into an OUTBOX (IndexedDB) and
//     is uploaded automatically when the network returns. Each interview carries
//     a clientId, so a retry never creates a duplicate on the server.
//
// Voice note: Chrome's speech recognition needs internet. Offline, residents
// answer by tapping (yes/no, options) or the surveyor types; those answers are
// marked for the office to check.

import { useEffect, useState } from "react";
import { apiFetch } from "./auth";

// ---------- small cache (surveys) ----------

export function cacheSet(key, value) {
  try {
    localStorage.setItem(`bolo-cache:${key}`, JSON.stringify(value));
  } catch {}
}
export function cacheGet(key) {
  try {
    return JSON.parse(localStorage.getItem(`bolo-cache:${key}`) || "null");
  } catch {
    return null;
  }
}

/** True for "no network" failures (as opposed to the server saying no). */
export const isNetworkError = (e) => e instanceof TypeError || e?.name === "TypeError" || e?.message === "offline";

/** GET JSON from the API; on network failure fall back to the last cached copy. */
export async function getWithCache(path, key) {
  try {
    if (typeof navigator !== "undefined" && navigator.onLine === false) throw new Error("offline");
    const res = await apiFetch(path);
    const data = await res.json();
    if (!res.ok) throw Object.assign(new Error(data.error || "error"), { status: res.status });
    cacheSet(key, data);
    return { data, fromCache: false };
  } catch (e) {
    if (e.status) throw e;
    const cached = cacheGet(key);
    if (cached) return { data: cached, fromCache: true };
    throw e;
  }
}

export function newClientId() {
  try {
    return crypto.randomUUID().replace(/-/g, "");
  } catch {
    return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
  }
}

// ---------- outbox (IndexedDB, with localStorage fallback) ----------

const DB_NAME = "bolo-survey";
const STORE = "outbox";
const LS_KEY = "bolo-outbox";

function openDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new Error("no indexeddb"));
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "clientId" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function withStore(mode, fn) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const out = fn(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(out?.result ?? out);
    tx.onerror = () => reject(tx.error);
  });
}

const lsAll = () => {
  try {
    return JSON.parse(localStorage.getItem(LS_KEY) || "[]");
  } catch {
    return [];
  }
};
const lsWrite = (items) => {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(items));
  } catch {}
};

const changed = () => typeof window !== "undefined" && window.dispatchEvent(new Event("bolo-outbox-changed"));

export async function outboxAdd(item) {
  try {
    await withStore("readwrite", (s) => s.put(item));
  } catch {
    lsWrite([...lsAll().filter((x) => x.clientId !== item.clientId), item]);
  }
  changed();
}

export async function outboxAll() {
  try {
    const items = await withStore("readonly", (s) => s.getAll());
    return [...(items || []), ...lsAll()];
  } catch {
    return lsAll();
  }
}

async function outboxRemove(clientId) {
  try {
    await withStore("readwrite", (s) => s.delete(clientId));
  } catch {}
  lsWrite(lsAll().filter((x) => x.clientId !== clientId));
  changed();
}

/** POST one interview. Returns { id } on success; throws on failure. */
export async function sendInterview(body) {
  const res = await apiFetch("/api/responses", { method: "POST", body: JSON.stringify(body) });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(out.error || `HTTP ${res.status}`), { status: res.status });
  return out;
}

let syncing = false;

/**
 * Uploads everything waiting in the outbox. Stops at the first network failure
 * (still offline). A record the server refuses (e.g. block no longer assigned)
 * stays in the outbox with the reason, for the user to see.
 */
export async function syncOutbox() {
  if (syncing) return { sent: 0 };
  syncing = true;
  let sent = 0;
  try {
    for (const item of await outboxAll()) {
      try {
        await sendInterview(item.body);
        await outboxRemove(item.clientId);
        sent++;
      } catch (e) {
        if (!e.status || e.status === 401 || e.status >= 500) break; // offline, logged out or server down: retry later
        await outboxAdd({ ...item, error: e.message });
      }
    }
  } finally {
    syncing = false;
  }
  return { sent };
}

/** Online/offline state + number of interviews waiting to upload. */
export function useOfflineStatus() {
  const [online, setOnline] = useState(true);
  const [pending, setPending] = useState([]);

  useEffect(() => {
    const refresh = async () => setPending(await outboxAll());
    const goOnline = async () => {
      setOnline(true);
      await syncOutbox();
      refresh();
    };
    const goOffline = () => setOnline(false);
    setOnline(navigator.onLine !== false);
    refresh();
    syncOutbox().then(refresh);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    window.addEventListener("bolo-outbox-changed", refresh);
    const timer = setInterval(() => navigator.onLine !== false && syncOutbox().then(refresh), 60_000);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
      window.removeEventListener("bolo-outbox-changed", refresh);
      clearInterval(timer);
    };
  }, []);

  return { online, pending };
}
