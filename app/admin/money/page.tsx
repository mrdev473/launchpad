import { isAdmin } from "@/lib/admin-auth";
import { getRevenueSummary, solOf, sumUsd, type Money } from "@/lib/revenue";
import { readVaults } from "@/lib/jobs/claim-fees";
import { serverConnection } from "@/lib/server-rpc";
import { revenueByDay, unclaimedPoolFees, volumeSummary } from "@/lib/admin-data";
import { approxUsd, fmtAmount, othersLine } from "@/lib/admin/format";
import { fmtUsd, shortAddr } from "@/lib/format";
import { explorerUrl } from "@/lib/network";
import { timeAgo } from "@/lib/time-ago";
import { DayChart } from "@/components/admin/day-chart";
import { Card, Empty, ExtLink, PageHeader, Section, Tile, Tiles } from "@/components/admin/ui";
import { RangeSwitch } from "@/components/admin/range-switch";
import { ExportLink } from "@/components/admin/export-link";
import { parseRange } from "@/lib/admin/range";

function EarnedTile({ label, rows, sub }: { label: string; rows: Money[]; sub?: string }) {
  const sol = solOf(rows);
  const line = [approxUsd(sumUsd(rows)), othersLine(rows)].filter(Boolean).join(" · ");
  return <Tile label={label} value={fmtAmount(sol.amount, "SOL")} sub={line || sub} tone={sol.amount > 0 ? "good" : "neutral"} title={line} />;
}

/** Where the money is: earned, waiting in vaults, owed and paid to creators, volume. */
export default async function MoneyPage({ searchParams }: { searchParams: Promise<{ range?: string | string[] }> }) {
  if (!(await isAdmin())) return null;
  const range = parseRange((await searchParams).range);

  const [revenue, vaults, byDay, volume, poolFees] = await Promise.all([
    getRevenueSummary().catch(() => null),
    readVaults(serverConnection("mainnet-beta")).catch(() => null),
    revenueByDay(range.days).catch(() => []),
    volumeSummary().catch(() => null),
    unclaimedPoolFees().catch(() => null),
  ]);

  if (!revenue) {
    return (
      <>
        <PageHeader title="Money" />
        <Card>
          <Empty>Revenue tables unavailable.</Empty>
        </Card>
      </>
    );
  }

  const paidSol = solOf(revenue.creatorPaid);

  return (
    <>
      <PageHeader title="Money" description="Platform fees we keep, shown per currency. SOL first, other pairs underneath." />

      <Section title="Earned">
        <Tiles>
          <EarnedTile label="Last 24 hours" rows={revenue.earned.day} sub="platform fees claimed" />
          <EarnedTile label="Last 7 days" rows={revenue.earned.week} />
          <EarnedTile label="Last 30 days" rows={revenue.earned.month} />
          <EarnedTile label="Lifetime" rows={revenue.earned.lifetime} />
        </Tiles>
      </Section>

      <Card title={`Fees per day in SOL, last ${range.days} days`} action={<RangeSwitch current={range.id} path="/admin/money" />}>
        <div>
          <DayChart
            days={byDay.map((d) => d.day)}
            series={[
              { label: "curve fees (ours)", color: "#00e57a", values: byDay.map((d) => d.curveSol) },
              { label: "graduated-pool fees (ours)", color: "#14b8a6", values: byDay.map((d) => d.lpSol) },
              { label: "paid to creators", color: "rgba(255,255,255,0.22)", values: byDay.map((d) => d.creatorSol) },
            ]}
            format={(v) => `${v.toFixed(4)} SOL`}
          />
          <p className="mt-2 text-[11px] text-zinc-600">Only SOL-paired coins appear in this chart. Fees from USDC, stock and meme pairs count in the dollar totals above.</p>
        </div>
      </Card>

      <Section title="Vaults and payouts">
        <Tiles>
          <Tile label="Swept to your wallet" value={fmtAmount(revenue.sweptSolLifetime, "SOL")} sub={[approxUsd(sumUsd(revenue.swept)), othersLine(revenue.swept)].filter(Boolean).join(" · ") || "lifetime"} />
          <Tile label="Waiting in fee vault" value={vaults ? fmtAmount(vaults.platformVaultSol, "SOL") : "—"} sub="claimed every 15 min" />
          <Tile label="Owed to creators" value={vaults ? fmtAmount(vaults.launcherCreatorVaultSol, "SOL") : "—"} sub="paid every 6 h" />
          <Tile
            label="Paid to creators"
            value={fmtAmount(paidSol.amount, "SOL")}
            sub={[approxUsd(sumUsd(revenue.creatorPaid)), othersLine(revenue.creatorPaid)].filter(Boolean).join(" · ") || "lifetime"}
            tone={paidSol.amount > 0 ? "good" : "neutral"}
          />
          {vaults?.tokenVaults.map((v) => (
            <Tile key={v.symbol} label={`Waiting in ${v.symbol} vaults`} value={fmtAmount(v.platform, v.symbol)} sub={`+ ${fmtAmount(v.creators, v.symbol)} owed to creators`} />
          ))}
          <Tile
            label="Graduated pools"
            value={poolFees ? fmtUsd(poolFees.usd) : "—"}
            sub={poolFees ? `fees waiting in ${poolFees.positions} locked pool${poolFees.positions === 1 ? "" : "s"}` : "no harvest wallet configured"}
          />
        </Tiles>
      </Section>

      <Section title="Volume traded">
        <Tiles cols={3}>
          <Tile label="Last 24 hours" value={volume ? fmtUsd(volume.dayUsd, { compact: true }) : "—"} sub="sum of every coin's 24h" />
          <Tile label="Last 7 days" value={volume ? fmtUsd(volume.week.usd, { compact: true }) : "—"} sub={volume ? `implied by fees · ${volume.week.sol.toFixed(1)} SOL on SOL curves` : undefined} />
          <Tile label="Lifetime" value={volume ? fmtUsd(volume.lifetime.usd, { compact: true }) : "—"} sub={volume ? `implied by fees · ${volume.lifetime.sol.toFixed(1)} SOL on SOL curves` : undefined} />
        </Tiles>
      </Section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card title="Recent claims" action={<ExportLink kind="claims" />}>
          {revenue.claims.length === 0 ? (
            <Empty>None yet.</Empty>
          ) : (
            <ul className="space-y-1.5 text-xs">
              {revenue.claims.map((c) => (
                <li key={c.signature} className="flex justify-between gap-2">
                  <ExtLink href={explorerUrl(`tx/${c.signature}`, "mainnet-beta")} className="truncate">
                    {c.signature.slice(0, 8)}… · {c.source === "cpmm_lp" ? "pool" : c.source === "creator_curve" ? "creator vault" : "curve"}
                  </ExtLink>
                  <span className="shrink-0 font-mono text-zinc-200">
                    {fmtAmount(c.amount, c.symbol)} <span className="text-zinc-600">{timeAgo(c.at)}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Creator payouts" action={<ExportLink kind="payouts" />}>
          {revenue.creatorPayouts.length === 0 ? (
            <Empty>None yet.</Empty>
          ) : (
            <ul className="space-y-1.5 text-xs">
              {revenue.creatorPayouts.map((p, i) => (
                <li key={`${p.signature}-${i}`} className="flex justify-between gap-2">
                  <ExtLink href={explorerUrl(`tx/${p.signature}`, "mainnet-beta")} className="truncate">
                    {shortAddr(p.creator)} · {shortAddr(p.mint)}
                  </ExtLink>
                  <span className="shrink-0 font-mono text-zinc-200">
                    {fmtAmount(p.amount, p.symbol)} <span className="text-zinc-600">{timeAgo(p.at)}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Sweeps to your wallet" action={<ExportLink kind="sweeps" />}>
          {revenue.sweeps.length === 0 ? (
            <Empty>None yet.</Empty>
          ) : (
            <ul className="space-y-1.5 text-xs">
              {revenue.sweeps.map((s) => (
                <li key={s.signature} className="flex justify-between gap-2">
                  <ExtLink href={explorerUrl(`tx/${s.signature}`, "mainnet-beta")} className="truncate">
                    {s.signature.slice(0, 8)}…
                  </ExtLink>
                  <span className="shrink-0 font-mono text-zinc-200">
                    {fmtAmount(s.amount, s.symbol)} <span className="text-zinc-600">{timeAgo(s.at)}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
