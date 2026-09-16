import Link from "next/link";
import { notFound } from "next/navigation";
import { isAdmin } from "@/lib/admin-auth";
import { adminCoinDetail } from "@/lib/admin-data";
import { approxUsd, fmtAmount } from "@/lib/admin/format";
import { fmtNum, fmtUsd, shortAddr } from "@/lib/format";
import { explorerUrl } from "@/lib/network";
import { timeAgo } from "@/lib/time-ago";
import { CoinLogo } from "@/components/coin-logo";
import { FlagButton } from "@/components/admin/flag-button";
import { Card, Empty, ExtLink, Pill, Tile, Tiles } from "@/components/admin/ui";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-1.5 text-xs">
      <span className="shrink-0 text-zinc-500">{label}</span>
      <span className="min-w-0 truncate text-right text-zinc-200">{children}</span>
    </div>
  );
}

/** One coin: numbers, links, the launch that created it, payouts to its creator, and the hide switch. */
export default async function CoinDetailPage({ params }: { params: Promise<{ mint: string }> }) {
  if (!(await isAdmin())) return null;
  const { mint } = await params;
  const coin = await adminCoinDetail(mint).catch(() => null);
  if (!coin) notFound();

  const pct = Math.min(100, (coin.progressBps ?? 0) / 100);
  const when = (ms: number) => new Date(ms).toLocaleString("en-GB", { timeZone: "UTC", dateStyle: "medium", timeStyle: "short" }) + " UTC";

  return (
    <>
      <Link href="/admin/coins" className="text-xs text-zinc-500 hover:text-zinc-200">
        ← All coins
      </Link>

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          <CoinLogo src={coin.image} symbol={coin.symbol} mint={coin.mint} className="size-14" />
          <div className="min-w-0">
            <h1 className="flex flex-wrap items-center gap-2 text-xl font-bold tracking-tight">
              <span className="truncate">{coin.name}</span>
              <span className="font-mono text-base font-normal text-zinc-500">${coin.symbol}</span>
              <Pill tone={coin.flagged ? "bad" : coin.status === "live" ? "good" : "neutral"}>{coin.flagged ? "hidden" : coin.status}</Pill>
            </h1>
            <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-zinc-500">
              <ExtLink href={explorerUrl(`token/${coin.mint}`, "mainnet-beta")}>{shortAddr(coin.mint, 6)}</ExtLink>
              <span>{coin.quoteSymbol} pair</span>
              <span>launched {timeAgo(coin.createdAt)}</span>
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a href={`/coin/${coin.mint}`} target="_blank" rel="noopener noreferrer" className="btn-secondary h-9 px-4 text-xs">
            Open public page ↗
          </a>
          <FlagButton mint={coin.mint} flagged={coin.flagged} size="md" />
        </div>
      </div>

      {coin.flagged && (
        <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-200">
          Hidden from the public site{coin.flagReason ? `: ${coin.flagReason}` : "."}
        </p>
      )}

      <Tiles>
        <Tile label="Market cap" value={fmtUsd(coin.marketCapUsd, { compact: true })} sub={coin.priceUsd ? `${fmtUsd(coin.priceUsd)} per token` : undefined} />
        <Tile label="Volume, 24h" value={fmtUsd(coin.volume24hUsd ?? 0, { compact: true })} sub={`${fmtNum(coin.trades24h ?? 0, false)} trades · ${fmtUsd(coin.volume1hUsd ?? 0, { compact: true })} last hour`} />
        <Tile label="Holders" value={coin.holders ?? 0} sub={coin.lastTradeAt ? `last trade ${timeAgo(coin.lastTradeAt)}` : "no trades yet"} />
        <Tile
          label="Curve"
          value={coin.status === "graduated" ? "Graduated" : `${pct < 1 && pct > 0 ? "<1" : pct.toFixed(0)}%`}
          sub={coin.raisedQuote != null ? `${fmtAmount(coin.raisedQuote, coin.quoteSymbol)} raised` : undefined}
          tone={coin.status === "graduated" ? "good" : "neutral"}
        />
        <Tile label="Paid to creator" value={fmtAmount(coin.creatorPaid, coin.quoteSymbol)} sub={`${coin.payouts.length} payout${coin.payouts.length === 1 ? "" : "s"}`} tone={coin.creatorPaid > 0 ? "good" : "neutral"} />
        <Tile label="Our fees ≈" value={fmtAmount(coin.ourFeesEst, coin.quoteSymbol)} sub="twice the creator's share" />
      </Tiles>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card title="Details">
          <div className="divide-y divide-white/5">
            <Row label="Mint">
              <ExtLink href={explorerUrl(`token/${coin.mint}`, "mainnet-beta")}>{coin.mint}</ExtLink>
            </Row>
            <Row label="Creator">
              <ExtLink href={explorerUrl(`account/${coin.creator}`, "mainnet-beta")}>{coin.creator}</ExtLink>
            </Row>
            <Row label="Created">{when(coin.createdAt)}</Row>
            {coin.createdSig && (
              <Row label="Creation tx">
                <ExtLink href={explorerUrl(`tx/${coin.createdSig}`, "mainnet-beta")}>{shortAddr(coin.createdSig, 8)}</ExtLink>
              </Row>
            )}
            {coin.poolId && (
              <Row label="Curve pool">
                <ExtLink href={explorerUrl(`account/${coin.poolId}`, "mainnet-beta")}>{shortAddr(coin.poolId, 8)}</ExtLink>
              </Row>
            )}
            {coin.graduatedAt && <Row label="Graduated">{when(coin.graduatedAt)}</Row>}
            {coin.dexPoolId && (
              <Row label="Raydium pool">
                <ExtLink href={explorerUrl(`account/${coin.dexPoolId}`, "mainnet-beta")}>{shortAddr(coin.dexPoolId, 8)}</ExtLink>
              </Row>
            )}
            {coin.website && (
              <Row label="Website">
                <ExtLink href={coin.website} className="!font-sans">{coin.website.replace(/^https?:\/\//, "")}</ExtLink>
              </Row>
            )}
            {coin.twitter && (
              <Row label="X">
                <ExtLink href={coin.twitter} className="!font-sans">{coin.twitter.replace(/^https?:\/\/(www\.)?(x|twitter)\.com\//, "@")}</ExtLink>
              </Row>
            )}
            {coin.telegram && (
              <Row label="Telegram">
                <ExtLink href={coin.telegram} className="!font-sans">{coin.telegram.replace(/^https?:\/\/t\.me\//, "@")}</ExtLink>
              </Row>
            )}
          </div>
          {coin.description && <p className="mt-4 whitespace-pre-wrap text-xs leading-relaxed text-zinc-400">{coin.description}</p>}
        </Card>

        <div className="space-y-6">
          <Card title="Launch record">
            {!coin.launch ? (
              <Empty>No wizard record. This coin was created before launch records existed, or outside the wizard.</Empty>
            ) : (
              <div className="divide-y divide-white/5">
                <Row label="Status">
                  <Pill tone={coin.launch.status === "done" ? "good" : coin.launch.status === "failed" ? "bad" : "warn"}>{coin.launch.status}</Pill>
                </Row>
                <Row label="Paid by creator">{fmtAmount(coin.launch.costSol, "SOL")}</Row>
                <Row label="Started">{when(coin.launch.at)}</Row>
                {coin.launch.paymentSig && (
                  <Row label="Payment tx">
                    <ExtLink href={explorerUrl(`tx/${coin.launch.paymentSig}`, "mainnet-beta")}>{shortAddr(coin.launch.paymentSig, 8)}</ExtLink>
                  </Row>
                )}
                {coin.launch.createSig && (
                  <Row label="Create tx">
                    <ExtLink href={explorerUrl(`tx/${coin.launch.createSig}`, "mainnet-beta")}>{shortAddr(coin.launch.createSig, 8)}</ExtLink>
                  </Row>
                )}
                {coin.launch.error && <p className="pt-2 text-xs text-red-300">{coin.launch.error}</p>}
              </div>
            )}
          </Card>

          <Card title="Creator payouts">
            {coin.payouts.length === 0 ? (
              <Empty>Nothing paid out for this coin yet.</Empty>
            ) : (
              <ul className="space-y-1.5 text-xs">
                {coin.payouts.map((p) => (
                  <li key={p.signature} className="flex justify-between gap-2">
                    <ExtLink href={explorerUrl(`tx/${p.signature}`, "mainnet-beta")}>{shortAddr(p.signature, 8)}</ExtLink>
                    <span className="shrink-0 font-mono text-zinc-200">
                      {fmtAmount(p.amount, coin.quoteSymbol)} <span className="text-zinc-600">{approxUsd(p.amountUsd ?? 0)} · {timeAgo(p.at)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
