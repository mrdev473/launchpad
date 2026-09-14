/** Pure helpers to decode MemeLauncher logs (from getLogs or a receipt). No RPC, no DB. */

import { parseEventLogs, type Address, type Hex, type Log } from "viem";
import { memeLauncherAbi } from "./abi";

export const launcherEvents = memeLauncherAbi.filter((x) => x.type === "event");

function byAddress(logs: readonly Log[], addresses?: readonly Address[]): Log[] {
  if (!addresses || addresses.length === 0) return [...logs];
  const set = new Set(addresses.map((a) => a.toLowerCase()));
  return logs.filter((l) => set.has(l.address.toLowerCase()));
}

export function decodeLauncherLogs(logs: readonly Log[], launchers?: readonly Address[]) {
  return parseEventLogs({ abi: memeLauncherAbi, logs: byAddress(logs, launchers), strict: true });
}

export type LauncherLog = ReturnType<typeof decodeLauncherLogs>[number];
export type TokenCreatedLog = Extract<LauncherLog, { eventName: "TokenCreated" }>;
export type PoolCreatedLog = Extract<LauncherLog, { eventName: "PoolCreated" }>;
export type FeePaidLog = Extract<LauncherLog, { eventName: "FeePaid" }>;
export type PositionLockedLog = Extract<LauncherLog, { eventName: "PositionLocked" }>;
export type FirstBuyLog = Extract<LauncherLog, { eventName: "FirstBuy" }>;

export function sortLogs<T extends { blockNumber: bigint | null; logIndex: number | null }>(logs: readonly T[]): T[] {
  return [...logs].sort((a, b) => {
    const bn = (a.blockNumber ?? 0n) - (b.blockNumber ?? 0n);
    if (bn !== 0n) return bn < 0n ? -1 : 1;
    return (a.logIndex ?? 0) - (b.logIndex ?? 0);
  });
}

export interface TxLogGroup {
  txHash: Hex;
  blockNumber: bigint;
  blockHash: Hex | null;
  launcher: Address;
  tokenCreated: TokenCreatedLog[];
  poolCreated: PoolCreatedLog[];
  feePaid: FeePaidLog[];
  positionLocked: PositionLockedLog[];
  firstBuy: FirstBuyLog[];
}

/** Group decoded logs by transaction, preserving on-chain order. */
export function groupLogsByTx(logs: readonly LauncherLog[]): TxLogGroup[] {
  const groups = new Map<Hex, TxLogGroup>();
  for (const log of sortLogs(logs)) {
    if (!log.transactionHash || log.blockNumber == null) continue;
    let g = groups.get(log.transactionHash);
    if (!g) {
      g = { txHash: log.transactionHash, blockNumber: log.blockNumber, blockHash: log.blockHash, launcher: log.address, tokenCreated: [], poolCreated: [], feePaid: [], positionLocked: [], firstBuy: [] };
      groups.set(log.transactionHash, g);
    }
    if (log.eventName === "TokenCreated") g.tokenCreated.push(log);
    else if (log.eventName === "PoolCreated") g.poolCreated.push(log);
    else if (log.eventName === "FeePaid") g.feePaid.push(log);
    else if (log.eventName === "PositionLocked") g.positionLocked.push(log);
    else if (log.eventName === "FirstBuy") g.firstBuy.push(log);
  }
  return [...groups.values()];
}

/** A launch tx summarised: what the feed needs to know about the new coin. */
export interface LaunchSummary {
  token: Address;
  creator: Address;
  name: string;
  symbol: string;
  decimals: number;
  totalSupply: bigint;
  poolId: Hex | null;
  positionTokenId: bigint | null;
  fee: number | null;
  lockUnlockTime: bigint | null;
  lockContract: Address | null;
  creationFeeWei: bigint;
  firstBuyEthWei: bigint | null;
  firstBuyTokens: bigint | null;
}

export function summarizeLaunch(g: TxLogGroup): LaunchSummary | null {
  const created = g.tokenCreated[0];
  if (!created) return null;
  const token = created.args.token;
  const pool = g.poolCreated.find((p) => p.args.token.toLowerCase() === token.toLowerCase()) ?? null;
  const lock = g.positionLocked.find((p) => p.args.token.toLowerCase() === token.toLowerCase()) ?? null;
  const fb = g.firstBuy.find((p) => p.args.token.toLowerCase() === token.toLowerCase()) ?? null;
  const creationFeeWei = g.feePaid.filter((f) => f.args.kind === 0).reduce((s, f) => s + f.args.amount, 0n);
  return {
    token,
    creator: created.args.creator,
    name: created.args.name,
    symbol: created.args.symbol,
    decimals: created.args.decimals,
    totalSupply: created.args.totalSupply,
    poolId: pool?.args.poolId ?? null,
    positionTokenId: pool?.args.positionTokenId ?? null,
    fee: pool?.args.fee ?? null,
    lockUnlockTime: lock?.args.unlockTime ?? null,
    lockContract: lock?.args.lock ?? null,
    creationFeeWei,
    firstBuyEthWei: fb?.args.ethIn ?? null,
    firstBuyTokens: fb?.args.tokensOut ?? null,
  };
}
