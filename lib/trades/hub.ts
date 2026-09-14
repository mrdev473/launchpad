/**
 * One live loop per coin, shared by every viewer on this server instance.
 *
 * The first subscriber starts the loop; it reads the chain (new trades every
 * 1.5 s, pool state every 3 s, 24 h volume every 30 s) and pushes deltas to
 * every open stream. The last subscriber leaving stops it. So 1 or 100
 * viewers cost the same chain reads, and the browsers do no polling at all.
 */

import type { Launch } from "@/lib/launches";
import type { TradeRow } from "@/lib/candles";
import { fetch24hVolumeSol, getTokenState, type TokenState } from "@/lib/token-data";
import { getLiveTrades } from "@/lib/trades/live";

export type LiveState = TokenState & { volume24hSol: number; volume24hUsd: number; trades24h: number };
export type CoinEvent = { type: "trades"; trades: TradeRow[] } | { type: "state"; state: LiveState } | { type: "ping" };

type Listener = (e: CoinEvent) => void;

interface Hub {
  listeners: Set<Listener>;
  trades: TradeRow[];
  state: LiveState | null;
  timer: ReturnType<typeof setInterval> | null;
  tick: number;
  vol: { volumeSol: number; trades: number };
  running: boolean;
}

const hubs = new Map<string, Hub>();
const TRADES_MS = 1_500;

async function step(launch: Launch, hub: Hub) {
  if (hub.running) return;
  hub.running = true;
  try {
    hub.tick++;
    const trades = await getLiveTrades(launch, 50).catch(() => null);
    if (trades) {
      const known = new Set(hub.trades.map((t) => t.txid));
      const fresh = trades.filter((t) => !known.has(t.txid));
      if (fresh.length || hub.trades.length === 0) {
        hub.trades = trades;
        const ev: CoinEvent = { type: "trades", trades };
        hub.listeners.forEach((l) => l(ev));
      }
    }
    if (hub.tick % 2 === 0 && launch.poolId) {
      if (hub.tick % 20 === 0 || hub.tick === 2) hub.vol = await fetch24hVolumeSol(launch.poolId).catch(() => hub.vol);
      const state = await getTokenState(launch.network, launch.poolId).catch(() => null);
      if (state) {
        hub.state = { ...state, volume24hSol: hub.vol.volumeSol, volume24hUsd: hub.vol.volumeSol * state.quoteUsd, trades24h: hub.vol.trades };
        const ev: CoinEvent = { type: "state", state: hub.state };
        hub.listeners.forEach((l) => l(ev));
      }
    }
  } finally {
    hub.running = false;
  }
}

/** Subscribe to a coin's live events; returns an unsubscribe function. The current snapshot is sent first. */
export function subscribe(launch: Launch, listener: Listener): () => void {
  const existing = hubs.get(launch.mint);
  const hub: Hub = existing ?? { listeners: new Set(), trades: [], state: null, timer: null, tick: 0, vol: { volumeSol: 0, trades: 0 }, running: false };
  if (!existing) hubs.set(launch.mint, hub);
  hub.listeners.add(listener);
  if (hub.trades.length) listener({ type: "trades", trades: hub.trades });
  if (hub.state) listener({ type: "state", state: hub.state });
  if (!hub.timer) {
    void step(launch, hub);
    hub.timer = setInterval(() => void step(launch, hub), TRADES_MS);
  }
  return () => {
    hub.listeners.delete(listener);
    if (hub.listeners.size === 0 && hub.timer) {
      clearInterval(hub.timer);
      hub.timer = null;
    }
  };
}
