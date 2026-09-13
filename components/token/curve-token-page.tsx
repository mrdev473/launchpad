import Link from "next/link";
import type { Launch } from "@/lib/launches";
import { explorerUrl } from "@/lib/network";
import {
  get24hVolumeSol,
  getCandles,
  getHolders,
  getTokenState,
  getTrades,
  jupiterSwapUrl,
  raydiumLaunchpadUrl,
  raydiumSwapUrl,
} from "@/lib/token-data";
import { shortAddr } from "@/lib/format";
import { timeAgo } from "@/lib/time-ago";
import { xIntentUrl } from "@/lib/share";
import { CopyButton } from "./copy-button";
import { CoinLogo } from "@/components/coin-logo";
import { HoldersTable } from "./holders-table";
import { LiveStats } from "./live-stats";
import { PriceChart } from "./price-chart";
import { RecentTrades } from "./recent-trades";

/** StonkFun-style token page: stats, chart, holders, swap on Jupiter. */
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
  const socials: [string, string][] = (
    [
      ["Website", launch.website],
      ["X", launch.twitter],
      ["Telegram", launch.telegram],
    ] as [string, string | undefined][]
  ).filter((s): s is [string, string] => Boolean(s[1]));

  return (
    <main className="relative flex-1">
      <div aria-hidden className="hero-glow pointer-events-none absolute inset-x-0 top-0 h-[420px]" />
      <div className="relative mx-auto w-full max-w-7xl px-4 pb-24 pt-8 sm:px-6">
        <Link href="/" className="text-xs text-zinc-500 hover:text-zinc-300">← All coins</Link>

        {/* Header */}
        <div className="card mt-4 flex flex-wrap items-center justify-between gap-4 p-5">
          <div className="flex items-center gap-4">
            <CoinLogo src={launch.image} symbol={launch.symbol} mint={launch.mint} className="size-16" ring="ring-2 ring-pos/30" />
            <div>
              <h1 className="flex flex-wrap items-center gap-2 text-2xl font-extrabold tracking-tight">
                {launch.name}
                <span className="font-mono text-base font-semibold text-pos">${launch.symbol}</span>
                <span className={`rounded px-1.5 py-px text-[10px] font-bold uppercase tracking-wider ${graduated ? "bg-white/10 text-zinc-300" : "bg-accent/15 text-accent"}`}>
                  {graduated ? "Graduated" : "Live on curve"}
                </span>
              </h1>
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-500">
                <span>Paired with SOL</span>
                <span>·</span>
                <span>launched {timeAgo(launch.createdAt)} by <a className="font-mono hover:text-accent" href={explorerUrl(`account/${launch.creator}`, launch.network)} target="_blank" rel="noopener noreferrer">{shortAddr(launch.creator)}</a></span>
                <span>·</span>
                <CopyButton text={launch.mint} label={`CA ${shortAddr(launch.mint)}`} />
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <a className="btn-primary h-10 px-5 text-sm" href={jupiterSwapUrl(launch.mint)} target="_blank" rel="noopener noreferrer">
              Swap on Jupiter ↗
            </a>
            <a className="btn-secondary h-10 px-4 text-sm" href={graduated ? raydiumSwapUrl(launch.mint) : raydiumLaunchpadUrl(launch.mint)} target="_blank" rel="noopener noreferrer">
              Raydium ↗
            </a>
            <a className="btn-secondary h-10 px-4 text-sm" href={xIntentUrl(launch.symbol, launch.mint)} target="_blank" rel="noopener noreferrer">
              Share ↗
            </a>
          </div>
        </div>

        {state ? (
          <div className="mt-4">
            <LiveStats
              mint={launch.mint}
              initial={{ ...state, volume24hSol: vol.volumeSol, volume24hUsd: vol.volumeSol * state.solUsd, trades24h: vol.trades }}
            />
          </div>
        ) : (
          <p className="mt-4 rounded-xl border border-warn/30 bg-warn/10 px-4 py-3 text-sm text-warn">
            Live data is temporarily unavailable — the coin still exists on-chain.
          </p>
        )}

        <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(280px,1fr)]">
          <div className="grid gap-4">
            <PriceChart mint={launch.mint} solUsd={state?.solUsd ?? 0} supply={state?.supply ?? 1e9} initial={candles} />
            <RecentTrades mint={launch.mint} symbol={launch.symbol} creator={launch.creator} network={launch.network} initial={trades} />
            <HoldersTable holders={holders} creator={launch.creator} priceUsd={state?.priceUsd ?? 0} symbol={launch.symbol} network={launch.network} />
          </div>

          <div className="grid content-start gap-4">
            <div className="card p-5">
              <h2 className="text-sm font-semibold">Trade ${launch.symbol}</h2>
              <p className="mt-1 text-xs leading-relaxed text-zinc-500">
                {graduated
                  ? "Buy or sell straight from your wallet on Jupiter. This coin graduated: it trades in a locked Raydium pool and the pool's fees are shared between the creator and CoinBlast."
                  : "Buy or sell straight from your wallet on Jupiter. Every trade pays 0.25% to Raydium, 0.50% to CoinBlast and 0.25% to the creator. After graduation the locked pool's fees keep flowing to both."}
              </p>
              <a className="btn-primary mt-4 h-11 w-full text-sm" href={jupiterSwapUrl(launch.mint)} target="_blank" rel="noopener noreferrer">
                Open Jupiter ↗
              </a>
            </div>

            {launch.description?.trim() && (
              <div className="card p-5">
                <h2 className="text-sm font-semibold">About</h2>
                <p className="mt-2 text-sm leading-relaxed text-zinc-400">{launch.description}</p>
                {socials.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {socials.map(([label, href]) => (
                      <a key={label} className="btn-secondary px-3 py-1.5 text-xs" href={href} target="_blank" rel="noopener noreferrer">{label} ↗</a>
                    ))}
                  </div>
                )}
              </div>
            )}

            <dl className="card grid gap-2 p-5 text-xs">
              <Row label="Token mint" value={launch.mint} network={launch.network} path="token" />
              <Row label="Curve pool" value={poolId} network={launch.network} path="account" />
              {launch.dexPoolId && <Row label="Raydium pool" value={launch.dexPoolId} network={launch.network} path="account" />}
              <Row label="Quote" value="SOL" />
              <Row label="Supply" value="1,000,000,000" />
              <Row label="Creator" value={launch.creator} network={launch.network} path="account" />
            </dl>
          </div>
        </div>
      </div>
    </main>
  );
}

function Row({ label, value, network, path }: { label: string; value: string; network?: Launch["network"]; path?: string }) {
  const isAddr = value.length > 30;
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-zinc-500">{label}</dt>
      <dd className="flex items-center gap-2 font-mono text-zinc-300">
        {isAddr && network && path ? (
          <a href={explorerUrl(`${path}/${value}`, network)} target="_blank" rel="noopener noreferrer" className="hover:text-accent">{shortAddr(value, 5)}</a>
        ) : (
          value
        )}
        {isAddr && <CopyButton text={value} label="copy" />}
      </dd>
    </div>
  );
}
