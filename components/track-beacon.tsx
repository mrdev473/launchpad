"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

function send(body: string) {
  try {
    if (!navigator.sendBeacon?.("/api/track", body)) {
      fetch("/api/track", { method: "POST", body, keepalive: true }).catch(
        () => {}
      );
    }
  } catch {
    // Never let analytics break the page.
  }
}

/** Fires one pageview beacon per navigation (initial load + client-side
 *  route changes) plus a 30s presence heartbeat while the tab is visible,
 *  which powers the admin "Live now" tile. Renders nothing. Admin visits
 *  are not counted. */
export function TrackBeacon() {
  const pathname = usePathname();
  const onAdmin = !pathname || pathname.startsWith("/admin");

  useEffect(() => {
    if (!onAdmin) send("");
  }, [pathname, onAdmin]);

  useEffect(() => {
    if (onAdmin) return;
    const id = setInterval(() => {
      if (document.visibilityState === "visible") send("ping");
    }, 30_000);
    return () => clearInterval(id);
  }, [onAdmin]);

  return null;
}
