import Link from "next/link";
import { TokenFeed } from "@/components/feed/token-feed";
import { FeedbackWidget } from "@/components/feedback-widget";
import { listFeed } from "@/lib/feed";

export const dynamic = "force-dynamic";

export default async function Home() {
  const initial = await listFeed({ sort: "mcap", limit: 24 }).catch(() => ({ tokens: [], nextCursor: null, total: 0 }));
  return (
    <>
      <main className="relative flex-1">
        <div aria-hidden className="hero-glow pointer-events-none absolute inset-x-0 top-0 h-[420px]" />
        <div className="relative mx-auto w-full max-w-6xl px-4 pb-24 sm:px-6">
          <section className="flex flex-wrap items-end justify-between gap-6 pt-12 sm:pt-16">
            <div className="max-w-xl">
              <h1 className="text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl">
                Launch coins. <span className="text-accent">Trade them from second one.</span>
              </h1>
              <p className="mt-4 text-base leading-relaxed text-zinc-400">
                Every coin here starts on a bonding curve: no liquidity to add, no
                rug to pull. At 85 SOL it graduates to a locked Raydium pool. Creators
                earn 0.25% of every trade.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link href="/create" className="btn-primary h-11 px-7 text-sm">
                Launch a coin
              </Link>
              <Link href="/create#how" className="btn-secondary h-11 px-5 text-sm">
                How it works
              </Link>
            </div>
          </section>

          <div className="mt-10">
            <TokenFeed initial={initial} />
          </div>
        </div>
      </main>

      <footer className="border-t border-white/[0.07] py-8 text-center text-xs leading-relaxed text-zinc-600">
        <p className="mx-auto max-w-2xl px-4">
          CoinBlast is a token-creation tool, not financial advice. A listing here
          is not an endorsement. Trading crypto is risky — do your own research.
        </p>
      </footer>

      <FeedbackWidget />
    </>
  );
}
