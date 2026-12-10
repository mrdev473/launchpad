"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { resizeLogo } from "@/lib/upload";
import { blobToDataUrl, loadDraft, saveDraft } from "@/lib/draft";
import {
  CREATE_DRAFT_KEY,
  INITIAL_FORM,
  type CreateDraft,
} from "@/lib/create-draft";
import type {
  CopyCoin,
  CopyCoinsResponse,
  CopyPlatform,
  CopyTab,
} from "@/lib/copy-coins";

const REFRESH_MS = 30_000;

function timeAgo(ts: number): string {
  const s = Math.max(1, Math.floor((Date.now() - ts) / 1000));
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
}

function formatMarketCap(usd: number): string {
  if (usd >= 1_000_000) return `$${(usd / 1_000_000).toFixed(1)}M`;
  if (usd >= 1_000) return `$${(usd / 1_000).toFixed(1)}k`;
  return `$${Math.round(usd)}`;
}

function coinPageUrl(coin: CopyCoin): string {
  return coin.platform === "pump"
    ? `https://pump.fun/coin/${coin.mint}`
    : `https://letsbonk.fun/token/${coin.mint}`;
}

/** True when the stored creator draft holds anything worth keeping. */
function hasMeaningfulDraft(): boolean {
  const draft = loadDraft<CreateDraft>(CREATE_DRAFT_KEY);
  if (!draft) return false;
  if (draft.logo) return true;
  return JSON.stringify({ ...INITIAL_FORM, ...draft.form }) !==
    JSON.stringify(INITIAL_FORM);
}

function safeHttpUrl(url?: string): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : null;
}

export function CopyCoins() {
  const [platform, setPlatform] = useState<CopyPlatform>("pump");
  const [tab, setTab] = useState<CopyTab>("trending");
  const [coins, setCoins] = useState<CopyCoin[]>([]);
  const [updatedAt, setUpdatedAt] = useState(0);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [copying, setCopying] = useState<string | null>(null);
  const [confirmCoin, setConfirmCoin] = useState<CopyCoin | null>(null);
  const [brokenImages, setBrokenImages] = useState<string[]>([]);
  // Guards against a slow response landing after the user switched tabs.
  const requestSeq = useRef(0);

  const router = useRouter();

  // Loading state is set by the tab/platform click handlers (and the initial
  // useState) rather than inside the effect, so the effect stays fetch-only.
  const load = useCallback(
    (p: CopyPlatform, t: CopyTab, background = false) => {
      const seq = ++requestSeq.current;
      fetch(`/api/copy-coins?platform=${p}&tab=${t}`)
        .then((r) => r.json())
        .then((d: CopyCoinsResponse) => {
          if (seq !== requestSeq.current) return;
          if (d.coins?.length) {
            setCoins(d.coins);
            setUpdatedAt(d.updatedAt);
            setState("ready");
          } else if (!background) {
            setState("error");
          }
        })
        .catch(() => {
          if (seq === requestSeq.current && !background) setState("error");
        });
    },
    []
  );

  useEffect(() => {
    load(platform, tab);
    const interval = setInterval(() => {
      if (!document.hidden) load(platform, tab, true);
    }, REFRESH_MS);
    return () => clearInterval(interval);
  }, [platform, tab, load]);

  const executeCopy = useCallback(
    async (coin: CopyCoin) => {
      setConfirmCoin(null);
      setCopying(coin.mint);
      let logo: CreateDraft["logo"] = null;
      if (coin.image) {
        try {
          const res = await fetch(
            `/api/logo?url=${encodeURIComponent(coin.image)}`
          );
          if (res.ok) {
            const blob = await res.blob();
            const file = new File([blob], "logo.png", { type: blob.type });
            const dataUrl = await blobToDataUrl(await resizeLogo(file));
            logo = { dataUrl, name: "logo.png" };
          }
        } catch {
          // Copy proceeds without the logo; the wizard will ask for one.
        }
      }
      const cleanSymbol = coin.symbol
        .replace(/[^a-zA-Z0-9]/g, "")
        .slice(0, 10)
        .toUpperCase();
      saveDraft(CREATE_DRAFT_KEY, {
        form: {
          ...INITIAL_FORM,
          name: coin.name.slice(0, 32),
          symbol: cleanSymbol,
          // The original's socials are intentionally not copied.
          description: coin.description.slice(0, 500),
        },
        wizardStep: 0,
        showSocials: false,
        logo,
        copiedFrom: cleanSymbol || coin.name.slice(0, 16),
      } satisfies CreateDraft);
      router.push("/#create");
    },
    [router]
  );

  const copyCoin = useCallback(
    (coin: CopyCoin) => {
      if (hasMeaningfulDraft()) {
        setConfirmCoin(coin);
        return;
      }
      void executeCopy(coin);
    },
    [executeCopy]
  );

  const switchTab = (t: CopyTab) => {
    if (t === tab) return;
    setState("loading");
    setTab(t);
  };
  const switchPlatform = (p: CopyPlatform) => {
    if (p === platform) return;
    setState("loading");
    setPlatform(p);
  };

  const tabBtn = (active: boolean) =>
    `rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
      active
        ? "bg-accent/15 text-accent border border-accent/30"
        : "border border-white/10 text-zinc-400 hover:text-zinc-200"
    }`;

  return (
    <section className="mt-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => switchTab("trending")}
            className={tabBtn(tab === "trending")}
          >
            Trending
          </button>
          <button
            type="button"
            onClick={() => switchTab("new")}
            className={tabBtn(tab === "new")}
          >
            New
          </button>
        </div>
        <div className="flex items-center gap-3">
          {state === "ready" && (
            <span className="hidden text-xs text-zinc-600 sm:inline">
              updated {timeAgo(updatedAt)} ago · refreshes every 30s
            </span>
          )}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => switchPlatform("pump")}
              className={tabBtn(platform === "pump")}
            >
              pump.fun
            </button>
            <button
              type="button"
              onClick={() => switchPlatform("bonk")}
              className={tabBtn(platform === "bonk")}
            >
              bonk.fun
            </button>
          </div>
        </div>
      </div>

      {state === "error" && (
        <p className="mt-16 text-center text-sm text-zinc-500">
          Couldn&apos;t load coins right now — try again in a minute.
        </p>
      )}

      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
        {state === "loading"
          ? [0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="animate-pulse rounded-xl border border-white/10 bg-white/[0.03] p-5"
              >
                <div className="flex items-center gap-3">
                  <div className="size-10 rounded-full bg-white/10" />
                  <div className="space-y-2">
                    <div className="h-4 w-32 rounded bg-white/10" />
                    <div className="h-3 w-20 rounded bg-white/5" />
                  </div>
                </div>
                <div className="mt-4 h-3 w-full rounded bg-white/5" />
                <div className="mt-2 h-3 w-2/3 rounded bg-white/5" />
              </div>
            ))
          : coins.map((coin) => (
              <div
                key={coin.mint}
                className="flex min-w-0 flex-col rounded-xl border border-white/10 bg-white/[0.03] p-4 transition-colors hover:border-accent/30 sm:p-5"
              >
                <div className="flex items-start justify-between gap-3">
                  <a
                    href={coinPageUrl(coin)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex min-w-0 items-center gap-3"
                  >
                    {coin.image && !brokenImages.includes(coin.mint) ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        // Through the proxy: many token images sit on dead
                        // IPFS gateways; the proxy retries live ones.
                        src={`/api/logo?url=${encodeURIComponent(coin.image)}`}
                        alt=""
                        loading="lazy"
                        onError={() =>
                          setBrokenImages((prev) => [...prev, coin.mint])
                        }
                        className="size-10 shrink-0 rounded-full bg-white/5 object-cover ring-1 ring-white/10"
                      />
                    ) : (
                      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-white/10 text-sm font-bold text-zinc-300">
                        {(coin.symbol || "?").slice(0, 1)}
                      </span>
                    )}
                    <div className="min-w-0">
                      <p className="truncate font-semibold">
                        {coin.name}{" "}
                        <span className="font-mono text-accent">
                          ${coin.symbol}
                        </span>
                      </p>
                      <p className="text-xs text-zinc-600">
                        {coin.replyCount > 0 && (
                          <>{coin.replyCount} replies · </>
                        )}
                        {coin.lastTradeAt > 0
                          ? `active ${timeAgo(coin.lastTradeAt)} ago`
                          : `created ${timeAgo(coin.createdAt)} ago`}
                      </p>
                    </div>
                  </a>
                  <div className="shrink-0 text-right">
                    <p className="text-xs text-zinc-600">Market cap</p>
                    <p className="font-mono text-sm font-bold text-accent">
                      {formatMarketCap(coin.marketCapUsd)}
                    </p>
                  </div>
                </div>
                {coin.description && (
                  <p className="mt-3 line-clamp-2 break-words text-sm leading-relaxed text-zinc-400">
                    {coin.description}
                  </p>
                )}
                <div className="mt-4 flex flex-1 items-end justify-between gap-3">
                  <div className="flex gap-3 text-xs text-zinc-600">
                    {safeHttpUrl(coin.website) && (
                      <a
                        href={safeHttpUrl(coin.website)!}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="transition-colors hover:text-zinc-300"
                      >
                        web ↗
                      </a>
                    )}
                    {safeHttpUrl(coin.twitter) && (
                      <a
                        href={safeHttpUrl(coin.twitter)!}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="transition-colors hover:text-zinc-300"
                      >
                        𝕏 ↗
                      </a>
                    )}
                    {safeHttpUrl(coin.telegram) && (
                      <a
                        href={safeHttpUrl(coin.telegram)!}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="transition-colors hover:text-zinc-300"
                      >
                        tg ↗
                      </a>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={copying !== null}
                    onClick={() => copyCoin(coin)}
                    className="btn-primary px-4 py-2 text-xs"
                  >
                    {copying === coin.mint ? "Copying…" : "⚡ Copy this token"}
                  </button>
                </div>
              </div>
            ))}
      </div>

      {confirmCoin && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={() => setConfirmCoin(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Replace existing draft"
            className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#0c0f0d] p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-bold">Replace your current draft?</h3>
            <p className="mt-2 text-sm leading-relaxed text-zinc-400">
              You have an unfinished coin in the creator. Copying{" "}
              <strong className="font-mono text-accent">
                ${confirmCoin.symbol}
              </strong>{" "}
              will replace it.
            </p>
            <div className="mt-5 flex gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmCoin(null)}
                className="btn-secondary h-10 flex-1 text-sm"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void executeCopy(confirmCoin)}
                className="btn-primary h-10 flex-1 text-sm"
              >
                Replace draft
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
