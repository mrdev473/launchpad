import type { Metadata } from "next";
import { TokenCreator } from "@/components/token-creator";
import { MyCoins } from "@/components/my-coins";
import { LaunchInfo, LaunchStats } from "@/components/create/launch-info";

export const metadata: Metadata = {
  title: "Create a coin — CoinBlast",
  description:
    "Launch a Solana coin on a bonding curve in one signature: tradable instantly, graduates to Raydium.",
};

export default function CreatePage() {
  return (
    <main className="relative flex-1">
      <div aria-hidden className="hero-glow pointer-events-none absolute inset-x-0 top-0 h-[640px]" />
      <div className="relative mx-auto w-full max-w-6xl px-4 pb-24 sm:px-6">
        <section className="mx-auto max-w-2xl pt-14 text-center sm:pt-20">
          <h1 className="text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl">
            Cook your coin. <span className="text-accent">Blast it off.</span>
          </h1>
          <p className="mx-auto mt-4 max-w-md text-base leading-relaxed text-zinc-400">
            Name it, add a logo, sign once. Your coin trades the second it launches.
          </p>
          <div id="create" className="mt-10 scroll-mt-24 text-left">
            <TokenCreator />
          </div>
          <LaunchStats />
        </section>
        <MyCoins />
        <LaunchInfo />
      </div>
    </main>
  );
}
