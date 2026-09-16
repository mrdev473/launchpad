"use client";

import { useEffect, useState } from "react";
import { Tile } from "@/components/admin/ui";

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
    <Tile
      label={
        <span className="flex items-center gap-2">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-accent opacity-60" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-accent" />
          </span>
          Live now
        </span>
      }
      value={live}
      sub="on the site right now"
      tone="good"
    />
  );
}
