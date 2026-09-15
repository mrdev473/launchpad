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
        <div className="relative mx-auto w-full max-w-6xl px-4 pb-24 pt-6 sm:px-6 sm:pt-8">
          <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">What&rsquo;s pumping right now</h1>
          <p className="mt-1 text-zinc-500">Spot the trend, then launch your own into it.</p>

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
