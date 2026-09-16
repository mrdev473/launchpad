import { isAdmin } from "@/lib/admin-auth";
import { readLaunches } from "@/lib/launches";
import { readReports } from "@/lib/reports";
import { readStats } from "@/lib/stats";
import { getLiveCount } from "@/lib/presence";
import { getRevenueSummary, latestPerJob, solOf, sumUsd } from "@/lib/revenue";
import { hotWallets, launchFunnel, volumeSummary } from "@/lib/admin-data";
import { msAgo, sumDays } from "@/lib/admin/traffic";
import { approxUsd, fmtAmount, othersLine } from "@/lib/admin/format";
import { fmtUsd } from "@/lib/format";
import { LiveTile } from "@/components/admin/live-tile";
import { LaunchList } from "@/components/launch-list";
import { FailedLaunches } from "@/components/admin/funnel";
import { countProblems, HealthCard, readServices } from "@/components/admin/health";
import { Card, Empty, PageHeader, Tile, Tiles } from "@/components/admin/ui";

/** Is everything fine? Today's numbers, health, and anything that needs a hand. */
export default async function OverviewPage() {
  // Pages render in parallel with the layout, so each one refuses strangers itself.
  if (!(await isAdmin())) return null;

  const [launches, reports, stats, liveNow, revenue, wallets, volume, funnel] = await Promise.all([
    readLaunches(),
    readReports(),
    readStats(),
    getLiveCount(),
    getRevenueSummary().catch(() => null),
    hotWallets().catch(() => []),
    volumeSummary().catch(() => null),
    launchFunnel().catch(() => null),
  ]);

  const today = sumDays(stats, 1);
  const dayAgo = msAgo(1);
  const launchesToday = launches.filter((l) => l.createdAt >= dayAgo).length;
  const openReports = reports.filter((r) => r.status === "open").length;
  const earnedToday = revenue?.earned.day ?? [];
  const services = readServices();
  const runs = revenue ? latestPerJob(revenue.lastRuns) : [];
  const problems = countProblems(runs, wallets, services);
  const attention = funnel?.failed.filter((f) => f.status !== "refunded" && !(f.status === "failed" && f.refundSig)) ?? [];

  return (
    <>
      <PageHeader title="Overview" description="Today at a glance. Every number links to its own page in the menu." />

      <Tiles>
        <LiveTile initial={liveNow} />
        <Tile label="Visitors today" value={today.uniques} sub={`${today.pageviews} pageviews`} />
        <Tile label="Launches today" value={launchesToday} sub={`${launches.length} all time`} />
        <Tile
          label="Earned today"
          value={revenue ? fmtAmount(solOf(earnedToday).amount, "SOL") : "—"}
          sub={revenue ? [approxUsd(sumUsd(earnedToday)), othersLine(earnedToday)].filter(Boolean).join(" · ") || "platform fees claimed" : "revenue tables unavailable"}
          tone={solOf(earnedToday).amount > 0 ? "good" : "neutral"}
        />
        <Tile label="Volume, 24h" value={volume ? fmtUsd(volume.dayUsd, { compact: true }) : "—"} sub="sum of every coin's 24h" />
        <Tile label="Open reports" value={openReports} sub={`${reports.length} total`} tone={openReports > 0 ? "good" : "neutral"} />
        <Tile label="Needs attention" value={attention.length} sub="failed or stuck launches" tone={attention.length > 0 ? "warn" : "neutral"} />
        <Tile label="Problems" value={problems} sub="failed jobs, low wallets, missing services" tone={problems > 0 ? "bad" : "good"} />
      </Tiles>

      <HealthCard runs={runs} wallets={wallets} services={services} />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card title="Recent launches">
          {launches.length === 0 ? <Empty>No launches recorded yet.</Empty> : <LaunchList launches={launches.slice(0, 8)} />}
        </Card>
        <Card title="Needs attention">
          {!funnel ? <Empty>Launch records unavailable.</Empty> : <FailedLaunches items={attention.slice(0, 8)} />}
        </Card>
      </div>
    </>
  );
}
