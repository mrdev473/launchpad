"use client";

import { useEffect, useState } from "react";

/** Compact live-visitor pill for the admin header — seeded server-side,
 *  then re-polled every 15s while the dashboard is open. */
export function LiveTile({ initial }: { initial: number }) {
  const [live, setLive] = useState(initial);

  useEffect(() => {
    const id = setInterval(async () => {
      try {
        const res = await fetch("/api/admin/live", { cache: "no-store" });
        if (res.ok) setLive((await res.json()).live);
      } catch {
        // Keep showing the last known count.
      }
    }, 15_000);
    return () => clearInterval(id);
  }, []);

  return (
    <span className="inline-flex items-center gap-2 rounded-lg border border-accent/25 bg-[#141c19] px-3 py-1.5 text-xs font-medium text-zinc-200">
      <span className="relative flex size-2">
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-accent opacity-65" />
        <span className="relative inline-flex size-2 rounded-full bg-accent" />
      </span>
      <span className="font-mono font-bold tabular-nums text-accent">
        {live}
      </span>
      <span className="text-zinc-400">live now</span>
    </span>
  );
}
