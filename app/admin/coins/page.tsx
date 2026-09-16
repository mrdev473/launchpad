import { isAdmin } from "@/lib/admin-auth";
import { adminCoins, launchFunnel, launchesByDay } from "@/lib/admin-data";
import { msAgo } from "@/lib/admin/traffic";
import { DayChart } from "@/components/admin/day-chart";
import { CoinsTable } from "@/components/admin/coins-table";
import { FailedLaunches, FunnelColumn } from "@/components/admin/funnel";
import { Card, Empty, PageHeader, SectionLabel, Tile, Tiles } from "@/components/admin/ui";
import { RangeSwitch } from "@/components/admin/range-switch";
import { ExportLink } from "@/components/admin/export-link";
import { parseRange } from "@/lib/admin/range";

/** Every coin, how launches are trending, and where launches get stuck. */
export default async function CoinsPage({ searchParams }: { searchParams: Promise<{ range?: string | string[] }> }) {
  if (!(await isAdmin())) return null;
  const range = parseRange((await searchParams).range);

  const [coins, launchDays, funnel] = await Promise.all([adminCoins().catch(() => []), launchesByDay(range.days).catch(() => []), launchFunnel().catch(() => null)]);

  const weekAgo = msAgo(7);
  const live = coins.filter((c) => c.status === "live" && !c.flagged).length;
  const graduated = coins.filter((c) => c.status === "graduated").length;
  const hidden = coins.filter((c) => c.flagged).length;
  const week = coins.filter((c) => c.createdAt >= weekAgo).length;

  return (
    <>
      <PageHeader title="Coins" description="Every coin launched on the curve, hidden ones included." />

      <Tiles>
        <Tile label="Coins" value={coins.length} sub="all time" />
        <Tile label="Launched, 7 days" value={week} />
        <Tile label="Trading on the curve" value={live} />
        <Tile label="Graduated" value={graduated} sub={hidden ? `${hidden} hidden` : undefined} tone={graduated > 0 ? "good" : "neutral"} />
      </Tiles>

      <Card title={`Launches per day, last ${range.days} days`} action={<RangeSwitch current={range.id} path="/admin/coins" />}>
        <DayChart days={launchDays.map((d) => d.day)} series={[{ label: "launches", color: "#00e57a", values: launchDays.map((d) => d.count) }]} format={(v) => `${Math.round(v)}`} height={80} />
      </Card>

      <Card title="All coins" action={<ExportLink kind="coins" />}>
        <CoinsTable coins={coins} />
      </Card>

      <Card title="Launch funnel" action={<ExportLink kind="launches" label="CSV, every launch attempt" />}>
        {!funnel ? (
          <Empty>Launch records unavailable.</Empty>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <FunnelColumn label="Today" w={funnel.today} />
              <FunnelColumn label="7 days" w={funnel.week} />
              <FunnelColumn label="All time" w={funnel.all} />
            </div>
            <div className="mt-5">
              <SectionLabel>Failed, refunded or stuck</SectionLabel>
              <FailedLaunches items={funnel.failed} />
            </div>
          </>
        )}
      </Card>
    </>
  );
}
