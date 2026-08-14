"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

/** Fires one pageview beacon per navigation (initial load + client-side
 *  route changes). Renders nothing. Admin visits are not counted. */
export function TrackBeacon() {
  const pathname = usePathname();

  useEffect(() => {
    if (!pathname || pathname.startsWith("/admin")) return;
    try {
      if (!navigator.sendBeacon?.("/api/track", "")) {
        fetch("/api/track", { method: "POST", keepalive: true }).catch(
          () => {}
        );
      }
    } catch {
      // Never let analytics break the page.
    }
  }, [pathname]);

  return null;
}
