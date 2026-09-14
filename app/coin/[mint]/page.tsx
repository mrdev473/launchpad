import { cache } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PublicKey } from "@solana/web3.js";
import { EvmTokenPage } from "@/components/token/evm-token-page";
import { isEvmAddress } from "@/lib/evm/chain";
import { enrichLaunch, getLaunch, type Launch } from "@/lib/launches";
import { explorerUrl } from "@/lib/network";
import { ShareActions } from "./share-actions";
import { CurveTokenPage } from "@/components/token/curve-token-page";

/** Deduped across generateMetadata and the page render. Only coins launched
 *  through CoinFast (i.e. present in the registry) get a page. */
const loadCoin = cache(async (mint: string): Promise<Launch | null> => {
  try {
    if (!isEvmAddress(mint)) new PublicKey(mint);
  } catch {
    return null;
  }
  const launch = await getLaunch(mint);
  if (!launch) return null;
  // On-chain enrichment is Solana-only; Robinhood rows are complete from the indexer.
  return launch.chain === "robinhood" ? launch : enrichLaunch(launch);
});

export async function generateMetadata(
  props: PageProps<"/coin/[mint]">
): Promise<Metadata> {
  const { mint } = await props.params;
  const launch = await loadCoin(mint);
  if (!launch) return { title: "Coin not found — CoinFast" };
  const title = `${launch.name} ($${launch.symbol}) — CoinFast`;
  const description =
    launch.description?.trim() ||
    `${launch.name} launched on CoinFast, the Solana meme coin launchpad.`;
  return {
    title,
    description,
    openGraph: {
      title,
      description,
      url: `/coin/${mint}`,
      siteName: "CoinFast",
      type: "website",
    },
    twitter: { card: "summary_large_image", title, description },
  };
}

function formatSupply(supply: string): string {
  try {
    return BigInt(supply).toLocaleString("en-US");
  } catch {
    return supply;
  }
}

/** DexScreener lists a coin only once it has a pool somewhere. Cached 5 min. */
async function dexScreenerHasPair(mint: string): Promise<boolean> {
  try {
    const res = await fetch(`https://api.dexscreener.com/latest/dex/tokens/${mint}`, { next: { revalidate: 300 } });
    if (!res.ok) return false;
    const data = (await res.json()) as { pairs?: unknown[] | null };
    return Array.isArray(data.pairs) && data.pairs.length > 0;
  } catch {
    return false;
  }
}

export default async function CoinPage(props: PageProps<"/coin/[mint]">) {
  const { mint } = await props.params;
  const launch = await loadCoin(mint);
  if (!launch) notFound();

  if (launch.chain === "robinhood") {
    return <EvmTokenPage launch={launch} />;
  }
  if (launch.kind === "curve" && launch.poolId) {
    return <CurveTokenPage launch={launch} />;
  }

  const mainnet = launch.network === "mainnet-beta";

  // Coins from the old mint tool only have a chart once someone made a pool.

  const hasChart = mainnet && (await dexScreenerHasPair(launch.mint));
  const socials: [string, string][] = [
    ["Website", launch.website ?? ""],
    ["Twitter / X", launch.twitter ?? ""],
    ["Telegram", launch.telegram ?? ""],
  ].filter((s): s is [string, string] => Boolean(s[1]));

  return (
    <>
      <main className="relative flex-1">
        <div
          aria-hidden
          className="hero-glow pointer-events-none absolute inset-x-0 top-0 h-[520px]"
        />
        <div className="relative mx-auto w-full max-w-2xl px-4 pb-24 sm:px-6">
          <section className="pt-14 text-center sm:pt-20">
            <p className="font-mono text-xs uppercase tracking-[0.2em] text-zinc-500">
              Launched on CoinFast
            </p>

            <div className="mt-8 rounded-2xl border border-white/[0.08] bg-gradient-to-b from-[#0d110e] to-[#090b0a] p-8 shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_24px_60px_-24px_rgba(0,0,0,0.9)]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={launch.image}
                alt={`${launch.name} logo`}
                className="mx-auto size-24 rounded-full bg-white/5 object-cover ring-4 ring-pos/30"
              />
              <h1 className="mt-5 text-3xl font-extrabold tracking-tight">
                {launch.name}{" "}
                <span className="font-mono text-pos">
                  ${launch.symbol.toUpperCase()}
                </span>
              </h1>
              {!mainnet && (
                <span className="mt-2 inline-block rounded border border-white/10 px-2 py-0.5 text-[10px] uppercase tracking-wide text-zinc-500">
                  devnet
                </span>
              )}
              {launch.description?.trim() && (
                <p className="mx-auto mt-4 max-w-md text-sm leading-relaxed text-zinc-400">
                  {launch.description}
                </p>
              )}

              <dl className="mx-auto mt-6 grid max-w-sm grid-cols-2 gap-2 text-left">
                {launch.supply && (
                  <div className="rounded-lg border border-white/10 bg-white/[0.03] px-4 py-3">
                    <dt className="font-mono text-[10px] uppercase tracking-[0.15em] text-zinc-500">
                      Supply
                    </dt>
                    <dd className="mt-1 truncate font-mono text-sm font-bold text-accent">
                      {formatSupply(launch.supply)}
                    </dd>
                  </div>
                )}
                <div className="rounded-lg border border-white/10 bg-white/[0.03] px-4 py-3">
                  <dt className="font-mono text-[10px] uppercase tracking-[0.15em] text-zinc-500">
                    Launched
                  </dt>
                  <dd className="mt-1 font-mono text-sm font-bold text-accent">
                    {new Date(launch.createdAt).toLocaleDateString("en-US", {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    })}
                  </dd>
                </div>
              </dl>

              <ShareActions mint={launch.mint} symbol={launch.symbol} />

              <div className="mt-4 flex flex-wrap justify-center gap-3 text-sm">
                <a
                  className="btn-secondary px-4 py-2 text-sm"
                  href={explorerUrl(`token/${launch.mint}`, launch.network)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Solscan ↗
                </a>
                {mainnet && (
                  <>
                    <a
                      className="btn-secondary px-4 py-2 text-sm"
                      href={
                        launch.kind === "curve"
                          ? `https://raydium.io/launchpad/token/?mint=${launch.mint}`
                          : `https://raydium.io/swap/?inputMint=sol&outputMint=${launch.mint}`
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {launch.kind === "curve" ? "Trade on Raydium ↗" : "Buy on Raydium ↗"}
                    </a>
                    {hasChart && (
                      <a
                        className="btn-secondary px-4 py-2 text-sm"
                        href={`https://dexscreener.com/solana/${launch.mint}`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Chart ↗
                      </a>
                    )}
                  </>
                )}
                {socials.map(([label, href]) => (
                  <a
                    key={label}
                    className="btn-secondary px-4 py-2 text-sm"
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {label} ↗
                  </a>
                ))}
              </div>
            </div>

            <p className="mt-10 text-sm text-zinc-400">
              Want a coin of your own?
            </p>
            <div className="mt-3">
              <Link href="/create#create" className="btn-primary h-11 px-7 text-sm">
                Launch yours in 60 seconds
              </Link>
            </div>
          </section>
        </div>
      </main>

      <footer className="border-t border-white/[0.07] py-8 text-center text-xs leading-relaxed text-zinc-600">
        <p className="mx-auto max-w-2xl px-4">
          CoinFast is a token-creation tool, not financial advice. A token
          listing here is not an endorsement. Trading crypto is risky — do your
          own research.
        </p>
      </footer>
    </>
  );
}
