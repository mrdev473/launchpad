"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { candlesFromTrades, mergeLiveCandles, TIMEFRAME_SECONDS, TIMEFRAMES, type Candle, type Timeframe } from "@/lib/candles";
import { fmtUsd } from "@/lib/format";
import { useCoinLive } from "./coin-live";

type Mode = "price" | "mcap";

/**
 * Candlestick chart (TradingView Lightweight Charts, Apache-2.0). Candles
 * come in quote units per token; the chart shows USD price or USD market cap.
 */
export function PriceChart({
  mint,
  quoteUsd,
  supply,
  initial,
  initialTf = "1m",
}: {
  mint: string;
  /** USD price of one quote unit (SOL, USDC, …). */
  quoteUsd: number;
  supply: number;
  initial: Candle[];
  initialTf?: Timeframe;
}) {
  const [tf, setTf] = useState<Timeframe>(initialTf);
  const [mode, setMode] = useState<Mode>("mcap");
  const live = useCoinLive();
  const [history, setHistory] = useState<Candle[]>(initial);
  // What is drawn: history from the API, plus the newest buckets rebuilt from the live trade stream.
  const candles = useMemo(() => {
    const trades = live?.trades ?? [];
    const liveCandles = candlesFromTrades(trades, TIMEFRAME_SECONDS[tf]);
    return tf === "1s" ? (liveCandles.length ? liveCandles : history) : mergeLiveCandles(history, liveCandles);
  }, [history, live?.trades, tf]);
  const empty = candles.length === 0;
  const containerRef = useRef<HTMLDivElement>(null);
  /** Fit the whole series only when the timeframe changes; later updates keep the user's view. */
  const fitRef = useRef(true);
  const chartRef = useRef<{ chart: { remove(): void; timeScale(): { fitContent(): void; applyOptions(o: object): void; setVisibleLogicalRange(r: { from: number; to: number }): void }; applyOptions(o: object): void }; series: { setData(d: object[]): void; applyOptions(o: object): void } } | null>(null);

  // Poll candles for the active timeframe.
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const res = await fetch(`/api/tokens/${mint}/candles?tf=${tf}`, { cache: "no-store" });
        const data = await res.json();
        if (!cancelled && Array.isArray(data.candles)) setHistory(data.candles);
      } catch {
        /* keep the last data */
      }
    };
    load();
    // History is only a backstop: the stream carries every new trade. Refresh it once a minute.
    const id = setInterval(load, 60_000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [mint, tf]);

  // Push the current candles into the series in the selected mode.
  function applyData() {
    const ref = chartRef.current;
    if (!ref) return;
    const k = mode === "mcap" ? quoteUsd * supply : quoteUsd;
    ref.series.setData(
      candles.map((c) => ({ time: c.time as never, open: c.open * k, high: c.high * k, low: c.low * k, close: c.close * k }))
    );
    ref.chart.timeScale().applyOptions({ secondsVisible: tf === "1s", rightOffset: 4, barSpacing: tf === "1s" ? 8 : 10, minBarSpacing: 3 });
    if (fitRef.current && candles.length) {
      fitRef.current = false;
      if (candles.length > 60) ref.chart.timeScale().setVisibleLogicalRange({ from: candles.length - 60, to: candles.length + 4 });
      else ref.chart.timeScale().fitContent();
    }
  }

  // Create the chart once, on the client.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    let disposed = false;
    import("lightweight-charts").then(({ createChart, CandlestickSeries, ColorType, CrosshairMode }) => {
      if (disposed || !el) return;
      const chart = createChart(el, {
        layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: "#9ca3af", fontFamily: "var(--font-geist-mono), monospace", fontSize: 11 },
        grid: { vertLines: { color: "rgba(255,255,255,0.05)" }, horzLines: { color: "rgba(255,255,255,0.05)" } },
        crosshair: { mode: CrosshairMode.Normal },
        timeScale: { borderColor: "rgba(255,255,255,0.1)", timeVisible: true, secondsVisible: false, rightOffset: 4, barSpacing: 10 },
        rightPriceScale: { borderColor: "rgba(255,255,255,0.1)", scaleMargins: { top: 0.1, bottom: 0.1 } },
        autoSize: true,
        localization: { priceFormatter: (p: number) => fmtUsd(p, { compact: true }) },
      });
      const series = chart.addSeries(CandlestickSeries, {
        upColor: "#00d18c",
        downColor: "#ff5f56",
        borderUpColor: "#00d18c",
        borderDownColor: "#ff5f56",
        wickUpColor: "#00d18c",
        wickDownColor: "#ff5f56",
        priceFormat: { type: "custom", formatter: (p: number) => fmtUsd(p, { compact: true }), minMove: 1e-12 },
      });
      chartRef.current = { chart, series };
      applyData();
    });
    return () => {
      disposed = true;
      chartRef.current?.chart.remove();
      chartRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(applyData, [candles, mode, quoteUsd, supply, tf]);

  return (
    <div className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] px-4 py-3">
        <div className="flex items-center gap-1">
          {TIMEFRAMES.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => {
                fitRef.current = true;
                setTf(t);
              }}
              className={`rounded-md px-2.5 py-1 font-mono text-xs transition-colors ${tf === t ? "bg-accent/15 text-accent" : "text-zinc-500 hover:text-zinc-200"}`}
            >
              {t}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1">
          {(["price", "mcap"] as Mode[]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={`rounded-md px-2.5 py-1 text-xs transition-colors ${mode === m ? "bg-white/10 text-zinc-100" : "text-zinc-500 hover:text-zinc-200"}`}
            >
              {m === "price" ? "Price" : "Market cap"}
            </button>
          ))}
        </div>
      </div>
      <div className="relative h-[360px] w-full">
        <div ref={containerRef} className="absolute inset-0" />
        {empty && (
          <p className="absolute inset-0 grid place-items-center text-sm text-zinc-600">
            No trades yet — the chart starts with the first buy.
          </p>
        )}
      </div>
    </div>
  );
}
