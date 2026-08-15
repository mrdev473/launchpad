"use client";

import { useEffect, useState } from "react";

/** "Live now" stat tile — seeded server-side, then re-polled every 15s so
 *  the number stays current while the dashboard is open. */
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
    <div className="rounded-xl border border-white/10 bg-white/[0.03] p-5">
      <p className="flex items-center gap-2 text-xs text-zinc-500">
        <span className="relative flex h-2 w-2">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-accent opacity-60" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-accent" />
        </span>
        Live now
      </p>
      <p className="mt-1 text-2xl font-bold tabular-nums text-accent">{live}</p>
      <p className="mt-0.5 text-xs text-zinc-600">on the site right now</p>
    </div>
  );
}
