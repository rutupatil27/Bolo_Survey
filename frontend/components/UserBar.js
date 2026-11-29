"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ROLE_LABELS, logout, useAuth } from "../lib/auth";

/** A thin strip showing who is logged in, with log out. */
export default function UserBar() {
  const { user } = useAuth();
  const path = usePathname();
  if (!user || path === "/login" || path === "/setup") return null;
  return (
    <div className="userbar">
      <span>👤 <b>{user.name}</b> · {ROLE_LABELS[user.role]}{user.role !== "admin" && user.blocks?.length ? ` · ${user.blocks.join(", ")}` : ""}</span>
      <span className="userbar-actions">
        <Link href="/account" className="linkish">My account</Link>
        <button className="linkish" onClick={logout}>Log out</button>
      </span>
    </div>
  );
}
