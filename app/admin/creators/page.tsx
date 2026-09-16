import { isAdmin } from "@/lib/admin-auth";
import { adminCreators } from "@/lib/admin-data";
import { approxUsd, fmtAmount } from "@/lib/admin/format";
import { fmtUsd, shortAddr } from "@/lib/format";
import { explorerUrl } from "@/lib/network";
import { timeAgo } from "@/lib/time-ago";
import { Card, Empty, ExtLink, PageHeader, Table, Tile, Tiles } from "@/components/admin/ui";
import { ExportLink } from "@/components/admin/export-link";

/** Who launches coins here and what they have earned. */
export default async function CreatorsPage() {
  if (!(await isAdmin())) return null;

  const creators = await adminCreators().catch(() => []);
  const paidSol = creators.reduce((s, c) => s + c.paidSol, 0);
  const paidUsd = creators.reduce((s, c) => s + c.paidUsd, 0);
  const waiting = creators.reduce((s, c) => s + c.carriedSol, 0);
  const earners = creators.filter((c) => c.paidUsd > 0 || c.paidSol > 0).length;

  return (
    <>
      <PageHeader title="Creators" description="Every wallet that launched a coin, best earners first." />

      <Tiles>
        <Tile label="Creators" value={creators.length} sub={`${earners} paid at least once`} />
        <Tile label="Paid out, lifetime" value={fmtAmount(paidSol, "SOL")} sub={approxUsd(paidUsd) || "SOL coins; other pairs in the table"} tone={paidSol > 0 ? "good" : "neutral"} />
        <Tile label="Waiting for payout" value={fmtAmount(waiting, "SOL")} sub="under the 0.001 SOL minimum, carried over" />
        <Tile label="Coins per creator" value={creators.length ? (creators.reduce((s, c) => s + c.coins, 0) / creators.length).toFixed(1) : "—"} />
      </Tiles>

      <Card title="All creators" action={<ExportLink kind="creators" />}>
        {creators.length === 0 ? (
          <Empty>No creators yet.</Empty>
        ) : (
          <Table>
            <thead>
              <tr>
                <th>Creator</th>
                <th className="text-right">Coins</th>
                <th className="text-right">Vol 24h</th>
                <th className="text-right">Paid out</th>
                <th className="text-right">Waiting</th>
                <th className="text-right !pr-0">Last payout</th>
              </tr>
            </thead>
            <tbody>
              {creators.map((c) => (
                <tr key={c.creator}>
                  <td className="py-2 pr-2">
                    <ExtLink href={explorerUrl(`account/${c.creator}`, "mainnet-beta")} className="text-zinc-300">
                      {shortAddr(c.creator, 6)}
                    </ExtLink>
                  </td>
                  <td className="py-2 pr-2 text-right font-mono tabular-nums text-zinc-300">{c.coins}</td>
                  <td className="py-2 pr-2 text-right font-mono tabular-nums text-zinc-300">{fmtUsd(c.volume24hUsd, { compact: true })}</td>
                  <td className={`py-2 pr-2 text-right font-mono tabular-nums ${c.paidUsd > 0 || c.paidSol > 0 ? "text-accent" : "text-zinc-500"}`}>
                    {c.paidSol > 0 ? fmtAmount(c.paidSol, "SOL") : c.paidUsd > 0 ? fmtUsd(c.paidUsd) : "—"}
                    {c.paidSol > 0 && c.paidUsd > 0 && <span className="block text-[10px] text-zinc-600">{approxUsd(c.paidUsd)}</span>}
                  </td>
                  <td className="py-2 pr-2 text-right font-mono tabular-nums text-zinc-400" title="earned but under the 0.001 SOL payout minimum">
                    {c.carriedSol > 0 ? fmtAmount(c.carriedSol, "SOL") : "—"}
                  </td>
                  <td className="py-2 text-right text-zinc-500">{c.lastPaidAt ? timeAgo(c.lastPaidAt) : "never"}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}
