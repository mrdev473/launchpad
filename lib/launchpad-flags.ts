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

export function launchpadEnabled(): boolean {
  return ENABLED;
}

/** True when the launchpad UI should be shown to this wallet. */
export function launchpadEnabledFor(wallet: string | null | undefined): boolean {
  if (!ENABLED) return false;
  if (ALLOWLIST.length === 0) return true;
  return !!wallet && ALLOWLIST.includes(wallet);
}
