/**
 * Live trades straight from the chain. Raydium's history API lags a minute
 * or more behind confirmation; the coin page needs trades the second they
 * land. We list the pool's recent signatures, parse only the ones we have
 * not seen, and read the token-balance deltas of the pool vaults:
 *   quote vault up → buy, token vault up → sell. Amounts are the vault deltas
 *   (plus the fee accounts on buys, so a 0.1 SOL buy reads 0.1, not 0.099).
 * Parsed results are cached per pool in the process so polling costs one
 * getSignaturesForAddress per call plus the new transactions only.
 */

import { Connection, PublicKey, type ParsedTransactionWithMeta } from "@solana/web3.js";
import type { TradeRow } from "@/lib/token-data";

interface PoolCache {
  trades: TradeRow[];
  seen: Set<string>;
  fetchedAt: number;
}

const cache = new Map<string, PoolCache>();
const MAX_KEEP = 200;
/** Do not hit the RPC more often than this per pool (many viewers poll). */
const MIN_INTERVAL_MS = 1_500;

export interface PoolIdentity {
  poolId: string;
  mint: string;
  quoteMint: string;
  /** Vault owner: the LaunchLab authority PDA. */
  authority: string;
  /** Wallet that signed the pool creation (our launcher); its first buy is shown as the creator's. */
  launcher?: string | null;
  creator: string;
}

function delta(tx: ParsedTransactionWithMeta, index: number): number {
  const pre = tx.meta?.preTokenBalances?.find((b) => b.accountIndex === index)?.uiTokenAmount.uiAmount ?? 0;
  const post = tx.meta?.postTokenBalances?.find((b) => b.accountIndex === index)?.uiTokenAmount.uiAmount ?? 0;
  return (post ?? 0) - (pre ?? 0);
}

/** Decode one transaction into a trade, or null when it is not a curve trade (pure). */
export function decodeTrade(tx: ParsedTransactionWithMeta, signature: string, p: PoolIdentity): TradeRow | null {
  if (!tx.meta || tx.meta.err) return null;
  const keys = tx.transaction.message.accountKeys;
  const balances = [...(tx.meta.postTokenBalances ?? []), ...(tx.meta.preTokenBalances ?? [])];
  const indices = [...new Set(balances.map((b) => b.accountIndex))];
  let vaultA = 0;
  let vaultB = 0;
  let feesB = 0;
  let traderA = 0;
  const signer = keys[0]?.pubkey.toBase58() ?? "";
  for (const i of indices) {
    const b = balances.find((x) => x.accountIndex === i)!;
    const d = delta(tx, i);
    if (b.owner === p.authority && b.mint === p.mint) vaultA += d;
    else if (b.owner === p.authority && b.mint === p.quoteMint) vaultB += d;
    else if (b.mint === p.mint && b.owner === signer) traderA += d;
    else if (b.mint === p.quoteMint && b.owner !== signer && d > 0) feesB += d;
  }
  if (vaultA === 0 && vaultB === 0) return null;
  const side: "buy" | "sell" = vaultB > 0 || traderA > 0 ? "buy" : "sell";
  // The trader's own token delta is exact even in the creation tx, where the
  // vault delta also carries the initial mint deposit.
  const amountA = traderA !== 0 ? Math.abs(traderA) : Math.abs(vaultA);
  const amountB = side === "buy" ? vaultB + feesB : Math.abs(vaultB);
  if (!(amountA > 0) || !(amountB > 0)) return null;
  // LaunchLab's pool creation logs "Instruction: InitializeV2" (or "Initialize"). Token-account
  // setup in a Jupiter route logs "InitializeAccount3" — that is not a creation.
  const created = (tx.meta.logMessages ?? []).some((l) => /Instruction: Initialize(V2)?$/.test(l.trim()));
  const owner = created || (p.launcher && signer === p.launcher) ? p.creator : signer;
  return { txid: signature, owner, blockTime: tx.blockTime ?? Math.floor(Date.now() / 1000), side, amountA, amountB };
}

/** Newest first. */
export async function fetchTradesRpc(connection: Connection, p: PoolIdentity, limit = 40): Promise<TradeRow[]> {
  const entry = cache.get(p.poolId) ?? { trades: [], seen: new Set<string>(), fetchedAt: 0 };
  if (Date.now() - entry.fetchedAt < MIN_INTERVAL_MS) return entry.trades.slice(0, limit);
  entry.fetchedAt = Date.now();
  cache.set(p.poolId, entry);

  const sigs = await connection.getSignaturesForAddress(new PublicKey(p.poolId), { limit: Math.min(limit, 50) }, "confirmed");
  const fresh = sigs.filter((s) => !s.err && !entry.seen.has(s.signature));
  if (fresh.length) {
    const txs = await connection.getParsedTransactions(fresh.map((s) => s.signature), { maxSupportedTransactionVersion: 0, commitment: "confirmed" });
    txs.forEach((tx, i) => {
      const sig = fresh[i].signature;
      if (!tx) return; // not visible yet; retry next poll
      entry.seen.add(sig);
      const t = decodeTrade(tx, sig, p);
      if (t) entry.trades.push(t);
    });
    entry.trades.sort((a, b) => b.blockTime - a.blockTime || (a.txid < b.txid ? 1 : -1));
    if (entry.trades.length > MAX_KEEP) entry.trades.length = MAX_KEEP;
  }
  return entry.trades.slice(0, limit);
}
