"use client";

import { useEffect, useState } from "react";

/**
 * Registers the service worker (production builds only — in `next dev` it
 * would cache stale code) and offers an "Install app" button where the
 * browser supports it (Chrome / Android).
 */
export default function PwaSetup() {
  const [installEvent, setInstallEvent] = useState(null);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    if (process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    } else {
      // Clean up a worker left over from a production run on the same address.
      navigator.serviceWorker.getRegistrations().then((rs) => rs.forEach((r) => r.unregister()));
    }
    const onPrompt = (e) => {
      e.preventDefault();
      setInstallEvent(e);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", () => setInstallEvent(null));
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  if (!installEvent) return null;
  return (
    <button
      className="install-btn"
      onClick={async () => {
        installEvent.prompt();
        await installEvent.userChoice.catch(() => {});
        setInstallEvent(null);
      }}
    >
      📲 Install app
    </button>
  );
}
