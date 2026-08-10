import { Suspense } from "react";
import type { Metadata } from "next";
import { SiteHeader } from "@/components/site-header";
import { LiquidityTabs } from "@/components/liquidity-tabs";

export const metadata: Metadata = {
  title: "Create a liquidity pool — CoinBlast",
  description:
    "Make your coin tradable: create a Raydium liquidity pool for your token in one signature.",
};

export default function LiquidityPage() {
  return (
    <>
      <SiteHeader />
      <main className="relative flex-1">
        <div
          aria-hidden
          className="hero-glow pointer-events-none absolute inset-x-0 top-0 h-[520px]"
        />
        <div className="relative mx-auto w-full max-w-2xl px-4 pb-24 sm:px-6">
          <section className="pt-14 text-center sm:pt-20">
            <p className="font-mono text-xs uppercase tracking-[0.2em] text-zinc-500">
              Raydium liquidity
            </p>
            <h1 className="mt-4 text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl">
              Make your coin <span className="text-accent">tradable.</span>
            </h1>
            <p className="mx-auto mt-4 max-w-md text-base leading-relaxed text-zinc-400">
              A coin without a pool has no market. Pair your tokens with SOL in
              a Raydium pool and anyone can buy — straight from Raydium,
              Jupiter or any aggregator.
            </p>

            <div className="mt-10 text-left">
              <Suspense fallback={null}>
                <LiquidityTabs />
              </Suspense>
            </div>

            <p className="mx-auto mt-6 max-w-md text-xs leading-relaxed text-zinc-600">
              How pricing works: the ratio you deposit sets the starting price.
              Example — 800M tokens + 2 SOL means the first buyer pays
              0.0000000025 SOL per token. More SOL = deeper liquidity = less
              price impact per trade.
            </p>
          </section>
        </div>
      </main>

      <footer className="border-t border-white/[0.07] py-8 text-center text-xs leading-relaxed text-zinc-600">
        <p className="mx-auto max-w-2xl px-4">
          CoinBlast is a token-creation tool, not financial advice. Creating a
          pool locks your deposit into the market — do your own research.
        </p>
      </footer>
    </>
  );
}
