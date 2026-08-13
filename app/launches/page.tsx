import type { Metadata } from "next";
import { SiteHeader } from "@/components/site-header";
import { LaunchDirectory } from "@/components/launch-directory";

export const metadata: Metadata = {
  title: "All coins launched on CoinBlast",
  description:
    "Every coin ever blasted off from CoinBlast, by everyone, newest first. Click any coin for its share page.",
};

export default function LaunchesPage() {
  return (
    <>
      <SiteHeader />
      <main className="relative flex-1">
        <div
          aria-hidden
          className="hero-glow pointer-events-none absolute inset-x-0 top-0 h-[520px]"
        />
        <div className="relative mx-auto w-full max-w-6xl px-4 pb-24 sm:px-6">
          <section className="pt-14 text-center sm:pt-20">
            <h1 className="text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl">
              Every coin. <span className="text-accent">Every launch.</span>
            </h1>
            <p className="mx-auto mt-4 max-w-lg text-base leading-relaxed text-zinc-400">
              The full launch history of CoinBlast — every coin created here,
              by everyone, newest first. Click any coin for its share page.
            </p>
          </section>

          <LaunchDirectory />
        </div>
      </main>

      <footer className="border-t border-white/[0.07] py-8 text-center text-xs leading-relaxed text-zinc-600">
        <p className="mx-auto max-w-2xl px-4">
          CoinBlast is a token-creation tool, not financial advice. Creating a
          token does not give it value or a market. Trading crypto is risky —
          do your own research.
        </p>
      </footer>
    </>
  );
}
