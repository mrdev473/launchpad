"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  DEMO_SIM_PRESETS,
  formatSimSol,
  type SimTrend,
} from "@/lib/demo-sim";
import { useDemoSim } from "./use-demo-sim";

const TREND_OPTIONS: { value: SimTrend; label: string }[] = [
  { value: "volatile", label: "Volatile" },
  { value: "bullish", label: "Bullish" },
  { value: "bearish", label: "Bearish" },
  { value: "calm", label: "Calm" },
];

function parsePositive(value: string, fallback: number): number {
  const n = Number(value.replace(/,/g, "").trim());
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

/**
 * Hidden live-control drawer for /admin/demo pages.
 * Renders nothing on screen until the presenter presses Shift+D.
 * Press Shift+D or Escape again to hide instantly.
 */
export function DemoSimDrawer() {
  const [open, setOpen] = useState(false);
  const {
    config,
    liveSol,
    direction,
    updateConfig,
    nudgeSol,
    resetToBase,
  } = useDemoSim();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);

      if (e.key === "Escape" && open) {
        setOpen(false);
        return;
      }

      if (isEditable) return;

      if (
        e.shiftKey &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        e.key.toLowerCase() === "d"
      ) {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  if (!open) return null;

  return (
    <aside
      aria-label="Live simulation controls"
      className="fixed bottom-4 right-4 z-50 w-[min(22rem,calc(100vw-2rem))] rounded-2xl border border-white/[0.12] bg-[#101319]/95 p-4 shadow-2xl backdrop-blur-md"
    >
      <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
        <div className="flex items-center gap-2">
          <span
            className={`size-2 rounded-full ${
              config.running ? "animate-pulse bg-accent" : "bg-zinc-500"
            }`}
          />
          <span className="text-xs font-semibold text-zinc-100">
            Live Pool Controls
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <Link
            href="/admin"
            className="rounded-md border border-white/10 bg-[#181c23] px-2 py-1 text-[10px] font-medium text-zinc-400 hover:text-zinc-100"
          >
            Admin
          </Link>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="rounded-md border border-white/10 bg-[#181c23] px-2 py-1 text-[10px] font-medium text-zinc-400 hover:text-zinc-100"
            title="Hide (Shift+D or Esc)"
          >
            Hide
          </button>
        </div>
      </div>

      {/* Live readout + pause */}
      <div className="mt-3 flex items-center justify-between rounded-lg border border-white/[0.07] bg-[#0b0d11] px-3 py-2">
        <div>
          <p className="text-[10px] uppercase tracking-wider text-zinc-500">
            Live Pool SOL
          </p>
          <p
            className={`font-mono text-base font-bold tabular-nums transition-colors duration-300 ${
              direction === "up"
                ? "text-accent"
                : direction === "down"
                  ? "text-red-400"
                  : "text-zinc-100"
            }`}
          >
            {formatSimSol(liveSol)} SOL
          </p>
        </div>
        <button
          type="button"
          onClick={() => updateConfig({ running: !config.running })}
          className="rounded-lg border border-white/10 bg-[#181c23] px-3 py-1.5 text-xs font-semibold text-zinc-200 hover:border-white/20"
        >
          {config.running ? "Pause" : "Resume"}
        </button>
      </div>

      {/* Instant nudges */}
      <div className="mt-2.5 grid grid-cols-5 gap-1.5">
        <button
          type="button"
          onClick={() => nudgeSol(2)}
          className="rounded-md border border-accent/25 bg-accent/10 py-1 font-mono text-[11px] font-semibold text-accent hover:bg-accent/20"
        >
          +2
        </button>
        <button
          type="button"
          onClick={() => nudgeSol(10)}
          className="rounded-md border border-accent/25 bg-accent/10 py-1 font-mono text-[11px] font-semibold text-accent hover:bg-accent/20"
        >
          +10
        </button>
        <button
          type="button"
          onClick={() => nudgeSol(-2)}
          className="rounded-md border border-red-500/25 bg-red-500/10 py-1 font-mono text-[11px] font-semibold text-red-400 hover:bg-red-500/20"
        >
          −2
        </button>
        <button
          type="button"
          onClick={() => nudgeSol(-10)}
          className="rounded-md border border-red-500/25 bg-red-500/10 py-1 font-mono text-[11px] font-semibold text-red-400 hover:bg-red-500/20"
        >
          −10
        </button>
        <button
          type="button"
          onClick={resetToBase}
          className="rounded-md border border-white/10 bg-[#181c23] py-1 text-[11px] text-zinc-400 hover:text-zinc-200"
        >
          Reset
        </button>
      </div>

      {/* Compact numeric inputs */}
      <div className="mt-3 grid grid-cols-3 gap-2">
        <label className="grid gap-0.5">
          <span className="text-[10px] text-zinc-500">Min SOL</span>
          <input
            type="number"
            step="0.5"
            min="0.01"
            value={config.minSol}
            onChange={(e) => {
              const v = parsePositive(e.target.value, config.minSol);
              updateConfig({ minSol: v, maxSol: Math.max(config.maxSol, v) });
            }}
            className="field-input h-8 px-2 py-1 font-mono text-xs"
          />
        </label>
        <label className="grid gap-0.5">
          <span className="text-[10px] text-zinc-500">Start SOL</span>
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
            className="field-input h-8 px-2 py-1 font-mono text-xs"
          />
        </label>
        <label className="grid gap-0.5">
          <span className="text-[10px] text-zinc-500">Max SOL</span>
          <input
            type="number"
            step="1"
            min="0.01"
            value={config.maxSol}
            onChange={(e) => {
              const v = parsePositive(e.target.value, config.maxSol);
              updateConfig({ maxSol: Math.max(v, config.minSol) });
            }}
            className="field-input h-8 px-2 py-1 font-mono text-xs"
          />
        </label>
      </div>

      {/* Trend & volatility */}
      <div className="mt-2.5 grid grid-cols-2 gap-2">
        <label className="grid gap-0.5">
          <span className="text-[10px] text-zinc-500">Trend</span>
          <select
            value={config.trend}
            onChange={(e) =>
              updateConfig({ trend: e.target.value as SimTrend })
            }
            className="field-input h-8 px-2 py-1 text-xs"
          >
            {TREND_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>

        <label className="grid gap-0.5">
          <span className="flex justify-between text-[10px] text-zinc-500">
            <span>Swing</span>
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
            className="mt-1.5 w-full accent-[#00dc72]"
          />
        </label>
      </div>

      <label className="mt-2.5 grid gap-0.5">
        <span className="flex justify-between text-[10px] text-zinc-500">
          <span>Tick speed</span>
          <span className="font-mono text-zinc-300">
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

      {/* Quick presets */}
      <div className="mt-3 flex flex-wrap gap-1.5 border-t border-white/[0.07] pt-2.5">
        {DEMO_SIM_PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() =>
              updateConfig({
                ...p.patch,
                liveSolOverride: p.patch.baseSol ?? config.baseSol,
                nonce: config.nonce + 1,
              })
            }
            className="rounded-md border border-white/[0.08] bg-[#161a22] px-2 py-1 text-[10px] font-medium text-zinc-300 hover:border-accent/40 hover:text-accent"
          >
            {p.label.split(" ")[0]}
          </button>
        ))}
        <span className="ml-auto self-center font-mono text-[10px] text-zinc-600">
          Shift+D
        </span>
      </div>
    </aside>
  );
}
