import type { Metadata } from "next";
import { TokenCreator } from "@/components/token-creator";

export const metadata: Metadata = {
  title: "Simple mint — CoinBlast",
  description:
    "The classic CoinBlast mint tool: create a Token-2022 coin with the full supply in your wallet, no market attached.",
};

export default function MintPage() {
  return (
    <main className="relative flex-1">
      <div aria-hidden className="hero-glow pointer-events-none absolute inset-x-0 top-0 h-[640px]" />
      <div className="relative mx-auto w-full max-w-6xl px-4 pb-24 sm:px-6">
        <section className="mx-auto max-w-2xl pt-14 text-center sm:pt-20">
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-zinc-500">Simple mint</p>
          <h1 className="mt-4 text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl">
            Mint a coin, <span className="text-accent">keep it all.</span>
          </h1>
          <p className="mx-auto mt-4 max-w-md text-base leading-relaxed text-zinc-400">
            100% of the supply lands in your wallet. No market until you create a pool.
          </p>
          <div className="mt-10 text-left">
            <TokenCreator lockedMode="mint" />
          </div>
        </section>
      </div>
    </main>
  );
}
