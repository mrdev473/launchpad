/**
 * Bridge between the homepage "Current meta" cards and the token creator:
 * a CTA click dispatches a window event the mounted form listens for.
 */

export const META_PREFILL_EVENT = "coinblast:meta-prefill";

export interface MetaPrefill {
  /** Meta name, e.g. "AI agent animals". */
  meta: string;
  /** Suggested description seed for the form. */
  description: string;
}

export function requestMetaPrefill(detail: MetaPrefill): void {
  window.dispatchEvent(
    new CustomEvent<MetaPrefill>(META_PREFILL_EVENT, { detail })
  );
}
