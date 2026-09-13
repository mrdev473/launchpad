/**
 * Launchpad rollout gate. While the curve launchpad is being built on
 * mainnet it is only shown to allow-listed wallets (the founder's), so the
 * public site keeps behaving exactly as before.
 *
 *   NEXT_PUBLIC_LAUNCHPAD_ENABLED=1
 *   NEXT_PUBLIC_LAUNCHPAD_ALLOWLIST=<pubkey>,<pubkey>   (empty = everyone)
 */

const ENABLED = process.env.NEXT_PUBLIC_LAUNCHPAD_ENABLED === "1";
const ALLOWLIST = (process.env.NEXT_PUBLIC_LAUNCHPAD_ALLOWLIST ?? "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const PREVIEW_KEY = "coinblast:launchpad-preview";

export function launchpadEnabled(): boolean {
  return ENABLED;
}

/**
 * Browser-level preview switch: opening any page with `?launchpad=1` (or
 * `?launchpad=0` to turn it off) remembers the choice in localStorage, so the
 * founder can use any of their wallets without touching the allowlist.
 */
export function syncLaunchpadPreviewFromUrl(): void {
  if (typeof window === "undefined") return;
  try {
    const v = new URLSearchParams(window.location.search).get("launchpad");
    if (v === "1") localStorage.setItem(PREVIEW_KEY, "1");
    if (v === "0") localStorage.removeItem(PREVIEW_KEY);
  } catch {
    /* storage blocked — ignore */
  }
}

export function launchpadPreviewEnabled(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return localStorage.getItem(PREVIEW_KEY) === "1";
  } catch {
    return false;
  }
}

/** True when the launchpad UI should be shown to this wallet. */
export function launchpadEnabledFor(wallet: string | null | undefined): boolean {
  if (!ENABLED) return false;
  if (ALLOWLIST.length === 0) return true;
  if (!!wallet && ALLOWLIST.includes(wallet)) return true;
  return launchpadPreviewEnabled();
}
