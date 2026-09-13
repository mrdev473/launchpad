import type { Metadata } from "next";
import { SiteFooter } from "@/components/site-footer";
import { TokenCreator } from "@/components/token-creator";
import { MyCoins } from "@/components/my-coins";

export const metadata: Metadata = {
  title: "Launch a coin — CoinBlast",
  description: "Launch a Solana coin on a bonding curve in one signature: tradable instantly, graduates to Raydium.",
};

export default function CreatePage() {
  return (
    <>
    <main className="relative flex-1">
      <div aria-hidden className="hero-glow pointer-events-none absolute inset-x-0 top-0 h-[520px]" />
      <div className="relative mx-auto w-full max-w-6xl px-4 pb-24 sm:px-6">
        <section className="mx-auto max-w-2xl pt-10 text-center sm:pt-14">
          <h1 className="text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">
            Cook your coin. <span className="whitespace-nowrap text-accent">Blast it off.</span>
          </h1>
          <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-zinc-400 sm:text-base">
            Name it, add a logo, approve once. Trading starts the second it launches.
          </p>
          <div id="create" className="mt-8 scroll-mt-24 text-left">
            <TokenCreator />
          </div>
          <p className="mt-4 text-xs text-zinc-600">
            0.03 SOL network rent · no launch fee · you earn 0.25% of every trade ·{" "}
            <a href="/about" className="underline-offset-4 hover:text-zinc-300 hover:underline">how it works</a>
          </p>
        </section>
        <MyCoins />
      </div>
    </main>
    <SiteFooter />
    </>
  );
}
