"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { TradeRow } from "@/lib/candles";
import type { TokenState } from "@/lib/token-data";

export type LiveTokenState = TokenState & { volume24hSol: number; volume24hUsd: number; trades24h: number };

interface CoinLive {
  trades: TradeRow[] | null;
  state: LiveTokenState | null;
  /** Bumps on every fresh batch of trades (chart + list react to it). */
  tradesVersion: number;
  connected: boolean;
}

const Ctx = createContext<CoinLive | null>(null);

/**
 * One server-sent-events connection per open coin page. Everything live on
 * the page (trades, chart, stat pills, trade box) reads from here instead of
 * polling. Falls back to slow polling if the stream cannot connect.
 */
export function CoinLiveProvider({ mint, initialTrades, initialState, children }: { mint: string; initialTrades: TradeRow[]; initialState: LiveTokenState | null; children: ReactNode }) {
  const [trades, setTrades] = useState<TradeRow[] | null>(initialTrades);
  const [state, setState] = useState<LiveTokenState | null>(initialState);
  const [tradesVersion, setTradesVersion] = useState(0);
  const [connected, setConnected] = useState(false);
  const failures = useRef(0);

  useEffect(() => {
    let es: EventSource | null = null;
    let poll: ReturnType<typeof setInterval> | null = null;
    let stopped = false;

    const applyTrades = (t: TradeRow[]) => {
      setTrades(t);
      setTradesVersion((v) => v + 1);
    };
    const startPolling = () => {
      if (poll) return;
      const load = async () => {
        try {
          const [a, b] = await Promise.all([fetch(`/api/tokens/${mint}/trades`, { cache: "no-store" }), fetch(`/api/tokens/${mint}/state`, { cache: "no-store" })]);
          if (a.ok) applyTrades(((await a.json()) as { trades: TradeRow[] }).trades);
          if (b.ok) setState((await b.json()) as LiveTokenState);
        } catch {
          /* keep last */
        }
      };
      load();
      poll = setInterval(load, 5_000);
    };
    const connect = () => {
      if (stopped) return;
      es = new EventSource(`/api/tokens/${mint}/stream`);
      es.onopen = () => {
        failures.current = 0;
        setConnected(true);
        if (poll) {
          clearInterval(poll);
          poll = null;
        }
      };
      es.onmessage = (m) => {
        try {
          const ev = JSON.parse(m.data) as { type: string; trades?: TradeRow[]; state?: LiveTokenState };
          if (ev.type === "trades" && ev.trades) applyTrades(ev.trades);
          else if (ev.type === "state" && ev.state) setState(ev.state);
        } catch {
          /* ignore */
        }
      };
      es.onerror = () => {
        setConnected(false);
        failures.current++;
        // EventSource retries on its own; after repeated failures also poll so the page never goes stale.
        if (failures.current >= 3) startPolling();
      };
    };
    connect();
    return () => {
      stopped = true;
      es?.close();
      if (poll) clearInterval(poll);
    };
  }, [mint]);

  return <Ctx.Provider value={{ trades, state, tradesVersion, connected }}>{children}</Ctx.Provider>;
}

export function useCoinLive(): CoinLive | null {
  return useContext(Ctx);
}
