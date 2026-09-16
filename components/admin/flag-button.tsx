"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

/** Hide a coin from the public site, or show it again. */
export function FlagButton({ mint, flagged, size = "sm" }: { mint: string; flagged: boolean; size?: "sm" | "md" }) {
  const [busy, setBusy] = useState(false);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  const toggle = async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/admin/tokens/flag", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mint, flagged: !flagged }),
      });
      if (res.ok) startTransition(() => router.refresh());
    } finally {
      setBusy(false);
    }
  };

  const cls = size === "md" ? "btn-secondary h-9 px-4 text-xs" : "chip !px-2 !py-0.5 text-[10px]";
  return (
    <button type="button" disabled={busy || pending} onClick={toggle} className={`${cls} disabled:opacity-50`}>
      {flagged ? (size === "md" ? "Show on the site" : "Show") : size === "md" ? "Hide from the site" : "Hide"}
    </button>
  );
}
