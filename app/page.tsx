import { Hero } from "@/components/feed/hero";
import { TokenFeed } from "@/components/feed/token-feed";
import { FeedbackWidget } from "@/components/feedback-widget";
import { SiteFooter } from "@/components/site-footer";
import { listFeed, platformTotals, railCoins } from "@/lib/feed";
import { getTickerEvents } from "@/lib/ticker";

export const dynamic = "force-dynamic";

export default async function Home(props: PageProps<"/">) {
  const sp = await props.searchParams;
  const q = typeof sp.q === "string" ? sp.q.slice(0, 64) : "";
  const [initial, rail, ticker, totals] = await Promise.all([
    listFeed({ sort: "mcap", limit: 24, q }).catch(() => ({ tokens: [], nextCursor: null, total: 0 })),
    railCoins().catch(() => ({ live: [], graduated: [] })),
    getTickerEvents().catch(() => []),
    platformTotals().catch(() => ({ coins: 0, graduated: 0, volume24hUsd: 0, creatorEarningsSol: 0 })),
  ]);
  return (
    <>
      <main className="relative flex-1">
        <div aria-hidden className="hero-glow pointer-events-none absolute inset-x-0 top-0 h-[520px]" />
        <div className="relative mx-auto w-full max-w-7xl px-4 pb-24 pt-6 sm:px-6 sm:pt-8">
          <Hero rail={rail} ticker={ticker} totals={totals} />
          <div className="mt-8">
            <TokenFeed initial={initial} initialQuery={q} />
          </div>
        </div>
      </main>

      <SiteFooter />

      <FeedbackWidget />
    </>
  );
}
