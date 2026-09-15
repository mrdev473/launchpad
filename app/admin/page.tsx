import type { Metadata } from "next";
import { isAdmin } from "@/lib/admin-auth";
import { readLaunches } from "@/lib/launches";
import { readReports } from "@/lib/reports";
import { readStats, type StatsStore } from "@/lib/stats";
import { getCreditsSummary } from "@/lib/credits";
import { getLiveCount } from "@/lib/presence";
import { DEPOSIT_SOL } from "@/lib/credits-config";
import { AdminLogin } from "@/components/admin/admin-login";
import { LogoutButton } from "@/components/admin/logout-button";
import { LiveTile } from "@/components/admin/live-tile";
import { ReportList } from "@/components/admin/report-list";
import { LaunchList } from "@/components/launch-list";
import { getRevenueSummary } from "@/lib/revenue";
import { readVaults } from "@/lib/jobs/claim-fees";
import { serverConnection } from "@/lib/server-rpc";
import { explorerUrl } from "@/lib/network";
import { timeAgo } from "@/lib/time-ago";
import { fmtUsd } from "@/lib/format";
import { adminCoins, adminCreators, hotWallets, launchFunnel, launchesByDay, revenueByDay, unclaimedPoolFees, volumeSummary, type FunnelWindow } from "@/lib/admin-data";
import { shortAddr } from "@/lib/format";
import { DayChart } from "@/components/admin/day-chart";
import { CoinsTable } from "@/components/admin/coins-table";

export const metadata: Metadata = {
  title: "Admin — CoinFast",
  robots: { index: false, follow: false },
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** Epoch ms `days` days ago. Kept out of the component body: the React
 *  purity lint forbids Date.now() during render (harmless in a server
 *  component, but the rule cannot tell). */
function msAgo(days: number): number {
  return Date.now() - days * DAY_MS;
}

/** UTC day key, offset days back from today. */
function dayKey(daysAgo: number): string {
  return new Date(Date.now() - daysAgo * DAY_MS).toISOString().slice(0, 10);
}

function sumDays(stats: StatsStore, days: number) {
  let pageviews = 0;
  let uniques = 0;
  for (let i = 0; i < days; i++) {
    const day = stats[dayKey(i)];
    if (!day) continue;
    pageviews += day.pageviews;
    uniques += day.visitors.length;
  }
  return { pageviews, uniques };
}

/** Sums per-country unique visitors over the last `days` days, sorted desc. */
function sumCountries(stats: StatsStore, days: number): [string, number][] {
  const totals: Record<string, number> = {};
  for (let i = 0; i < days; i++) {
    const day = stats[dayKey(i)];
    for (const [code, count] of Object.entries(day?.countries ?? {})) {
      totals[code] = (totals[code] ?? 0) + count;
    }
  }
  return Object.entries(totals).sort((a, b) => b[1] - a[1]);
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

/** One funnel column: started → paid → live, with the leaks called out. */
function FunnelRow({ name, n, of, tone = "" }: { name: string; n: number; of: number; tone?: string }) {
  const pct = of > 0 ? `${Math.round((n / of) * 100)}%` : "—";
  return (
    <div className="flex items-center justify-between">
      <span className="text-zinc-500">{name}</span>
      <span className={`font-mono tabular-nums ${tone || "text-zinc-200"}`}>{n} <span className="text-zinc-600">{pct}</span></span>
    </div>
  );
}

function Funnel({ label, w }: { label: string; w: FunnelWindow }) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4 text-xs">
      <p className="mb-2 font-mono text-[10px] uppercase tracking-[0.15em] text-zinc-500">{label}</p>
      <div className="space-y-1">
        <FunnelRow name="Started a launch" n={w.started} of={w.started} />
        <FunnelRow name="Paid" n={w.paid} of={w.started} />
        <FunnelRow name="Coin live" n={w.done} of={w.started} tone="text-accent" />
        <FunnelRow name="Left before paying" n={w.abandoned} of={w.started} tone="text-zinc-400" />
        <FunnelRow name="Failed" n={w.failed} of={w.started} tone={w.failed ? "text-red-300" : "text-zinc-400"} />
        <FunnelRow name="Refunded" n={w.refunded} of={w.started} tone="text-zinc-400" />
        {w.inFlight > 0 && <FunnelRow name="Stuck in progress" n={w.inFlight} of={w.started} tone="text-warn" />}
      </div>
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

  const [launches, reports, stats, credits, liveNow, revenue, vaults, byDay, volume, wallets, poolFees, coins, launchDays, creators, funnel] = await Promise.all([
    readLaunches(),
    readReports(),
    readStats(),
    getCreditsSummary(),
    getLiveCount(),
    getRevenueSummary().catch(() => null),
    readVaults(serverConnection("mainnet-beta")).catch(() => null),
    revenueByDay(30).catch(() => []),
    volumeSummary().catch(() => null),
    hotWallets().catch(() => []),
    unclaimedPoolFees().catch(() => null),
    adminCoins().catch(() => []),
    launchesByDay(30).catch(() => []),
    adminCreators().catch(() => []),
    launchFunnel().catch(() => null),
  ]);
  const curveCount = launches.filter((l) => l.kind === "curve").length;
  const graduatedCount = coins.filter((c) => c.status === "graduated").length;
  const earned30d = byDay.reduce((s, d) => s + d.curveSol + d.lpSol, 0);

  const today = sumDays(stats, 1);
  const week = sumDays(stats, 7);
  const weekAgo = msAgo(7);
  const launches7d = launches.filter((l) => l.createdAt >= weekAgo).length;
  // Approximate: visitor hashes rotate daily, so a multi-day visitor counts
  // more than once in the denominator.
  const conversion7d =
    week.uniques > 0 ? (launches7d / week.uniques) * 100 : null;
  const openReports = reports.filter((r) => r.status === "open").length;

  const chartDays = Array.from({ length: 14 }, (_, i) => {
    const key = dayKey(13 - i);
    const day = stats[key];
    return {
      key,
      pageviews: day?.pageviews ?? 0,
      uniques: day?.visitors.length ?? 0,
    };
  });
  const chartMax = Math.max(1, ...chartDays.map((d) => d.pageviews));

  const countries = sumCountries(stats, 7).slice(0, 12);
  const countryMax = Math.max(1, ...countries.map(([, n]) => n));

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
          sub="all time"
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
        <Tile
          label="AI credits outstanding"
          value={credits.totalCredits}
          sub={`${credits.totalDeposits} deposits · ${(
            credits.totalDeposits * DEPOSIT_SOL
          ).toFixed(2)} SOL revenue`}
        />
      </div>

      <Card title="Money (SOL)">
        {!revenue ? (
          <p className="text-sm text-zinc-600">Revenue tables unavailable.</p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Tile label="Earned, 24h" value={revenue.claimedSol.day.toFixed(4)} accent={revenue.claimedSol.day > 0} sub="platform fees claimed" />
              <Tile label="Earned, 7 days" value={revenue.claimedSol.week.toFixed(4)} />
              <Tile label="Earned, 30 days" value={earned30d.toFixed(4)} sub="curve + graduated pools" />
              <Tile label="Earned, lifetime" value={revenue.claimedSol.lifetime.toFixed(4)} sub={`≈ $${revenue.claimedUsdLifetime.toFixed(2)} at claim time`} />
              <Tile label="Swept to your wallet" value={revenue.sweptSolLifetime.toFixed(4)} sub="lifetime" />
              <Tile label="Waiting in fee vault" value={vaults ? vaults.platformVaultSol.toFixed(4) : "—"} sub="claimed every 15 min" />
              <Tile label="Owed to creators" value={vaults ? vaults.launcherCreatorVaultSol.toFixed(4) : "—"} sub="paid every 6 h" />
              {vaults?.tokenVaults.map((v) => (
                <Tile key={v.symbol} label={`Waiting in ${v.symbol} vaults`} value={`${v.platform.toLocaleString("en-US", { maximumFractionDigits: 2 })} ${v.symbol}`} sub={`+ ${v.creators.toLocaleString("en-US", { maximumFractionDigits: 2 })} owed to creators`} />
              ))}
              <Tile label="Paid to creators" value={revenue.creatorPaidSol.toFixed(4)} sub="lifetime" accent={revenue.creatorPaidSol > 0} />
              <Tile label="Volume traded, 24h" value={volume ? fmtUsd(volume.day, { compact: true }) : "—"} sub="sum of every coin's 24h" />
              <Tile label="Volume traded, 7 days" value={volume ? `${volume.weekSolImplied.toFixed(1)} SOL` : "—"} sub="implied by fees (÷ 0.50%)" />
              <Tile label="Volume traded, lifetime" value={volume ? `${volume.lifetimeSolImplied.toFixed(1)} SOL` : "—"} sub="implied by fees (÷ 0.50%)" />
              <Tile label="Graduated" value={graduatedCount} sub={poolFees ? `${poolFees.positions} locked pools · $${poolFees.usd.toFixed(2)} fees waiting` : `${curveCount} curve coins`} />
            </div>

            <div className="mt-5">
              <p className="mb-2 font-mono text-[10px] uppercase tracking-[0.15em] text-zinc-500">Fees per day — last 30 days</p>
              <DayChart
                days={byDay.map((d) => d.day)}
                series={[
                  { label: "curve fees (ours)", color: "#00e57a", values: byDay.map((d) => d.curveSol) },
                  { label: "graduated-pool fees (ours)", color: "#14b8a6", values: byDay.map((d) => d.lpSol) },
                  { label: "paid to creators", color: "rgba(255,255,255,0.22)", values: byDay.map((d) => d.creatorSol) },
                ]}
                format={(v) => `${v.toFixed(4)} SOL`}
              />
            </div>

            {wallets.length > 0 && (
              <div className="mt-5">
                <p className="mb-2 font-mono text-[10px] uppercase tracking-[0.15em] text-zinc-500">Hot wallets</p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {wallets.map((w) => {
                    const low = w.sol < w.low;
                    return (
                      <div key={w.address} className={`rounded-lg border px-3 py-2.5 text-xs ${low ? "border-red-500/40 bg-red-500/10" : "border-white/10 bg-white/[0.02]"}`}>
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-zinc-200">{w.name}</span>
                          <span className={`font-mono font-bold ${low ? "text-red-300" : "text-zinc-100"}`}>{w.sol.toFixed(4)} SOL</span>
                        </div>
                        <p className="mt-0.5 text-zinc-500">{w.note}</p>
                        <a className="mt-1 block truncate font-mono text-[10px] text-zinc-600 hover:text-accent" href={explorerUrl(`account/${w.address}`, "mainnet-beta")} target="_blank" rel="noopener noreferrer">{w.address}</a>
                        {low && <p className="mt-1 font-semibold text-red-300">Low — send at least {w.low} SOL</p>}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <p className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.15em] text-zinc-500">Recent claims</p>
                {revenue.claims.length === 0 ? (
                  <p className="text-xs text-zinc-600">None yet.</p>
                ) : (
                  <ul className="space-y-1 text-xs">
                    {revenue.claims.map((c) => (
                      <li key={c.signature} className="flex justify-between gap-2">
                        <a className="font-mono text-zinc-400 hover:text-accent" href={explorerUrl(`tx/${c.signature}`, "mainnet-beta")} target="_blank" rel="noopener noreferrer">{c.signature.slice(0, 10)}… · {c.source}</a>
                        <span className="font-mono text-zinc-200">{c.amountSol.toFixed(4)} SOL <span className="text-zinc-600">{timeAgo(c.at)}</span></span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div>
                <p className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.15em] text-zinc-500">Creator payouts</p>
                {revenue.creatorPayouts.length === 0 ? (
                  <p className="text-xs text-zinc-600">None yet.</p>
                ) : (
                  <ul className="space-y-1 text-xs">
                    {revenue.creatorPayouts.map((p, i) => (
                      <li key={`${p.signature}-${i}`} className="flex justify-between gap-2">
                        <a className="font-mono text-zinc-400 hover:text-accent" href={explorerUrl(`tx/${p.signature}`, "mainnet-beta")} target="_blank" rel="noopener noreferrer">{p.creator.slice(0, 6)}… · {p.mint.slice(0, 6)}…</a>
                        <span className="font-mono text-zinc-200">{p.amountSol.toFixed(4)} SOL <span className="text-zinc-600">{timeAgo(p.at)}</span></span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div>
                <p className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.15em] text-zinc-500">Job runs</p>
                <ul className="space-y-1 text-xs">
                  {revenue.lastRuns.map((r, i) => (
                    <li key={i} className="flex justify-between gap-2">
                      <span className="font-mono text-zinc-400">{r.job} <span className={r.ok === false ? "text-red-400" : r.ok ? "text-accent" : "text-zinc-600"}>{r.ok === null ? "…" : r.ok ? "ok" : "failed"}</span></span>
                      <span className="text-zinc-600" title={r.error ?? r.stats ?? ""}>{timeAgo(r.at)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </>
        )}
      </Card>

      <Card title="Coins">
        <p className="mb-2 font-mono text-[10px] uppercase tracking-[0.15em] text-zinc-500">Launches per day — last 30 days</p>
        <DayChart days={launchDays.map((d) => d.day)} series={[{ label: "launches", color: "#00e57a", values: launchDays.map((d) => d.count) }]} format={(v) => `${Math.round(v)}`} height={80} />
        <div className="mt-5">
          <CoinsTable coins={coins} />
        </div>
      </Card>

      <Card title="Creators">
        {creators.length === 0 ? (
          <p className="text-sm text-zinc-600">No creators yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-xs">
              <thead className="text-left font-mono text-[10px] uppercase tracking-[0.15em] text-zinc-500">
                <tr>
                  <th className="py-2 pr-2 font-medium">Creator</th>
                  <th className="py-2 pr-2 text-right font-medium">Coins</th>
                  <th className="py-2 pr-2 text-right font-medium">Vol 24h</th>
                  <th className="py-2 pr-2 text-right font-medium">Paid out</th>
                  <th className="py-2 pr-2 text-right font-medium">Waiting</th>
                  <th className="py-2 text-right font-medium">Last payout</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {creators.slice(0, 25).map((c) => (
                  <tr key={c.creator}>
                    <td className="py-2 pr-2">
                      <a className="font-mono text-zinc-300 hover:text-accent" href={explorerUrl(`account/${c.creator}`, "mainnet-beta")} target="_blank" rel="noopener noreferrer">{shortAddr(c.creator, 6)}</a>
                    </td>
                    <td className="py-2 pr-2 text-right font-mono tabular-nums text-zinc-300">{c.coins}</td>
                    <td className="py-2 pr-2 text-right font-mono tabular-nums text-zinc-300">{fmtUsd(c.volume24hUsd, { compact: true })}</td>
                    <td className={`py-2 pr-2 text-right font-mono tabular-nums ${c.paidSol > 0 ? "text-accent" : "text-zinc-500"}`}>{c.paidSol.toFixed(4)} SOL</td>
                    <td className="py-2 pr-2 text-right font-mono tabular-nums text-zinc-400" title="earned but under the 0.001 SOL payout minimum">{c.carriedSol > 0 ? `${c.carriedSol.toFixed(4)} SOL` : "—"}</td>
                    <td className="py-2 text-right text-zinc-500">{c.lastPaidAt ? timeAgo(c.lastPaidAt) : "never"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card title="Launch funnel">
        {!funnel ? (
          <p className="text-sm text-zinc-600">Launch records unavailable.</p>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Funnel label="Today" w={funnel.today} />
              <Funnel label="7 days" w={funnel.week} />
              <Funnel label="All time" w={funnel.all} />
            </div>
            <div className="mt-5">
              <p className="mb-2 font-mono text-[10px] uppercase tracking-[0.15em] text-zinc-500">Failed, refunded or stuck</p>
              {funnel.failed.length === 0 ? (
                <p className="text-xs text-zinc-600">None. Every paid launch went through.</p>
              ) : (
                <ul className="space-y-1.5 text-xs">
                  {funnel.failed.map((f) => (
                    <li key={f.id} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 rounded-lg border border-white/[0.06] px-3 py-2">
                      <span>
                        <span className={`mr-2 rounded px-1.5 py-px font-mono text-[10px] uppercase ${f.status === "refunded" ? "bg-white/10 text-zinc-300" : f.status === "failed" ? "bg-red-500/15 text-red-300" : "bg-warn/15 text-warn"}`}>{f.status}</span>
                        <span className="font-semibold text-zinc-200">{f.name}</span> <span className="font-mono text-zinc-500">${f.symbol}</span>
                        <span className="text-zinc-600"> · {shortAddr(f.creator)} · {f.costSol.toFixed(3)} SOL · {timeAgo(f.at)}</span>
                      </span>
                      <span className="flex gap-3 font-mono text-[10px]">
                        {f.paymentSig && <a className="text-zinc-500 hover:text-accent" href={explorerUrl(`tx/${f.paymentSig}`, "mainnet-beta")} target="_blank" rel="noopener noreferrer">payment</a>}
                        {f.refundSig && <a className="text-zinc-500 hover:text-accent" href={explorerUrl(`tx/${f.refundSig}`, "mainnet-beta")} target="_blank" rel="noopener noreferrer">refund</a>}
                        {f.status === "failed" && !f.refundSig && <span className="text-red-300">not refunded</span>}
                      </span>
                      {f.error && <p className="w-full truncate text-zinc-500" title={f.error}>{f.error}</p>}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}
      </Card>

      <Card title="Traffic — last 14 days">
        {week.pageviews === 0 && sumDays(stats, 14).pageviews === 0 ? (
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
