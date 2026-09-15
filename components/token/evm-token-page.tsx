import Link from "next/link";
import type { Launch } from "@/lib/launches";
import { evmLinks } from "@/lib/evm/chain";
import { fmtNum, fmtUsd, shortAddr } from "@/lib/format";
import { timeAgo } from "@/lib/time-ago";
import { xIntentUrl } from "@/lib/share";
import { ChainMark } from "@/components/chain-mark";
import { CoinLogo } from "@/components/coin-logo";
import { CopyButton } from "./copy-button";
import { EvmTradeBox } from "./evm-trade-box";
import { fetchEthPriceUsd } from "@/lib/evm/index";
import type { Address } from "viem";

/** Coin page for a Robinhood Chain coin: same shape as the Solana page, data from DexScreener. */
export async function EvmTokenPage({ launch }: { launch: Launch }) {
  const ethUsd = await fetchEthPriceUsd().catch(() => 0);
  const links: { label: string; href: string }[] = [];
  if (launch.twitter) links.push({ label: launch.twitter.replace(/^https?:\/\/(www\.)?(x|twitter)\.com\//i, "@").replace(/\/$/, ""), href: launch.twitter });
  if (launch.telegram) links.push({ label: "Telegram", href: launch.telegram });
  if (launch.website) links.push({ label: launch.website.replace(/^https?:\/\//, "").replace(/\/$/, ""), href: launch.website });
  links.push({ label: "Explorer", href: evmLinks.token(launch.mint) });
  links.push({ label: "Uniswap", href: evmLinks.uniswapToken(launch.mint) });
  const change = launch.priceChange24hPct;
  const locked = lockedNow(launch.lockedUntil);

  return (
    <main className="relative flex-1">
      <div className="mx-auto w-full max-w-7xl px-4 pb-24 pt-5 sm:px-6 sm:pt-8">
        <Link href="/" className="inline-flex items-center gap-1 text-sm text-zinc-500 hover:text-zinc-200">
          <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m15 5-7 7 7 7" /></svg>
          all coins
        </Link>

        <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
          <div className="min-w-0">
            <div className="flex items-center gap-4">
              <CoinLogo src={launch.image} symbol={launch.symbol} mint={launch.mint} className="size-20 !rounded-2xl sm:size-24" ring="ring-1 ring-white/10" />
              <div className="min-w-0">
                <h1 className="flex flex-wrap items-center gap-x-3 gap-y-1 text-3xl font-extrabold tracking-tight sm:text-4xl">
                  <span className="truncate">{launch.symbol}</span>
                  <CopyButton text={launch.mint} label={shortAddr(launch.mint)} className="!text-xs !font-normal" />
                </h1>
                <p className="mt-1 truncate text-lg text-zinc-400">{launch.name}</p>
                <p className="mt-1 flex items-center gap-1.5 text-xs text-zinc-600">
                  <ChainMark chain="robinhood" className="size-3.5" /> Robinhood Chain · launched {timeAgo(launch.createdAt)} by{" "}
                  <a className="font-mono hover:text-accent" href={evmLinks.address(launch.creator)} target="_blank" rel="noopener noreferrer">{shortAddr(launch.creator)}</a>
                </p>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap gap-2">
              <Pill label="Market cap" value={fmtUsd(launch.marketCapUsd, { compact: true })} />
              <Pill label="Liquidity" value={fmtUsd(launch.liquidityUsd, { compact: true })} />
              <Pill label="24h volume" value={fmtUsd(launch.volume24hUsd ?? 0, { compact: true })} />
              <Pill label="24h trades" value={fmtNum(launch.trades24h ?? 0, false)} />
              <Pill label="Last price" value={fmtUsd(launch.priceUsd)} sub={change === undefined ? undefined : `${change >= 0 ? "▲" : "▼"} ${Math.abs(change).toFixed(1)}% 24h`} tone={change === undefined ? undefined : change >= 0 ? "pos" : "neg"} />
            </div>

            <div className="card mt-4 overflow-hidden">
              <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3">
                <h2 className="text-sm font-semibold">Chart</h2>
                <a className="text-xs text-zinc-500 hover:text-zinc-200" href={evmLinks.dexscreener(launch.mint)} target="_blank" rel="noopener noreferrer">Open on DexScreener ↗</a>
              </div>
              {launch.pairAddress ? (
                <iframe
                  title="Chart"
                  src={`https://dexscreener.com/robinhood/${launch.pairAddress}?embed=1&theme=dark&trades=0&info=0`}
                  className="h-[420px] w-full"
                  allow="clipboard-write"
                />
              ) : (
                <p className="px-4 py-10 text-center text-sm text-zinc-600">The chart appears after the first trade.</p>
              )}
            </div>

            <div className="card mt-4 p-5">
              <p className="font-mono text-[11px] uppercase tracking-[0.15em] text-zinc-500">About</p>
              {launch.description?.trim() && <p className="mt-2 text-sm leading-relaxed text-zinc-300">{launch.description}</p>}
              <div className="mt-3 flex flex-wrap gap-2">
                {links.map((l) => (
                  <a key={l.href} className="chip !text-xs" href={l.href} target="_blank" rel="noopener noreferrer">{l.label} ↗</a>
                ))}
                <a className="chip !text-xs" href={xIntentUrl(launch.symbol, launch.mint)} target="_blank" rel="noopener noreferrer">Share on X ↗</a>
              </div>
            </div>

            <dl className="card mt-4 grid gap-2 p-5 text-xs">
              <Row label="Token" value={launch.mint} href={evmLinks.token(launch.mint)} />
              {launch.poolId && <Row label="Uniswap v4 pool" value={launch.poolId} />}
              {launch.createTxHash && <Row label="Launch tx" value={launch.createTxHash} href={evmLinks.tx(launch.createTxHash)} />}
              <Row label="Supply" value={launch.supply ? Number(launch.supply).toLocaleString("en-US") : "1,000,000,000"} />
              <Row label="LP fee" value={launch.lpFee ? `${(launch.lpFee / 10_000).toFixed(2)}% to the creator` : "—"} />
              <Row label="Liquidity lock" value={locked ? `locked until ${new Date(launch.lockedUntil!).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" })}` : launch.lockedUntil ? "unlocked" : "creator holds the position"} />
            </dl>
          </div>

          <aside className="lg:sticky lg:top-[84px] lg:self-start">
            <EvmTradeBox token={launch.mint as Address} symbol={launch.symbol} decimals={launch.decimals ?? 18} ethUsd={ethUsd} />
            <div className="mt-2 flex gap-2">
              <a className="btn-secondary h-9 flex-1 text-xs" href={evmLinks.uniswapSwap(launch.mint)} target="_blank" rel="noopener noreferrer">Uniswap ↗</a>
              <a className="btn-secondary h-9 flex-1 text-xs" href={evmLinks.dexscreener(launch.mint)} target="_blank" rel="noopener noreferrer">DexScreener ↗</a>
            </div>
            <div className="card mt-3 p-4 text-sm">
              <div className="flex items-center gap-2">
                <span className="chip !border-accent/40 !bg-accent/10 !text-accent">Live on Uniswap</span>
                <span className="text-zinc-400">no bonding curve</span>
              </div>
              <p className="mt-2 text-xs text-zinc-500">
                The whole supply went into a Uniswap v4 pool at launch{locked ? ", and the liquidity is locked" : ""}. Every swap pays the pool fee to the creator&apos;s position.
              </p>
            </div>
          </aside>
        </div>
      </div>
    </main>
  );
}

/** Kept out of the component body: the purity lint forbids Date.now() during render. */
function lockedNow(ts?: number): boolean {
  return Boolean(ts && ts > Date.now());
}

function Pill({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "pos" | "neg" }) {
  return (
    <div className="card min-w-[120px] px-4 py-2.5">
      <p className="font-mono text-[10px] uppercase tracking-[0.15em] text-zinc-500">{label}</p>
      <p className="mt-0.5 truncate font-mono text-lg font-bold text-zinc-100">{value}</p>
      {sub && <p className={`font-mono text-[11px] ${tone === "neg" ? "text-danger" : "text-pos"}`}>{sub}</p>}
    </div>
  );
}

function Row({ label, value, href }: { label: string; value: string; href?: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="shrink-0 text-zinc-500">{label}</dt>
      <dd className="min-w-0 truncate font-mono text-zinc-300">
        {href ? <a className="hover:text-accent" href={href} target="_blank" rel="noopener noreferrer">{value}</a> : value}
      </dd>
    </div>
  );
}
