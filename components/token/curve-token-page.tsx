import Link from "next/link";
import type { Launch } from "@/lib/launches";
import { explorerUrl } from "@/lib/network";
import { get24hVolumeSol, getCandles, getHolders, getTokenState, getTrades, raydiumLaunchpadUrl, raydiumSwapUrl } from "@/lib/token-data";
import { fmtUsd, shortAddr } from "@/lib/format";
import { timeAgo } from "@/lib/time-ago";
import { xIntentUrl } from "@/lib/share";
import { CoinLogo } from "@/components/coin-logo";
import { CopyButton } from "./copy-button";
import { HoldersTable } from "./holders-table";
import { LiveStats } from "./live-stats";
import { PriceChart } from "./price-chart";
import { RecentTrades } from "./recent-trades";
import { TradeBox } from "./trade-box";
import { CoinLiveProvider } from "./coin-live";

/** Coin page: identity, stat pills, chart and lists on the left; buy/sell on the right. */
export async function CurveTokenPage({ launch }: { launch: Launch }) {
  const poolId = launch.poolId!;
  const [state, candles, vol, trades] = await Promise.all([
    getTokenState(launch.network, poolId),
    getCandles(poolId, "1m").catch(() => []),
    get24hVolumeSol(poolId).catch(() => ({ volumeSol: 0, trades: 0 })),
    getTrades(poolId, 30).catch(() => []),
  ]);
  const holders = state
    ? await getHolders(launch.network, launch.mint, state.vaultA, state.supply, launch.decimals ?? 6).catch(() => [])
    : [];
  const graduated = state?.status === 2;
  const decimals = launch.decimals ?? 6;
  const quoteMint = state?.quoteMint ?? launch.quoteMint;
  const quoteSymbol = state?.quoteSymbol ?? launch.quoteSymbol ?? "SOL";
  const fmtQ = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: v < 100 ? 2 : 0 });
  const links: { label: string; href: string }[] = [];
  if (launch.twitter) links.push({ label: launch.twitter.replace(/^https?:\/\/(www\.)?(x|twitter)\.com\//i, "@").replace(/\/$/, ""), href: launch.twitter });
  if (launch.telegram) links.push({ label: "Telegram", href: launch.telegram });
  if (launch.website) links.push({ label: launch.website.replace(/^https?:\/\//, "").replace(/\/$/, ""), href: launch.website });
  links.push({ label: "Solscan", href: explorerUrl(`token/${launch.mint}`, launch.network) });
  links.push({ label: graduated ? "Raydium pool" : "Raydium", href: graduated ? raydiumSwapUrl(launch.mint, quoteMint) : raydiumLaunchpadUrl(launch.mint) });

  const initialState = state ? { ...state, volume24hSol: vol.volumeSol, volume24hUsd: vol.volumeSol * state.quoteUsd, trades24h: vol.trades } : null;
  return (
    <CoinLiveProvider mint={launch.mint} initialTrades={trades} initialState={initialState}>
    <main className="relative flex-1">
      <div className="mx-auto w-full max-w-7xl px-4 pb-24 pt-5 sm:px-6 sm:pt-8">
        <Link href="/" className="inline-flex items-center gap-1 text-sm text-zinc-500 hover:text-zinc-200">
          <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m15 5-7 7 7 7" /></svg>
          all coins
        </Link>

        <div className="mt-4 grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
          {/* Left */}
          <div className="min-w-0">
            <div className="flex items-center gap-4">
              <CoinLogo src={launch.image} symbol={launch.symbol} mint={launch.mint} className="size-20 !rounded-2xl sm:size-24" ring="ring-1 ring-white/10" />
              <div className="min-w-0">
                <h1 className="flex flex-wrap items-center gap-x-3 gap-y-1 text-3xl font-extrabold tracking-tight sm:text-4xl">
                  <span className="truncate">{launch.symbol}</span>
                  <CopyButton text={launch.mint} label={shortAddr(launch.mint)} className="!text-xs !font-normal" />
                </h1>
                <p className="mt-1 truncate text-lg text-zinc-400">{launch.name}</p>
                <p className="mt-1 text-xs text-zinc-600">
                  launched {timeAgo(launch.createdAt)} by{" "}
                  <a className="font-mono hover:text-accent" href={explorerUrl(`account/${launch.creator}`, launch.network)} target="_blank" rel="noopener noreferrer">{shortAddr(launch.creator)}</a>
                </p>
              </div>
            </div>

            {state ? (
              <>
                <div className="mt-5">
                  <LiveStats mint={launch.mint} initial={initialState!} />
                </div>
                <div className="mt-4">
                  <PriceChart mint={launch.mint} quoteUsd={state.quoteUsd} supply={state.supply} initial={candles} />
                </div>
              </>
            ) : (
              <p className="mt-5 rounded-xl border border-warn/30 bg-warn/10 px-4 py-3 text-sm text-warn">Live data is temporarily unavailable — the coin still exists on-chain.</p>
            )}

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

            <div className="mt-4">
              <RecentTrades mint={launch.mint} symbol={launch.symbol} quoteSymbol={quoteSymbol} creator={launch.creator} network={launch.network} initial={trades} />
            </div>
            <div className="mt-4">
              <HoldersTable holders={holders} creator={launch.creator} priceUsd={state?.priceUsd ?? 0} symbol={launch.symbol} network={launch.network} />
            </div>
          </div>

          {/* Right */}
          <aside className="lg:sticky lg:top-[84px] lg:self-start">
            {state && <TradeBox mint={launch.mint} symbol={launch.symbol} decimals={decimals} initial={state} />}
            <div className="card mt-3 p-4 text-sm">
              {graduated ? (
                <div className="flex items-center gap-2">
                  <span className="chip !border-accent/40 !bg-accent/10 !text-accent">Graduated</span>
                  <span className="text-zinc-300">Trading on Raydium</span>
                </div>
              ) : state ? (
                <>
                  <div className="flex items-center justify-between">
                    <span className="chip !border-accent/40 !bg-accent/10 !text-accent">On the curve</span>
                    <span className="font-mono text-xs text-zinc-400">{(state.progressBps / 100).toFixed(1)}%</span>
                  </div>
                  <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/[0.06]">
                    <div className="h-full rounded-full bg-gradient-to-r from-[#00c065] to-[#45ffab]" style={{ width: `${Math.max(state.progressBps / 100, 0.5)}%` }} />
                  </div>
                  <p className="mt-2 text-xs text-zinc-500">
                    {fmtQ(state.raisedQuote)} of {fmtQ(state.targetQuote)} {quoteSymbol} raised. At {fmtQ(state.targetQuote)} {quoteSymbol} the liquidity locks into a Raydium pool for good. Graduation market cap ≈ {fmtUsd(state.graduationMarketCapUsd, { compact: true })}.
                  </p>
                </>
              ) : null}
            </div>
          </aside>
        </div>
      </div>
    </main>
    </CoinLiveProvider>
  );
}
