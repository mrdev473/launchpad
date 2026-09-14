/**
 * Robinhood Chain (EVM, chain id 4663) — chain #2. Addresses verified in the
 * original launcher repo on 2026-09-03 against Robinhood and Uniswap docs.
 * Contract addresses come from env so a redeploy never needs a code change.
 */

import { robinhood as viemRobinhood } from "viem/chains";
import type { Address, Chain } from "viem";

export const ROBINHOOD_CHAIN_ID = 4663;
export const PUBLIC_RPC = "https://rpc.mainnet.chain.robinhood.com";

function addr(name: string, literal?: string): Address | undefined {
  const v = (literal && literal.length > 0 ? literal : undefined) ?? process.env[name];
  if (!v) return undefined;
  if (!/^0x[0-9a-fA-F]{40}$/.test(v)) throw new Error(`${name} is not a valid address`);
  return v as Address;
}

export interface EvmChainConfig {
  slug: "robinhood";
  chain: Chain;
  chainId: number;
  name: string;
  nativeSymbol: string;
  rpc: { browser: string; server: string; fallbacks: string[] };
  explorer: { url: string; apiUrl: string };
  poolManager: Address;
  positionManager: Address;
  stateView: Address;
  weth: Address;
  launcher?: { launcher: Address; feeConfig: Address; positionLock?: Address; deployBlock: bigint; legacyLaunchers: { launcher: Address; deployBlock: bigint }[] };
  /** Uniswap v4 hook used by launches — address(0) today (no platform cut); the seam for a future fee hook. */
  hooks: Address;
  uniswapAppSlug: string;
  dexscreenerSlug: string;
  geckoTerminalSlug: string;
  blockTimeMs: number;
}

const launcher = addr("NEXT_PUBLIC_LAUNCHER_ADDRESS_4663", process.env.NEXT_PUBLIC_LAUNCHER_ADDRESS_4663);
const feeConfig = addr("NEXT_PUBLIC_FEE_CONFIG_ADDRESS_4663", process.env.NEXT_PUBLIC_FEE_CONFIG_ADDRESS_4663);
const positionLock = addr("NEXT_PUBLIC_POSITION_LOCK_ADDRESS_4663", process.env.NEXT_PUBLIC_POSITION_LOCK_ADDRESS_4663);
const legacy = (process.env.LEGACY_LAUNCHERS_4663 ?? "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean)
  .map((entry) => {
    const [a, block] = entry.split("@");
    return { launcher: a as Address, deployBlock: BigInt(block ?? "0") };
  });

export const NATIVE_CURRENCY: Address = "0x0000000000000000000000000000000000000000";

export const robinhood: EvmChainConfig = {
  slug: "robinhood",
  chain: viemRobinhood,
  chainId: ROBINHOOD_CHAIN_ID,
  name: "Robinhood",
  nativeSymbol: "ETH",
  rpc: {
    browser: process.env.NEXT_PUBLIC_RPC_URL_4663 || PUBLIC_RPC,
    server: process.env.RPC_URL_4663_SERVER || process.env.NEXT_PUBLIC_RPC_URL_4663 || PUBLIC_RPC,
    fallbacks: (process.env.RPC_FALLBACK_URLS_4663 ?? PUBLIC_RPC).split(",").map((s) => s.trim()).filter(Boolean),
  },
  explorer: { url: "https://robinhoodchain.blockscout.com", apiUrl: "https://robinhoodchain.blockscout.com/api" },
  poolManager: "0x8366a39CC670B4001A1121B8F6A443A643e40951",
  positionManager: "0x58daec3116aae6D93017bAAea7749052E8a04fA7",
  stateView: "0xF3334192D15450CdD385c8B70e03f9A6bD9E673b",
  weth: "0x0Bd7D308f8E1639FAb988df18A8011f41EAcAD73",
  launcher:
    launcher && feeConfig
      ? { launcher, feeConfig, positionLock, deployBlock: BigInt(process.env.LAUNCHER_DEPLOY_BLOCK_4663 ?? "0"), legacyLaunchers: legacy }
      : undefined,
  hooks: NATIVE_CURRENCY,
  uniswapAppSlug: "robinhood",
  dexscreenerSlug: "robinhood",
  geckoTerminalSlug: "robinhood",
  blockTimeMs: 100,
};

export const EVM_LAUNCH_ENABLED = process.env.NEXT_PUBLIC_EVM_LAUNCH_ENABLED === "1" && Boolean(robinhood.launcher);

/** Every launcher address whose events we index (current first). */
export function launcherAddresses(): Address[] {
  const l = robinhood.launcher;
  if (!l) return [];
  return [l.launcher, ...l.legacyLaunchers.map((x) => x.launcher)];
}

// ── Links ────────────────────────────────────────────────────────────────
export const evmLinks = {
  address: (a: string) => `${robinhood.explorer.url}/address/${a}`,
  token: (a: string) => `${robinhood.explorer.url}/token/${a}`,
  tx: (h: string) => `${robinhood.explorer.url}/tx/${h}`,
  uniswapToken: (a: string) => `https://app.uniswap.org/explore/tokens/${robinhood.uniswapAppSlug}/${a.toLowerCase()}`,
  uniswapSwap: (a: string) => `https://app.uniswap.org/swap?chain=${robinhood.uniswapAppSlug}&inputCurrency=ETH&outputCurrency=${a.toLowerCase()}`,
  dexscreener: (a: string) => `https://dexscreener.com/${robinhood.dexscreenerSlug}/${a.toLowerCase()}`,
  geckoTerminalPool: (pair: string) => `https://www.geckoterminal.com/${robinhood.geckoTerminalSlug}/pools/${pair}`,
};

export function isEvmAddress(s: string): boolean {
  return /^0x[0-9a-fA-F]{40}$/.test(s);
}
