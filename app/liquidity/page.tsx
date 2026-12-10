import { Suspense } from "react";
import type { Metadata } from "next";
import { LiquidityTabs } from "@/components/liquidity-tabs";

export const metadata: Metadata = {
  title: "Create a liquidity pool — CoinBlast",
  description:
    "Make your coin tradable: create a Raydium liquidity pool for your token in one signature.",
};

export default function LiquidityPage() {
  return (
    <main className="relative flex-1">
      <div className="mx-auto w-full max-w-2xl px-4 pb-20 sm:px-6">
        <section className="pt-8 text-center sm:pt-12">
          <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-zinc-500">
            Raydium CPMM liquidity
          </p>
          <h1 className="mt-2.5 text-3xl font-bold leading-tight tracking-tight sm:text-4xl">
            Make your coin <span className="text-accent">tradable.</span>
          </h1>
          <p className="mx-auto mt-2.5 max-w-md text-sm leading-relaxed text-zinc-400 sm:text-[15px]">
            Pair your tokens with SOL in a Raydium pool so anyone can buy on
            Raydium, Jupiter, or any aggregator.
          </p>

          <div className="mt-7 text-left">
            <Suspense fallback={null}>
              <LiquidityTabs />
            </Suspense>
          </div>

          <p className="mx-auto mt-6 max-w-md text-xs leading-relaxed text-zinc-500">
            How pricing works: the ratio you deposit sets the starting price.
            Example — 800M tokens + 2 SOL means the first buyer pays
            0.0000000025 SOL per token. More SOL = deeper liquidity = less price
            impact per trade.
          </p>
        </section>
      </div>
    </main>
  );
}
