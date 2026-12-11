import type { Metadata } from "next";
import Link from "next/link";
import { isAdmin } from "@/lib/admin-auth";
import { MAX_STORED, readLaunches } from "@/lib/launches";
import { readReports } from "@/lib/reports";
import { readStats, type StatsStore } from "@/lib/stats";
import { getLiveCount } from "@/lib/presence";
import type { FunnelEvent } from "@/lib/funnel";
import { explorerUrl } from "@/lib/network";
import { timeAgo } from "@/lib/time-ago";
import { AdminLogin } from "@/components/admin/admin-login";
import { LogoutButton } from "@/components/admin/logout-button";
import { LiveTile } from "@/components/admin/live-tile";
import { ReportList } from "@/components/admin/report-list";
import { TrafficChart, type ChartDay } from "@/components/admin/traffic-chart";
import { DemoSimPanel } from "@/components/admin/demo-sim-panel";

export const metadata: Metadata = {
  title: "Admin — CoinBlast",
  robots: { index: false, follow: false },
};

const DAY_MS = 24 * 60 * 60 * 1000;

function dayKey(nowMs: number, daysAgo: number): string {
  return new Date(nowMs - daysAgo * DAY_MS).toISOString().slice(0, 10);
}

function dayLabel(key: string): string {
  return new Date(`${key}T12:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function sumWindow(
  stats: StatsStore,
  nowMs: number,
  startDaysAgo: number,
  lengthDays: number
) {
  let pageviews = 0;
  let uniques = 0;
  for (let i = startDaysAgo; i < startDaysAgo + lengthDays; i++) {
    const day = stats[dayKey(nowMs, i)];
    if (!day) continue;
    pageviews += day.pageviews;
    uniques += day.visitors.length;
  }
  return { pageviews, uniques };
}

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

function deltaPct(current: number, previous: number): number | null {
  if (previous <= 0) return null;
  return Math.round(((current - previous) / previous) * 100);
}

function DeltaBadge({ delta }: { delta: number | null }) {
  if (delta === null) return null;
  const positive = delta >= 0;
  return (
    <span
      className={`rounded-md px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${
        positive
          ? "bg-accent/15 text-accent"
          : "bg-red-500/15 text-red-400"
      }`}
    >
      {positive ? `+${delta}%` : `${delta}%`}
    </span>
  );
}

function MiniSparkline({ values }: { values: number[] }) {
  const max = Math.max(1, ...values);
  const w = 96;
  const h = 28;
  const pts = values
    .map((v, i) => {
      const x = (i / Math.max(1, values.length - 1)) * w;
      const y = h - 3 - (v / max) * (h - 6);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-7 w-24 shrink-0" aria-hidden>
      <polyline
        fill="none"
        stroke="#00dc72"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={pts}
      />
    </svg>
  );
}

function HealthPill({ ok, label }: { ok: boolean; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.07] bg-[#161a22] px-2.5 py-1 text-[11px] text-zinc-300">
      <span
        className={`size-1.5 rounded-full ${ok ? "bg-accent" : "bg-red-400"}`}
      />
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
  const today = sumWindow(stats, nowMs, 0, 1);
  const week = sumWindow(stats, nowMs, 0, 7);
  const prevWeek = sumWindow(stats, nowMs, 7, 7);

  const dayAgo = nowMs - DAY_MS;
  const weekAgo = nowMs - 7 * DAY_MS;
  const twoWeeksAgo = nowMs - 14 * DAY_MS;
  const launchesToday = launches.filter((l) => l.createdAt >= dayAgo).length;
  const launches7d = launches.filter((l) => l.createdAt >= weekAgo).length;
  const launchesPrev7d = launches.filter(
    (l) => l.createdAt >= twoWeeksAgo && l.createdAt < weekAgo
  ).length;

  const conversion7d =
    week.uniques > 0 ? (launches7d / week.uniques) * 100 : null;
  const conversionPrev7d =
    prevWeek.uniques > 0 ? (launchesPrev7d / prevWeek.uniques) * 100 : null;

  const visitorsDelta = deltaPct(week.uniques, prevWeek.uniques);
  const launchesDelta = deltaPct(launches7d, launchesPrev7d);
  const conversionDelta =
    conversion7d !== null && conversionPrev7d !== null && conversionPrev7d > 0
      ? Math.round(((conversion7d - conversionPrev7d) / conversionPrev7d) * 100)
      : null;

  const openReports = reports.filter((r) => r.status === "open").length;

  // Map launches per UTC day for the 30-day interactive chart
  const launchesByDay = new Map<string, number>();
  for (const l of launches) {
    const key = new Date(l.createdAt).toISOString().slice(0, 10);
    launchesByDay.set(key, (launchesByDay.get(key) ?? 0) + 1);
  }

  const chart30d: ChartDay[] = Array.from({ length: 30 }, (_, i) => {
    const key = dayKey(nowMs, 29 - i);
    const day = stats[key];
    return {
      key,
      label: dayLabel(key),
      uniques: day?.visitors.length ?? 0,
      pageviews: day?.pageviews ?? 0,
      launches: launchesByDay.get(key) ?? 0,
    };
  });

  const spark7d = chart30d.slice(-7).map((d) => d.uniques);

  const countries = sumCountries(stats, nowMs, 7).slice(0, 8);
  const countryTotal = countries.reduce((s, [, n]) => s + n, 0) || 1;

  const funnel7d = sumFunnel(stats, nowMs, 7);
  const launchedCount7d = Math.max(funnel7d.launch_success, launches7d);
  const funnelBase = Math.max(1, week.uniques, funnel7d.step1_started);

  const funnelSteps: { label: string; count: number }[] = [
    { label: "Unique visitors", count: week.uniques },
    { label: "Started form (Step 1)", count: funnel7d.step1_started },
    { label: "Reached Details (Step 2)", count: funnel7d.step2_reached },
    { label: "Reached Review (Step 3)", count: funnel7d.step3_reached },
    { label: "Clicked Launch", count: funnel7d.launch_clicked },
    { label: "Token launched", count: launchedCount7d },
  ];

  // Exactly 8 signal tiles (2x4 on desktop, 2x4 on mobile — zero orphan tiles)
  const signalMetrics: { label: string; value: number; tone?: "accent" | "warn" | "danger" }[] = [
    { label: "Connect clicks", value: funnel7d.wallet_connect_click },
    { label: "Quick icon used", value: funnel7d.quick_icon_used, tone: "accent" },
    { label: "Copied from /copy", value: funnel7d.copy_clicked, tone: "accent" },
    { label: "Launches (7d)", value: launchedCount7d, tone: "accent" },
    {
      label: "Insufficient SOL",
      value: funnel7d.launch_insufficient_sol,
      tone: funnel7d.launch_insufficient_sol > 0 ? "warn" : undefined,
    },
    { label: "Low-SOL rescues", value: funnel7d.low_sol_rescue, tone: "accent" },
    {
      label: "Wallet declined",
      value: funnel7d.launch_declined,
      tone: funnel7d.launch_declined > 0 ? "warn" : undefined,
    },
    {
      label: "Launch errors",
      value: funnel7d.launch_error,
      tone: funnel7d.launch_error > 0 ? "danger" : undefined,
    },
  ];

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
    <main className="mx-auto w-full max-w-6xl flex-1 space-y-6 px-4 py-8 sm:px-6 sm:py-10">
      {/* ——— Top Command Header ——— */}
      <div className="flex flex-col gap-4 border-b border-white/[0.07] pb-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-zinc-100">
              Command Center
            </h1>
            <span className="rounded-md border border-white/[0.08] bg-[#161a22] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
              {health.network}
            </span>
          </div>
          <p className="mt-1 text-xs text-zinc-500">
            Real-time traffic, launch funnel, and support triage for
            coinblast.fun
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/admin/demo"
            className="btn-subtle h-9 px-3.5 text-xs"
          >
            Demo 2.0 →
          </Link>
          <LiveTile initial={liveNow} />
          <LogoutButton />
        </div>
      </div>

      {/* ——— Balanced 4-Column KPI Strip ——— */}
      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <div className="surface-card flex flex-col justify-between p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-zinc-400">
              Visitors (7d)
            </span>
            <DeltaBadge delta={visitorsDelta} />
          </div>
          <div className="mt-3 flex items-end justify-between gap-2">
            <div>
              <p className="font-mono text-2xl font-bold tabular-nums text-zinc-100 sm:text-3xl">
                {week.uniques.toLocaleString("en-US")}
              </p>
              <p className="mt-1 text-xs text-zinc-500">
                <strong className="font-mono text-zinc-300">
                  {today.uniques}
                </strong>{" "}
                today · {week.pageviews} views
              </p>
            </div>
            <div className="hidden sm:block">
              <MiniSparkline values={spark7d} />
            </div>
          </div>
        </div>

        <div className="surface-card flex flex-col justify-between p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-zinc-400">
              Tokens Launched
            </span>
            <DeltaBadge delta={launchesDelta} />
          </div>
          <div className="mt-3">
            <p className="font-mono text-2xl font-bold tabular-nums text-zinc-100 sm:text-3xl">
              {launches.length.toLocaleString("en-US")}
            </p>
            <p className="mt-1 text-xs text-zinc-500">
              <strong className="font-mono text-accent">+{launches7d}</strong>{" "}
              last 7d · {launchesToday} today
              {launches.length >= MAX_STORED ? ` (cap ${MAX_STORED})` : ""}
            </p>
          </div>
        </div>

        <div className="surface-card flex flex-col justify-between p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-zinc-400">
              Conversion (7d)
            </span>
            <DeltaBadge delta={conversionDelta} />
          </div>
          <div className="mt-3">
            <p className="font-mono text-2xl font-bold tabular-nums text-accent sm:text-3xl">
              {conversion7d === null ? "—" : `${conversion7d.toFixed(1)}%`}
            </p>
            <p className="mt-1 text-xs text-zinc-500">
              {launches7d} launches / {week.uniques} visitors
            </p>
          </div>
        </div>

        <a
          href="#reports"
          className="surface-card flex flex-col justify-between p-5 transition-colors hover:border-white/[0.16]"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-zinc-400">
              Open Reports
            </span>
            {openReports > 0 ? (
              <span className="rounded-md bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-amber-300">
                Action
              </span>
            ) : (
              <span className="rounded-md bg-accent/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-accent">
                Clear
              </span>
            )}
          </div>
          <div className="mt-3">
            <p
              className={`font-mono text-2xl font-bold tabular-nums sm:text-3xl ${
                openReports > 0 ? "text-amber-300" : "text-zinc-100"
              }`}
            >
              {openReports}
            </p>
            <p className="mt-1 text-xs text-zinc-500">
              {reports.length} total · view inbox ↓
            </p>
          </div>
        </a>
      </div>

      {/* ——— Presentation Mode · CoinBlast 2.0 Simulation Studio ——— */}
      <DemoSimPanel />

      {/* ——— Full-width Interactive Traffic & Launches Chart ——— */}
      <TrafficChart days={chart30d} />

      {/* ——— Row 2: Conversion Funnel (7 cols) + Top Countries (5 cols) ——— */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="surface-card p-5 sm:p-6 lg:col-span-7">
          <div className="flex items-baseline justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">
                Launch funnel
              </h2>
              <p className="mt-0.5 text-xs text-zinc-500">
                Last 7 days · step-to-step progression
              </p>
            </div>
            <span className="font-mono text-[11px] text-zinc-500">
              7D WINDOW
            </span>
          </div>

          <div className="mt-5 space-y-2.5">
            {funnelSteps.map((step, i) => {
              const prev = i > 0 ? funnelSteps[i - 1].count : 0;
              // Never show misleading "100%" when previous step is 0
              const pctText =
                i === 0
                  ? "100%"
                  : prev > 0
                    ? `${Math.min(100, Math.round((step.count / prev) * 100))}%`
                    : "—";
              const barPct =
                step.count > 0
                  ? Math.max(2, Math.min(100, (step.count / funnelBase) * 100))
                  : 0;

              return (
                <div key={step.label} className="grid gap-1">
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="text-zinc-300">{step.label}</span>
                    <span className="font-mono tabular-nums">
                      <strong className="text-zinc-100">{step.count}</strong>
                      <span className="ml-2 inline-block w-10 text-right text-zinc-500">
                        {pctText}
                      </span>
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[#1a1e26]">
                    <div
                      className="h-full rounded-full bg-accent/80 transition-all"
                      style={{ width: `${barPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Balanced 2x4 friction & discovery signals */}
          <dl className="mt-6 grid grid-cols-2 gap-2 border-t border-white/[0.07] pt-5 sm:grid-cols-4">
            {signalMetrics.map((m) => (
              <div
                key={m.label}
                className="rounded-lg border border-white/[0.06] bg-[#0e1116] px-3 py-2.5"
              >
                <dt className="truncate text-[11px] text-zinc-500">
                  {m.label}
                </dt>
                <dd
                  className={`mt-1 font-mono text-base font-bold tabular-nums ${
                    m.tone === "danger"
                      ? "text-red-400"
                      : m.tone === "warn"
                        ? "text-amber-300"
                        : m.tone === "accent" && m.value > 0
                          ? "text-accent"
                          : "text-zinc-200"
                  }`}
                >
                  {m.value}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="surface-card flex flex-col p-5 sm:p-6 lg:col-span-5">
          <div className="flex items-baseline justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">
                Top countries
              </h2>
              <p className="mt-0.5 text-xs text-zinc-500">
                Unique visitors · last 7 days
              </p>
            </div>
            <span className="font-mono text-[11px] text-zinc-500">
              {countries.length} REGIONS
            </span>
          </div>

          {countries.length === 0 ? (
            <div className="mt-5 flex flex-1 items-center justify-center rounded-lg border border-white/[0.06] bg-[#0e1116] py-10 text-xs text-zinc-500">
              No country data recorded yet.
            </div>
          ) : (
            <ul className="mt-5 space-y-3">
              {countries.map(([code, count]) => {
                const share = Math.round((count / countryTotal) * 100);
                return (
                  <li key={code} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-3 text-xs">
                      <span className="flex min-w-0 items-center gap-2 truncate text-zinc-200">
                        <span>{flagEmoji(code)}</span>
                        <span className="truncate">{countryName(code)}</span>
                      </span>
                      <span className="shrink-0 font-mono tabular-nums text-zinc-400">
                        <strong className="text-zinc-100">{count}</strong>
                        <span className="ml-2 inline-block w-9 text-right text-zinc-500">
                          {share}%
                        </span>
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#1a1e26]">
                      <div
                        className="h-full rounded-full bg-zinc-400/70"
                        style={{ width: `${Math.max(3, share)}%` }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {/* ——— Row 3: Reports Inbox (7 cols) + Recent Launches (5 cols) ——— */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section
          id="reports"
          className="surface-card scroll-mt-24 p-5 sm:p-6 lg:col-span-7"
        >
          <div className="mb-4 flex items-baseline justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">
                Bug reports &amp; questions
              </h2>
              <p className="mt-0.5 text-xs text-zinc-500">
                Submitted from the site footer
              </p>
            </div>
          </div>
          <ReportList initial={reports} />
        </section>

        <section className="surface-card flex flex-col p-5 sm:p-6 lg:col-span-5">
          <div className="mb-4 flex items-baseline justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">
                Recent launches
              </h2>
              <p className="mt-0.5 text-xs text-zinc-500">
                Latest tokens minted on CoinBlast
              </p>
            </div>
            <Link
              href="/launches"
              className="text-xs text-zinc-400 transition-colors hover:text-accent"
            >
              View all →
            </Link>
          </div>

          {launches.length === 0 ? (
            <div className="flex flex-1 items-center justify-center rounded-lg border border-white/[0.06] bg-[#0e1116] py-10 text-xs text-zinc-500">
              No launches recorded yet.
            </div>
          ) : (
            <ul className="max-h-[460px] divide-y divide-white/[0.06] overflow-y-auto pr-1">
              {launches.slice(0, 15).map((l) => (
                <li
                  key={l.mint}
                  className="flex items-center justify-between gap-3 py-2.5 first:pt-0"
                >
                  <Link
                    href={`/coin/${l.mint}`}
                    className="flex min-w-0 flex-1 items-center gap-2.5 group"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={l.image}
                      alt=""
                      className="size-8 shrink-0 rounded-lg border border-white/[0.08] bg-[#1a1e26] object-cover"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-zinc-100 group-hover:text-accent">
                        {l.name}{" "}
                        <span className="font-mono text-accent">
                          ${l.symbol}
                        </span>
                      </p>
                      <p className="font-mono text-[11px] text-zinc-500">
                        {timeAgo(l.createdAt)} ago ·{" "}
                        {l.creator.slice(0, 4)}…{l.creator.slice(-4)}
                      </p>
                    </div>
                  </Link>
                  <a
                    href={explorerUrl(`token/${l.mint}`, l.network)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-secondary h-7 shrink-0 px-2.5 text-[11px]"
                  >
                    Solscan ↗
                  </a>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* ——— System Health Bar ——— */}
      <div className="surface-card flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <span className="font-mono text-[11px] uppercase tracking-wider text-zinc-500">
          System status
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <HealthPill ok={health.blob} label="Blob storage" />
          <HealthPill ok={health.pinata} label="Pinata IPFS" />
          <HealthPill ok={health.ai} label="AI Gateway" />
          <HealthPill ok={health.feeWallet} label="Fee wallet" />
        </div>
      </div>
    </main>
  );
}
