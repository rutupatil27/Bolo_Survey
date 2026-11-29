"use client";

import Link from "next/link";

/**
 * "← Back" to the page one level up. A fixed parent (not browser history), so it
 * always lands somewhere sensible — even when the page was opened from a link.
 */
export default function BackButton({ to = "/", label = "Back" }) {
  return (
    <Link href={to} className="back-btn no-print" aria-label={`${label}`}>
      ← {label}
    </Link>
  );
}
