/**
 * Client-side funnel event beacons for the /admin dashboard.
 * Kept intentionally tiny and fire-and-forget via /api/track so analytics
 * never slow down or break token launches.
 */

export const FUNNEL_EVENTS = [
  "step1_started",
  "quick_icon_used",
  "step2_reached",
  "step3_reached",
  "wallet_connect_click",
  "launch_clicked",
  "launch_insufficient_sol",
  "low_sol_rescue",
  "launch_declined",
  "launch_error",
  "launch_success",
  "copy_clicked",
] as const;

export type FunnelEvent = (typeof FUNNEL_EVENTS)[number];

const EVENT_SET = new Set<string>(FUNNEL_EVENTS);

export function isFunnelEvent(value: string): value is FunnelEvent {
  return EVENT_SET.has(value);
}

/**
 * Fires a funnel event beacon to /api/track.
 * When `oncePerSession` is true (default), each event fires at most once per
 * browser tab session so page edits or retries don't inflate funnel steps.
 */
export function trackFunnel(event: FunnelEvent, oncePerSession = true): void {
  if (typeof window === "undefined") return;
  if (window.location.pathname.startsWith("/admin")) return;
  try {
    if (oncePerSession) {
      const key = `cb:f:${event}`;
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    }
    const body = `event:${event}`;
    if (!navigator.sendBeacon?.("/api/track", body)) {
      fetch("/api/track", { method: "POST", body, keepalive: true }).catch(
        () => {}
      );
    }
  } catch {
    // Analytics must never interrupt the user.
  }
}
