import type { Metadata } from "next";
import { isAdmin } from "@/lib/admin-auth";
import { MAX_STORED, readLaunches } from "@/lib/launches";
import { readReports } from "@/lib/reports";
import { readStats, type StatsStore } from "@/lib/stats";
import { getLiveCount } from "@/lib/presence";
import type { FunnelEvent } from "@/lib/funnel";
import { AdminLogin } from "@/components/admin/admin-login";
import { LogoutButton } from "@/components/admin/logout-button";
import { LiveTile } from "@/components/admin/live-tile";
import { ReportList } from "@/components/admin/report-list";
import { LaunchList } from "@/components/launch-list";

export const metadata: Metadata = {
  title: "Admin — CoinBlast",
  robots: { index: false, follow: false },
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** UTC day key, offset days back from today. */
function dayKey(nowMs: number, daysAgo: number): string {
  return new Date(nowMs - daysAgo * DAY_MS).toISOString().slice(0, 10);
}

function sumDays(stats: StatsStore, nowMs: number, days: number) {
  let pageviews = 0;
  let uniques = 0;
  for (let i = 0; i < days; i++) {
    const day = stats[dayKey(nowMs, i)];
    if (!day) continue;
    pageviews += day.pageviews;
    uniques += day.visitors.length;
  }
  return { pageviews, uniques };
}

/** Sums per-country unique visitors over the last `days` days, sorted desc. */
function sumCountries(
  stats: StatsStore,
  nowMs: number,
  days: number
): [string, number][] {
  const totals: Record<string, number> = {};
  for (let i = 0; i < days; i++) {
    const day = stats[dayKey(nowMs, i)];
    for (const [code, count] of Object.entries(day?.countries ?? {})) {
      totals[code] = (totals[code] ?? 0) + count;
    }
  }
  return Object.entries(totals).sort((a, b) => b[1] - a[1]);
}

function sumFunnel(
  stats: StatsStore,
  nowMs: number,
  days: number
): Record<FunnelEvent, number> {
  const totals: Record<FunnelEvent, number> = {
    step1_started: 0,
    quick_icon_used: 0,
    step2_reached: 0,
    step3_reached: 0,
    wallet_connect_click: 0,
    launch_clicked: 0,
    launch_insufficient_sol: 0,
    low_sol_rescue: 0,
    launch_declined: 0,
    launch_error: 0,
    launch_success: 0,
    copy_clicked: 0,
  };
  for (let i = 0; i < days; i++) {
    const funnel = stats[dayKey(nowMs, i)]?.funnel;
    if (!funnel) continue;
    for (const key of Object.keys(totals) as FunnelEvent[]) {
      totals[key] += funnel[key] ?? 0;
    }
  }
  return totals;
}

/** "NL" → 🇳🇱 via regional-indicator codepoints. */
function flagEmoji(code: string): string {
  return String.fromCodePoint(
    ...[...code].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65)
  );
}

const REGION_NAMES = new Intl.DisplayNames(["en"], { type: "region" });

function countryName(code: string): string {
  try {
    return REGION_NAMES.of(code) ?? code;
  } catch {
    return code;
  }
}

function Card({
  title,
  children,
}: {
  title?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-xl border border-white/10 bg-white/[0.03] p-6">
      {title && (
        <h2 className="mb-4 font-mono text-xs uppercase tracking-[0.2em] text-zinc-500">
          {title}
        </h2>
      )}
      {children}
    </section>
  );
}

function Tile({
  label,
  value,
  sub,
  accent,
}: {
  label: string;
  value: string | number;
  sub?: string;
  accent?: boolean;
}) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.03] p-5">
      <p className="text-xs text-zinc-500">{label}</p>
      <p
        className={`mt-1 text-2xl font-bold tabular-nums ${
          accent ? "text-accent" : ""
        }`}
      >
        {value}
      </p>
      {sub && <p className="mt-0.5 text-xs text-zinc-600">{sub}</p>}
    </div>
  );
}

function HealthDot({ ok, label }: { ok: boolean; label: string }) {
  return (
    <span className="flex items-center gap-1.5 text-xs text-zinc-400">
      <span className={ok ? "text-accent" : "text-red-400"}>
        {ok ? "✓" : "✗"}
      </span>
      {label}
    </span>
  );
}

export default async function AdminPage() {
  if (!(await isAdmin())) {
    return (
      <main className="flex-1 px-4">
        <AdminLogin />
      </main>
    );
  }

  const [launches, reports, stats, liveNow] = await Promise.all([
    readLaunches(),
    readReports(),
    readStats(),
    getLiveCount(),
  ]);

  const nowMs = new Date().getTime();
  const today = sumDays(stats, nowMs, 1);
  const week = sumDays(stats, nowMs, 7);
  const weekAgo = nowMs - 7 * DAY_MS;
  const launches7d = launches.filter((l) => l.createdAt >= weekAgo).length;
  // Approximate: visitor hashes rotate daily, so a multi-day visitor counts
  // more than once in the denominator.
  const conversion7d =
    week.uniques > 0 ? (launches7d / week.uniques) * 100 : null;
  const openReports = reports.filter((r) => r.status === "open").length;

  const chartDays = Array.from({ length: 14 }, (_, i) => {
    const key = dayKey(nowMs, 13 - i);
    const day = stats[key];
    return {
      key,
      pageviews: day?.pageviews ?? 0,
      uniques: day?.visitors.length ?? 0,
    };
  });
  const chartMax = Math.max(1, ...chartDays.map((d) => d.pageviews));

  const countries = sumCountries(stats, nowMs, 7).slice(0, 12);
  const countryMax = Math.max(1, ...countries.map(([, n]) => n));
  const funnel7d = sumFunnel(stats, nowMs, 7);
  const funnelBase = Math.max(1, week.uniques, funnel7d.step1_started);
  const funnelSteps: { label: string; count: number }[] = [
    { label: "Unique visitors", count: week.uniques },
    { label: "Started form (Step 1)", count: funnel7d.step1_started },
    { label: "Reached Details (Step 2)", count: funnel7d.step2_reached },
    { label: "Reached Review (Step 3)", count: funnel7d.step3_reached },
    { label: "Clicked Launch", count: funnel7d.launch_clicked },
    {
      label: "Token launched",
      count: Math.max(funnel7d.launch_success, launches7d),
    },
  ];
  const hasFunnelData = Object.values(funnel7d).some((n) => n > 0);

  const health = {
    blob: !!process.env.BLOB_READ_WRITE_TOKEN,
    pinata: !!process.env.PINATA_JWT,
    ai:
      !!process.env.AI_GATEWAY_API_KEY ||
      !!process.env.VERCEL ||
      !!process.env.VERCEL_OIDC_TOKEN,
    feeWallet: !!process.env.NEXT_PUBLIC_FEE_WALLET,
    network:
      process.env.NEXT_PUBLIC_NETWORK === "devnet" ? "devnet" : "mainnet",
  };

  return (
    <main className="mx-auto w-full max-w-4xl flex-1 space-y-6 px-4 py-10">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold tracking-tight">Admin</h1>
        <LogoutButton />
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <LiveTile initial={liveNow} />
        <Tile
          label="Visitors today"
          value={today.uniques}
          sub={`${today.pageviews} pageviews`}
        />
        <Tile
          label="Visitors, 7 days"
          value={week.uniques}
          sub={`${week.pageviews} pageviews`}
        />
        <Tile
          label="Tokens launched"
          value={launches.length}
          sub={
            launches.length >= MAX_STORED
              ? `registry caps at ${MAX_STORED}`
              : "all time"
          }
        />
        <Tile label="Launches, 7 days" value={launches7d} />
        <Tile
          label="Conversion, 7 days"
          value={conversion7d === null ? "—" : `${conversion7d.toFixed(1)}%`}
          accent={conversion7d !== null && conversion7d > 0}
          sub={
            conversion7d === null
              ? "no visitors recorded yet"
              : `${launches7d} launches / ${week.uniques} visitors`
          }
        />
        <Tile
          label="Open reports"
          value={openReports}
          accent={openReports > 0}
          sub={`${reports.length} total`}
        />
      </div>

      <Card title="Launch funnel — last 7 days">
        {!hasFunnelData && launches7d === 0 ? (
          <p className="text-sm text-zinc-600">
            Funnel tracking starts with this deploy — events appear here as
            visitors move through Steps 1 → 3.
          </p>
        ) : (
          <div className="space-y-4">
            <div className="space-y-2">
              {funnelSteps.map((step, i) => {
                const prev = i > 0 ? funnelSteps[i - 1].count : 0;
                const stepPct =
                  i > 0 && prev > 0
                    ? `${Math.min(100, Math.round((step.count / prev) * 100))}% of prev`
                    : "100%";
                return (
                  <div key={step.label} className="flex items-center gap-3 text-xs">
                    <span className="w-44 shrink-0 truncate text-zinc-300">
                      {step.label}
                    </span>
                    <div className="h-4 flex-1 overflow-hidden rounded bg-white/[0.04]">
                      <div
                        className="h-full rounded bg-accent/50"
                        style={{
                          width: `${Math.min(100, (step.count / funnelBase) * 100)}%`,
                        }}
                      />
                    </div>
                    <span className="w-28 shrink-0 text-right font-mono tabular-nums text-zinc-400">
                      <strong className="text-zinc-100">{step.count}</strong>{" "}
                      <span className="text-zinc-600">({stepPct})</span>
                    </span>
                  </div>
                );
              })}
            </div>

            <dl className="grid grid-cols-2 gap-2 border-t border-white/[0.07] pt-4 text-xs sm:grid-cols-3">
              {[
                ["Wallet connect clicks", funnel7d.wallet_connect_click],
                ["Quick icon used", funnel7d.quick_icon_used],
                ["Copied from /copy", funnel7d.copy_clicked],
                ["Insufficient SOL hits", funnel7d.launch_insufficient_sol],
                ["Low-SOL rescue used", funnel7d.low_sol_rescue],
                ["Wallet declined", funnel7d.launch_declined],
                ["Launch errors", funnel7d.launch_error],
              ].map(([label, val]) => (
                <div
                  key={label as string}
                  className="flex items-center justify-between rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2"
                >
                  <dt className="text-zinc-500">{label}</dt>
                  <dd className="font-mono font-semibold tabular-nums text-zinc-200">
                    {val}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        )}
      </Card>

      <Card title="Traffic — last 14 days">
        {week.pageviews === 0 && sumDays(stats, nowMs, 14).pageviews === 0 ? (
          <p className="text-sm text-zinc-600">
            No visits recorded yet — counting starts with this deploy.
          </p>
        ) : (
          <div className="space-y-1.5">
            {chartDays.map((d) => (
              <div key={d.key} className="flex items-center gap-3 text-xs">
                <span className="w-20 shrink-0 font-mono text-zinc-600">
                  {d.key.slice(5)}
                </span>
                <div className="h-4 flex-1 overflow-hidden rounded bg-white/[0.04]">
                  <div
                    className="h-full rounded bg-accent/40"
                    style={{ width: `${(d.pageviews / chartMax) * 100}%` }}
                  />
                </div>
                <span className="w-28 shrink-0 text-right tabular-nums text-zinc-500">
                  {d.uniques} uniq · {d.pageviews} views
                </span>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card title="Countries — last 7 days">
        {countries.length === 0 ? (
          <p className="text-sm text-zinc-600">
            No country data yet — counting starts with this deploy.
          </p>
        ) : (
          <div className="space-y-1.5">
            {countries.map(([code, count]) => (
              <div key={code} className="flex items-center gap-3 text-xs">
                <span className="w-36 shrink-0 truncate text-zinc-400">
                  {flagEmoji(code)}{" "}
                  <span className="text-zinc-500">{countryName(code)}</span>
                </span>
                <div className="h-4 flex-1 overflow-hidden rounded bg-white/[0.04]">
                  <div
                    className="h-full rounded bg-accent/40"
                    style={{ width: `${(count / countryMax) * 100}%` }}
                  />
                </div>
                <span className="w-16 shrink-0 text-right tabular-nums text-zinc-500">
                  {count}
                </span>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card title="Bug reports & questions">
        <ReportList initial={reports} />
      </Card>

      <Card title="Recent launches">
        {launches.length === 0 ? (
          <p className="text-sm text-zinc-600">No launches recorded yet.</p>
        ) : (
          <LaunchList launches={launches.slice(0, 20)} />
        )}
      </Card>

      <footer className="flex flex-wrap items-center gap-x-5 gap-y-2 px-1 pb-4">
        <HealthDot ok={health.blob} label="Blob storage" />
        <HealthDot ok={health.pinata} label="Pinata IPFS" />
        <HealthDot ok={health.ai} label="AI Gateway" />
        <HealthDot ok={health.feeWallet} label="Fee wallet" />
        <span className="rounded border border-white/10 px-1.5 py-0.5 text-[10px] uppercase text-zinc-500">
          {health.network}
        </span>
        <span className="text-xs text-zinc-600">
          data store: {health.blob ? "Vercel Blob" : "local file"}
        </span>
      </footer>
    </main>
  );
}
