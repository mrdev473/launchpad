import Link from "next/link";
import { RecentRow } from "@/components/feed/recent-row";
import { TokenFeed } from "@/components/feed/token-feed";
import { FeedbackWidget } from "@/components/feedback-widget";
import { SiteFooter } from "@/components/site-footer";
import { listFeed, platformTotals } from "@/lib/feed";
import { fmtNum, fmtUsd } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function Home(props: PageProps<"/">) {
  const sp = await props.searchParams;
  const q = typeof sp.q === "string" ? sp.q.slice(0, 64) : "";
  const [initial, recent, totals] = await Promise.all([
    listFeed({ sort: "trending", limit: 30, q }).catch(() => ({ tokens: [], nextCursor: null, total: 0 })),
    listFeed({ sort: "new", limit: 10 }).catch(() => ({ tokens: [], nextCursor: null, total: 0 })),
    platformTotals().catch(() => ({ coins: 0, graduated: 0, volume24hUsd: 0, creatorEarningsSol: 0, lifetimeVolumeUsd: 0, creatorEarningsUsd: 0 })),
  ]);
  return (
    <>
      <main className="relative flex-1">
        <div className="mx-auto w-full max-w-7xl px-4 pb-24 pt-8 sm:px-6 sm:pt-12">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-3xl font-extrabold tracking-tight sm:text-[2.75rem] sm:leading-none">Launch something new</h1>
              <div className="mt-5 flex flex-wrap gap-2">
                <Stat value={fmtUsd(totals.lifetimeVolumeUsd, { compact: true })} label="Volume" />
                <Stat value={fmtUsd(totals.creatorEarningsUsd, { compact: true })} label="Creator earnings" />
                <Stat value={fmtNum(totals.coins, false)} label="Coins launched" />
              </div>
            </div>
            <Link href="/create" className="btn-primary h-12 px-7 text-base">+ launch</Link>
          </div>

          {recent.tokens.length > 0 && (
            <section className="mt-10">
              <h2 className="mb-3 text-lg font-bold">Recently launched</h2>
              <RecentRow coins={recent.tokens} />
            </section>
          )}

          <div className="mt-10">
            <TokenFeed initial={initial} initialQuery={q} />
          </div>
        </div>
      </main>
      <SiteFooter />
      <FeedbackWidget />
    </>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <span className="chip !px-3.5 !py-2 !text-sm">
      <span className="font-mono font-bold text-zinc-100">{value}</span>
      <span className="text-zinc-400">{label}</span>
    </span>
  );
}
