"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { PoolCreator } from "./pool-creator";
import { LiquidityManager } from "./liquidity-manager";

/** Create-pool / withdraw switcher for the liquidity page. */
export function LiquidityTabs() {
  const searchParams = useSearchParams();
  const [tab, setTab] = useState<"create" | "withdraw">(
    searchParams.get("tab") === "withdraw" ? "withdraw" : "create"
  );

  return (
    <div className="grid gap-4">
      <div
        role="tablist"
        className="mx-auto flex rounded-full border border-white/10 bg-white/[0.03] p-1"
      >
        {(
          [
            ["create", "Create pool"],
            ["withdraw", "Withdraw"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            role="tab"
            aria-selected={tab === key}
            type="button"
            onClick={() => setTab(key)}
            className={`rounded-full px-5 py-1.5 text-sm font-semibold transition-colors ${
              tab === key
                ? "bg-accent/15 text-accent"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === "create" ? <PoolCreator /> : <LiquidityManager />}
    </div>
  );
}
