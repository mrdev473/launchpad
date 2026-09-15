import type { Metadata } from "next";
import { CurrentMeta } from "@/components/current-meta";

export const metadata: Metadata = {
  title: "Explore coins & the current meta — CoinFast",
  description:
    "The current pump.fun meta — AI-clustered trending themes — and a shortcut to launch into them.",
};

export default function ExplorePage() {
  return (
    <>
      <main className="relative flex-1">
        <div
          aria-hidden
          className="hero-glow pointer-events-none absolute inset-x-0 top-0 h-[520px]"
        />
        <div className="relative mx-auto w-full max-w-6xl px-4 pb-24 sm:px-6">
          <section className="pt-14 text-center sm:pt-20">
            <h1 className="text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl">
              See what&rsquo;s <span className="text-accent">cooking.</span>
            </h1>
            <p className="mx-auto mt-4 max-w-lg text-base leading-relaxed text-zinc-400">
              The themes pumping on pump.fun right now. Spot the trend, then
              launch your own into it.
            </p>
          </section>

          <CurrentMeta />
        </div>
      </main>

      <footer className="border-t border-white/[0.07] py-8 text-center text-xs leading-relaxed text-zinc-600">
        <p className="mx-auto max-w-2xl px-4">
          CoinFast is a token-creation tool, not financial advice. Creating a
          token does not give it value or a market. Trading crypto is risky —
          do your own research.
        </p>
      </footer>
    </>
  );
}
