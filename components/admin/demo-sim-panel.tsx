"use client";

import Link from "next/link";
import { useState } from "react";
import {
  DEMO_SIM_PRESETS,
  formatSimSol,
  formatSimTokens,
  type SimTrend,
} from "@/lib/demo-sim";
import { useDemoSim } from "./use-demo-sim";

const TREND_OPTIONS: { value: SimTrend; label: string }[] = [
  { value: "volatile", label: "Volatile (Heen & weer)" },
  { value: "bullish", label: "Bullish (Stijgend)" },
  { value: "bearish", label: "Bearish (Dalend)" },
  { value: "calm", label: "Calm (Licht)" },
];

function parsePositive(value: string, fallback: number): number {
  const n = Number(value.replace(/,/g, "").trim());
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export function DemoSimPanel() {
  const {
    config,
    liveSol,
    liveTokens,
    direction,
    updateConfig,
    nudgeSol,
    resetToBase,
  } = useDemoSim();

  const [savedPing, setSavedPing] = useState(false);

  const flashSaved = () => {
    setSavedPing(true);
    setTimeout(() => setSavedPing(false), 1200);
  };

  const applyPreset = (patch: Partial<typeof config>) => {
    updateConfig({
      ...patch,
      liveSolOverride: patch.baseSol ?? config.baseSol,
      nonce: config.nonce + 1,
    });
    flashSaved();
  };

  const shareFactor = config.sharePct / 100;
  const userSol = liveSol * shareFactor;
  const userTokens = liveTokens * shareFactor;

  return (
    <section
      id="demo-studio"
      className="surface-card overflow-hidden p-5 sm:p-6"
    >
      {/* Header */}
      <div className="flex flex-col gap-4 border-b border-white/[0.07] pb-5 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold text-zinc-100">
              Presentation Mode · CoinBlast 2.0
            </h2>
            <span
              className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider ${
                config.running
                  ? "bg-accent/15 text-accent"
                  : "bg-zinc-500/15 text-zinc-400"
              }`}
            >
              <span
                className={`size-1.5 rounded-full ${
                  config.running ? "animate-pulse bg-accent" : "bg-zinc-500"
                }`}
              />
              {config.running ? "Live ticks" : "Paused"}
            </span>
            {savedPing && (
              <span className="font-mono text-[11px] text-accent">
                Synced ✓
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-zinc-500">
            Real Phantom wallet, real Create Coin &amp; Create Pool — simulated
            fluctuating Liquidity Withdraw. Press{" "}
            <kbd className="rounded border border-white/15 bg-[#181c23] px-1.5 py-0.5 font-mono text-[10px] text-zinc-300">
              Shift+D
            </kbd>{" "}
            on any demo page to adjust numbers live.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/admin/demo"
            className="btn-primary h-9 px-4 text-xs sm:text-sm"
          >
            Open Demo 2.0 →
          </Link>
          <Link
            href="/admin/demo/liquidity"
            className="btn-secondary h-9 px-3.5 text-xs"
          >
            Create Pool
          </Link>
          <Link
            href="/admin/demo/liquidity?tab=withdraw"
            className="btn-subtle h-9 px-3.5 text-xs"
          >
            Withdraw Sim ↗
          </Link>
        </div>
      </div>

      {/* Live Preview Strip + Quick Nudge */}
      <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="rounded-xl border border-white/[0.07] bg-[#0e1116] p-4 lg:col-span-5">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] uppercase tracking-wider text-zinc-500">
              Live Withdraw Preview
            </span>
            <button
              type="button"
              onClick={() => updateConfig({ running: !config.running })}
              className="rounded-md border border-white/10 bg-[#181c23] px-2.5 py-1 text-[11px] font-medium text-zinc-300 transition-colors hover:border-white/20 hover:text-zinc-100"
            >
              {config.running ? "Pause" : "Resume"}
            </button>
          </div>

          <dl className="mt-3.5 space-y-2 text-xs">
            <div className="flex items-baseline justify-between gap-2">
              <dt className="text-zinc-500">Withdrawable SOL (100%)</dt>
              <dd
                className={`font-mono text-lg font-bold tabular-nums transition-colors duration-300 ${
                  direction === "up"
                    ? "text-accent"
                    : direction === "down"
                      ? "text-red-400"
                      : "text-zinc-100"
                }`}
              >
                {formatSimSol(userSol)} SOL
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <dt className="text-zinc-500">Withdrawable Tokens</dt>
              <dd
                className={`font-mono text-sm font-semibold tabular-nums transition-colors duration-300 ${
                  direction === "down"
                    ? "text-accent"
                    : direction === "up"
                      ? "text-red-400"
                      : "text-zinc-200"
                }`}
              >
                {formatSimTokens(userTokens)}
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-2 border-t border-white/[0.06] pt-2 text-[11px] text-zinc-500">
              <dt>Active SOL range</dt>
              <dd className="font-mono text-zinc-400">
                {config.minSol} – {config.maxSol} SOL · share {config.sharePct}%
              </dd>
            </div>
          </dl>

          {/* Instant nudge controls (also syncs to open demo tab live!) */}
          <div className="mt-4 flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => nudgeSol(2)}
              className="rounded-md border border-accent/25 bg-accent/10 px-2.5 py-1 font-mono text-[11px] font-semibold text-accent transition-colors hover:bg-accent/20"
            >
              +2 SOL
            </button>
            <button
              type="button"
              onClick={() => nudgeSol(10)}
              className="rounded-md border border-accent/25 bg-accent/10 px-2.5 py-1 font-mono text-[11px] font-semibold text-accent transition-colors hover:bg-accent/20"
            >
              +10 SOL
            </button>
            <button
              type="button"
              onClick={() => nudgeSol(-2)}
              className="rounded-md border border-red-500/25 bg-red-500/10 px-2.5 py-1 font-mono text-[11px] font-semibold text-red-400 transition-colors hover:bg-red-500/20"
            >
              −2 SOL
            </button>
            <button
              type="button"
              onClick={() => nudgeSol(-10)}
              className="rounded-md border border-red-500/25 bg-red-500/10 px-2.5 py-1 font-mono text-[11px] font-semibold text-red-400 transition-colors hover:bg-red-500/20"
            >
              −10 SOL
            </button>
            <button
              type="button"
              onClick={resetToBase}
              className="ml-auto rounded-md border border-white/10 bg-[#181c23] px-2.5 py-1 text-[11px] text-zinc-400 transition-colors hover:text-zinc-200"
            >
              Reset
            </button>
          </div>
        </div>

        {/* Numeric Configuration Inputs */}
        <div className="grid gap-4 lg:col-span-7">
          {/* Quick Presets */}
          <div className="flex flex-wrap gap-2">
            {DEMO_SIM_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => applyPreset(p.patch)}
                title={p.description}
                className="rounded-lg border border-white/[0.08] bg-[#161a22] px-3 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:border-accent/40 hover:text-accent"
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <label className="grid gap-1">
              <span className="text-[11px] font-medium text-zinc-400">
                Start SOL
              </span>
              <input
                type="number"
                step="0.5"
                min="0.01"
                value={config.baseSol}
                onChange={(e) => {
                  const v = parsePositive(e.target.value, config.baseSol);
                  updateConfig({
                    baseSol: v,
                    minSol: Math.min(config.minSol, v),
                    maxSol: Math.max(config.maxSol, v),
                    liveSolOverride: v,
                    nonce: config.nonce + 1,
                  });
                }}
                className="field-input h-9 px-3 py-1.5 font-mono text-xs"
              />
            </label>

            <label className="grid gap-1">
              <span className="text-[11px] font-medium text-zinc-400">
                Min SOL
              </span>
              <input
                type="number"
                step="0.5"
                min="0.01"
                value={config.minSol}
                onChange={(e) => {
                  const v = parsePositive(e.target.value, config.minSol);
                  updateConfig({
                    minSol: v,
                    maxSol: Math.max(config.maxSol, v),
                  });
                }}
                className="field-input h-9 px-3 py-1.5 font-mono text-xs"
              />
            </label>

            <label className="grid gap-1">
              <span className="text-[11px] font-medium text-zinc-400">
                Max SOL
              </span>
              <input
                type="number"
                step="1"
                min="0.01"
                value={config.maxSol}
                onChange={(e) => {
                  const v = parsePositive(e.target.value, config.maxSol);
                  updateConfig({
                    maxSol: Math.max(v, config.minSol),
                  });
                }}
                className="field-input h-9 px-3 py-1.5 font-mono text-xs"
              />
            </label>

            <label className="grid gap-1">
              <span className="text-[11px] font-medium text-zinc-400">
                Base Tokens in Pool
              </span>
              <input
                type="number"
                step="10000000"
                min="1"
                value={config.baseTokens}
                onChange={(e) =>
                  updateConfig({
                    baseTokens: parsePositive(
                      e.target.value,
                      config.baseTokens
                    ),
                  })
                }
                className="field-input h-9 px-3 py-1.5 font-mono text-xs"
              />
            </label>

            <label className="grid gap-1">
              <span className="text-[11px] font-medium text-zinc-400">
                Your Pool Share (%)
              </span>
              <input
                type="number"
                step="1"
                min="1"
                max="100"
                value={config.sharePct}
                onChange={(e) =>
                  updateConfig({
                    sharePct: parsePositive(e.target.value, config.sharePct),
                  })
                }
                className="field-input h-9 px-3 py-1.5 font-mono text-xs"
              />
            </label>

            <label className="grid gap-1">
              <span className="text-[11px] font-medium text-zinc-400">
                Trend
              </span>
              <select
                value={config.trend}
                onChange={(e) =>
                  updateConfig({ trend: e.target.value as SimTrend })
                }
                className="field-input h-9 px-2.5 py-1.5 text-xs"
              >
                {TREND_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="grid gap-1">
              <span className="flex items-center justify-between text-[11px] font-medium text-zinc-400">
                <span>Volatility / Swing</span>
                <span className="font-mono text-accent">
                  ±{config.volatilityPct}%
                </span>
              </span>
              <input
                type="range"
                min={1}
                max={30}
                step={0.5}
                value={config.volatilityPct}
                onChange={(e) =>
                  updateConfig({ volatilityPct: Number(e.target.value) })
                }
                className="w-full accent-[#00dc72]"
              />
            </label>

            <label className="grid gap-1">
              <span className="flex items-center justify-between text-[11px] font-medium text-zinc-400">
                <span>Tick Speed</span>
                <span className="font-mono text-zinc-200">
                  {(config.intervalMs / 1000).toFixed(1)}s
                </span>
              </span>
              <input
                type="range"
                min={350}
                max={3000}
                step={50}
                value={config.intervalMs}
                onChange={(e) =>
                  updateConfig({ intervalMs: Number(e.target.value) })
                }
                className="w-full accent-[#00dc72]"
              />
            </label>
          </div>
        </div>
      </div>
    </section>
  );
}
