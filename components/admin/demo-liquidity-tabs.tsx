"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { PoolCreator } from "@/components/pool-creator";
import { DemoLiquidityManager } from "./demo-liquidity-manager";

/**
 * Hybrid Create-pool (real Solana Raydium CPMM tx) / Withdraw (simulated
 * fluctuating pool) switcher for /admin/demo/liquidity.
 */
export function DemoLiquidityTabs() {
  const searchParams = useSearchParams();
  const [tab, setTab] = useState<"create" | "withdraw">(
    searchParams.get("tab") === "withdraw" ? "withdraw" : "create"
  );
  const [recentMint, setRecentMint] = useState<string | undefined>(
    searchParams.get("mint") ?? undefined
  );

  return (
    <div className="grid gap-4">
      <div
        role="tablist"
        className="mx-auto inline-flex rounded-[10px] border border-white/[0.08] bg-[#12151b] p-1"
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
            className={`rounded-lg px-5 py-1.5 text-sm font-semibold transition-colors ${
              tab === key
                ? "bg-[#222732] text-zinc-100"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "create" ? (
        <PoolCreator
          onPoolCreated={({ mint }) => {
            setRecentMint(mint);
          }}
          onOpenWithdraw={(mint) => {
            setRecentMint(mint);
            setTab("withdraw");
          }}
        />
      ) : (
        <DemoLiquidityManager initialMint={recentMint} />
      )}
    </div>
  );
}
