"use client";

import { useEffect, useState } from "react";
import type { TradeRow } from "@/lib/candles";
import { useCoinLive } from "./coin-live";
import { fmtNum, shortAddr } from "@/lib/format";
import { explorerUrl, type Network } from "@/lib/network";
import { timeAgo } from "@/lib/time-ago";

const LIMIT = 30;

/** The last buys and sells, polled every 6 s. New rows flash in at the top. */
export function RecentTrades({
  mint,
  symbol,
  quoteSymbol = "SOL",
  creator,
  network,
  initial,
}: {
  mint: string;
  symbol: string;
  quoteSymbol?: string;
  creator: string;
  network: Network;
  initial: TradeRow[];
}) {
  const live = useCoinLive();
  const [trades, setTrades] = useState<TradeRow[]>(initial.slice(0, LIMIT));
  const [fresh, setFresh] = useState<Set<string>>(new Set());

  // New batches arrive over the page's shared stream; flash the rows we have not seen.
  const incoming = live?.trades;
  useEffect(() => {
    if (!incoming) return;
    const t = setTimeout(() => {
      setTrades((prev) => {
        const known = new Set(prev.map((x) => x.txid));
        const added = incoming.filter((x) => !known.has(x.txid)).map((x) => x.txid);
        if (added.length && prev.length) {
          setFresh(new Set(added));
          setTimeout(() => setFresh(new Set()), 1500);
        }
        return incoming.slice(0, LIMIT);
      });
    }, 0);
    return () => clearTimeout(t);
  }, [incoming]);
  void mint;

  return (
    <div className="card overflow-hidden">
      <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3">
        <h2 className="text-sm font-semibold">Recent trades</h2>
        <span className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.15em] text-zinc-500">
          <span className="relative flex size-1.5">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-accent opacity-60" />
            <span className="relative inline-flex size-1.5 rounded-full bg-accent" />
          </span>
          live
        </span>
      </div>
      {trades.length === 0 ? (
        <p className="px-4 py-6 text-sm text-zinc-600">No trades yet — the first buy shows up here.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left font-mono text-[10px] uppercase tracking-[0.15em] text-zinc-500">
              <tr>
                <th className="px-4 py-2 font-medium">Side</th>
                <th className="px-2 py-2 text-right font-medium">{quoteSymbol}</th>
                <th className="hidden px-2 py-2 text-right font-medium sm:table-cell">${symbol}</th>
                <th className="px-2 py-2 font-medium">Trader</th>
                <th className="px-4 py-2 text-right font-medium">When</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {trades.map((t) => {
                const buy = t.side === "buy";
                return (
                  <tr key={t.txid} className={`transition-colors duration-700 ${fresh.has(t.txid) ? (buy ? "bg-pos/10" : "bg-danger/10") : ""}`}>
                    <td className="px-4 py-2">
                      <span className={`rounded-md px-1.5 py-px font-mono text-[10px] font-bold uppercase tracking-wider ${buy ? "bg-pos/15 text-pos" : "bg-danger/15 text-danger"}`}>
                        {buy ? "Buy" : "Sell"}
                      </span>
                    </td>
                    <td className={`px-2 py-2 text-right font-mono text-xs ${buy ? "text-pos" : "text-danger"}`}>{t.amountB.toLocaleString("en-US", { maximumFractionDigits: 3 })}</td>
                    <td className="hidden px-2 py-2 text-right font-mono text-xs text-zinc-300 sm:table-cell">{fmtNum(t.amountA)}</td>
                    <td className="px-2 py-2">
                      <a className="font-mono text-xs text-zinc-400 hover:text-accent" href={explorerUrl(`account/${t.owner}`, network)} target="_blank" rel="noopener noreferrer">
                        {shortAddr(t.owner)}
                      </a>
                      {t.owner === creator && <span className="ml-1 rounded bg-accent/15 px-1 py-px font-mono text-[9px] uppercase text-accent">dev</span>}
                    </td>
                    <td className="px-4 py-2 text-right text-xs text-zinc-500">
                      <a className="hover:text-zinc-300" href={explorerUrl(`tx/${t.txid}`, network)} target="_blank" rel="noopener noreferrer" title={new Date(t.blockTime * 1000).toLocaleString()}>
                        {timeAgo(t.blockTime * 1000)}
                      </a>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
