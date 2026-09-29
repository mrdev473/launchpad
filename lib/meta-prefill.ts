/**
 * Bridge between the "Current meta" cards on the Explore page and the token
 * creator on the homepage: a CTA click stashes the prefill in sessionStorage
 * before navigating to /#create, where TokenCreator consumes it on mount.
 */

const META_PREFILL_KEY = "coinblast:meta-prefill:v1";

export interface MetaPrefill {
  /** Meta name, e.g. "AI agent animals". */
  meta: string;
  /** Suggested description seed for the form. */
  description: string;
}

export function requestMetaPrefill(detail: MetaPrefill): void {
  try {
    sessionStorage.setItem(META_PREFILL_KEY, JSON.stringify(detail));
  } catch {
    /* prefill is best-effort */
  }
}

/** Read and clear the pending prefill, if any. */
export function consumeMetaPrefill(): MetaPrefill | null {
  try {
    const raw = sessionStorage.getItem(META_PREFILL_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(META_PREFILL_KEY);
    const detail = JSON.parse(raw) as MetaPrefill;
    return detail?.meta ? detail : null;
  } catch {
    return null;
  }
}
