"use client";

import { usePathname } from "next/navigation";
import { useAuth } from "../lib/auth";
import { syncOutbox, useOfflineStatus } from "../lib/offline";

/** Shows when the phone is offline and how many interviews wait to upload. */
export default function OfflineBar() {
  const { user } = useAuth();
  const path = usePathname();
  const { online, pending } = useOfflineStatus();
  if (!user || path === "/login" || path === "/setup") return null;
  const refused = pending.filter((p) => p.error);
  if (online && pending.length === 0) return null;
  return (
    <div className={`offline-bar ${online ? "sync" : ""}`} role="status">
      {online ? `⬆️ ${pending.length} interview(s) waiting to upload` : `📴 Offline — interviews are saved on this phone${pending.length ? ` (${pending.length} waiting)` : ""}`}
      {online && pending.length > 0 && (
        <button className="linkish" style={{ color: "#fff", marginLeft: 8 }} onClick={() => syncOutbox()}>Upload now</button>
      )}
      {refused.length > 0 && <div className="small">⚠️ {refused.length} refused by the server: {refused[0].error}</div>}
    </div>
  );
}
