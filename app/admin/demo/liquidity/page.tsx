import { Suspense } from "react";
import type { Metadata } from "next";
import { isAdmin } from "@/lib/admin-auth";
import { AdminLogin } from "@/components/admin/admin-login";
import { DemoLiquidityTabs } from "@/components/admin/demo-liquidity-tabs";
import { DemoSimDrawer } from "@/components/admin/demo-sim-drawer";

export const metadata: Metadata = {
  title: "Create a liquidity pool — CoinBlast",
  robots: { index: false, follow: false },
};

export default async function AdminDemoLiquidityPage() {
  if (!(await isAdmin())) {
    return (
      <main className="flex-1 px-4">
        <AdminLogin />
      </main>
    );
  }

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
              <DemoLiquidityTabs />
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

      <DemoSimDrawer />
    </main>
  );
}
