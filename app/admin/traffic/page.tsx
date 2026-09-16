import { isAdmin } from "@/lib/admin-auth";
import { readLaunches } from "@/lib/launches";
import { readStats } from "@/lib/stats";
import { getLiveCount } from "@/lib/presence";
import { countryName, flagEmoji, msAgo, sumCountries, sumDays, trafficByDay } from "@/lib/admin/traffic";
import { LiveTile } from "@/components/admin/live-tile";
import { DayChart } from "@/components/admin/day-chart";
import { Card, Empty, PageHeader, Tile, Tiles } from "@/components/admin/ui";
import { RangeSwitch } from "@/components/admin/range-switch";
import { parseRange } from "@/lib/admin/range";

/** Who comes to the site, from where, and how many of them launch. */
export default async function TrafficPage({ searchParams }: { searchParams: Promise<{ range?: string | string[] }> }) {
  if (!(await isAdmin())) return null;
  const range = parseRange((await searchParams).range);

  const [stats, launches, liveNow] = await Promise.all([readStats(), readLaunches(), getLiveCount()]);

  const today = sumDays(stats, 1);
  const week = sumDays(stats, 7);
  const month = sumDays(stats, 30);
  const launches7d = launches.filter((l) => l.createdAt >= msAgo(7)).length;
  // Approximate: visitor hashes rotate daily, so a multi-day visitor counts
  // more than once in the denominator.
  const conversion7d = week.uniques > 0 ? (launches7d / week.uniques) * 100 : null;

  const days = trafficByDay(stats, range.days);
  const recent = days.slice(-Math.min(range.days, 30)).reverse();
  const recentMax = Math.max(1, ...recent.map((d) => d.pageviews));
  const countries = sumCountries(stats, range.days).slice(0, 12);
  const countryMax = Math.max(1, ...countries.map(([, n]) => n));

  return (
    <>
      <PageHeader title="Traffic" description="Visitors are counted once per day; counting started with the first deploy that had it.">
        <RangeSwitch current={range.id} path="/admin/traffic" />
      </PageHeader>

      <Tiles>
        <LiveTile initial={liveNow} />
        <Tile label="Visitors today" value={today.uniques} sub={`${today.pageviews} pageviews`} />
        <Tile label="Visitors, 7 days" value={week.uniques} sub={`${week.pageviews} pageviews`} />
        <Tile label="Visitors, 30 days" value={month.uniques} sub={`${month.pageviews} pageviews`} />
        <Tile
          label="Conversion, 7 days"
          value={conversion7d === null ? "—" : `${conversion7d.toFixed(1)}%`}
          sub={conversion7d === null ? "no visitors recorded yet" : `${launches7d} launches / ${week.uniques} visitors`}
          tone={conversion7d ? "good" : "neutral"}
        />
      </Tiles>

      <Card title={`Pageviews, last ${range.days} days`}>
        <DayChart days={days.map((d) => d.day)} series={[{ label: "pageviews", color: "#00e57a", values: days.map((d) => d.pageviews) }]} format={(v) => `${Math.round(v)}`} height={100} />
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card title={`Day by day, last ${recent.length} days`}>
          {month.pageviews === 0 ? (
            <Empty>No visits recorded yet.</Empty>
          ) : (
            <div className="space-y-1.5">
              {recent.map((d) => (
                <div key={d.day} className="flex items-center gap-3 text-xs">
                  <span className="w-12 shrink-0 font-mono text-zinc-600">{d.day.slice(5)}</span>
                  <div className="h-4 flex-1 overflow-hidden rounded bg-white/[0.04]">
                    <div className="h-full rounded bg-accent/40" style={{ width: `${(d.pageviews / recentMax) * 100}%` }} />
                  </div>
                  <span className="w-28 shrink-0 text-right tabular-nums text-zinc-500">
                    {d.uniques} uniq · {d.pageviews} views
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>
        <Card title={`Countries, last ${range.days} days`}>
          {countries.length === 0 ? (
            <Empty>No country data yet.</Empty>
          ) : (
            <div className="space-y-1.5">
              {countries.map(([code, count]) => (
                <div key={code} className="flex items-center gap-3 text-xs">
                  <span className="w-36 shrink-0 truncate text-zinc-400">
                    {flagEmoji(code)} <span className="text-zinc-500">{countryName(code)}</span>
                  </span>
                  <div className="h-4 flex-1 overflow-hidden rounded bg-white/[0.04]">
                    <div className="h-full rounded bg-accent/40" style={{ width: `${(count / countryMax) * 100}%` }} />
                  </div>
                  <span className="w-10 shrink-0 text-right tabular-nums text-zinc-500">{count}</span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </>
  );
}
