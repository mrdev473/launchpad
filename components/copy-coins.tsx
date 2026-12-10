"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { resizeLogo } from "@/lib/upload";
import { blobToDataUrl, loadDraft, saveDraft } from "@/lib/draft";
import { trackFunnel } from "@/lib/funnel";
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
  if (!ts) return "—";
  const s = Math.max(1, Math.floor((Date.now() - ts) / 1000));
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
}

function formatUsdCompact(usd: number): string {
  if (!Number.isFinite(usd) || usd <= 0) return "—";
  if (usd >= 1_000_000) return `$${(usd / 1_000_000).toFixed(2)}M`;
  if (usd >= 1_000) return `$${(usd / 1_000).toFixed(1)}k`;
  return `$${Math.round(usd)}`;
}

function coinPageUrl(coin: CopyCoin): string {
  return coin.platform === "pump"
    ? `https://pump.fun/coin/${coin.mint}`
    : `https://letsbonk.fun/token/${coin.mint}`;
}

function hasMeaningfulDraft(): boolean {
  const draft = loadDraft<CreateDraft>(CREATE_DRAFT_KEY);
  if (!draft) return false;
  if (draft.logo) return true;
  return (
    JSON.stringify({ ...INITIAL_FORM, ...draft.form }) !==
    JSON.stringify(INITIAL_FORM)
  );
}

function safeHttpUrl(url?: string): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : null;
}

export function CopyCoins() {
  const [platform, setPlatform] = useState<CopyPlatform>("pump");
  const [tab, setTab] = useState<CopyTab>("trending");
  const [query, setQuery] = useState("");
  const [coins, setCoins] = useState<CopyCoin[]>([]);
  const [updatedAt, setUpdatedAt] = useState(0);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [copying, setCopying] = useState<string | null>(null);
  const [confirmCoin, setConfirmCoin] = useState<CopyCoin | null>(null);
  const [brokenImages, setBrokenImages] = useState<string[]>([]);
  const requestSeq = useRef(0);

  const router = useRouter();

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
      trackFunnel("copy_clicked", false);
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
      const cleanName = coin.name.trim().slice(0, 32);
      const cleanSymbol = coin.symbol
        .replace(/[^a-zA-Z0-9]/g, "")
        .slice(0, 10)
        .toUpperCase();
      // Jump straight to Step 3 (Review & Launch) when all required Step 1
      // fields (name, symbol, logo) were copied cleanly — saves 2 clicks!
      const readyToLaunch = Boolean(cleanName && cleanSymbol && logo);
      saveDraft(CREATE_DRAFT_KEY, {
        form: {
          ...INITIAL_FORM,
          name: cleanName,
          symbol: cleanSymbol,
          description: coin.description.slice(0, 500),
        },
        wizardStep: readyToLaunch ? 2 : 0,
        showSocials: false,
        logo,
        copiedFrom: cleanSymbol || cleanName.slice(0, 16),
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

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return coins;
    return coins.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.symbol.toLowerCase().includes(q) ||
        c.mint.toLowerCase().includes(q)
    );
  }, [coins, query]);

  const segBtn = (active: boolean) =>
    `rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors sm:px-3.5 sm:text-sm ${
      active
        ? "bg-[#222732] text-zinc-100"
        : "text-zinc-400 hover:text-zinc-200"
    }`;

  return (
    <section className="mt-6">
      {/* Unified terminal toolbar */}
      <div className="flex flex-col gap-3 rounded-xl border border-white/[0.08] bg-[#12151b] p-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Sort"
            className="inline-flex rounded-[10px] border border-white/[0.07] bg-[#0d1015] p-1"
          >
            <button
              type="button"
              onClick={() => switchTab("trending")}
              className={segBtn(tab === "trending")}
            >
              Trending
            </button>
            <button
              type="button"
              onClick={() => switchTab("new")}
              className={segBtn(tab === "new")}
            >
              New
            </button>
          </div>

          <div
            role="group"
            aria-label="Source"
            className="inline-flex rounded-[10px] border border-white/[0.07] bg-[#0d1015] p-1"
          >
            <button
              type="button"
              onClick={() => switchPlatform("pump")}
              className={segBtn(platform === "pump")}
            >
              pump.fun
            </button>
            <button
              type="button"
              onClick={() => switchPlatform("bonk")}
              className={segBtn(platform === "bonk")}
            >
              bonk.fun
            </button>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="relative flex-1 sm:w-56 sm:flex-none">
            <svg
              viewBox="0 0 24 24"
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-zinc-500"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden
            >
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.3-4.3" />
            </svg>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter name or $ticker…"
              className="w-full rounded-[10px] border border-white/[0.08] bg-[#1a1e26] py-2 pl-9 pr-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-accent/60 focus:outline-none sm:text-sm"
            />
          </div>
          {state === "ready" && (
            <span className="hidden shrink-0 font-mono text-[11px] text-zinc-500 lg:inline">
              {timeAgo(updatedAt)} ago
            </span>
          )}
        </div>
      </div>

      {state === "error" && (
        <p className="mt-16 text-center text-sm text-zinc-500">
          Couldn&apos;t load coins right now — try again in a minute.
        </p>
      )}

      {state === "ready" && filtered.length === 0 && (
        <p className="mt-14 text-center text-sm text-zinc-500">
          No coins matching &ldquo;{query}&rdquo;.
        </p>
      )}

      <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {state === "loading"
          ? [0, 1, 2, 3, 4, 5].map((i) => (
              <div
                key={i}
                className="animate-pulse rounded-xl border border-white/[0.07] bg-[#12151b] p-4"
              >
                <div className="flex items-center gap-3">
                  <div className="size-12 rounded-xl bg-[#1a1e26]" />
                  <div className="flex-1 space-y-2">
                    <div className="h-4 w-32 rounded bg-[#1a1e26]" />
                    <div className="h-3 w-20 rounded bg-[#181c23]" />
                  </div>
                </div>
                <div className="mt-3.5 h-12 rounded-lg bg-[#0d1015]" />
                <div className="mt-3.5 flex justify-between">
                  <div className="h-8 w-20 rounded-lg bg-[#181c23]" />
                  <div className="h-8 w-24 rounded-lg bg-[#1a1e26]" />
                </div>
              </div>
            ))
          : filtered.map((coin, index) => {
              const website = safeHttpUrl(coin.website);
              const twitter = safeHttpUrl(coin.twitter);
              const telegram = safeHttpUrl(coin.telegram);
              const hasVol = Boolean(coin.volume24hUsd && coin.volume24hUsd > 0);
              const rank = !query && tab === "trending" && index < 3 ? index + 1 : null;

              return (
                <article
                  key={coin.mint}
                  className="flex min-w-0 flex-col rounded-xl border border-white/[0.07] bg-[#12151b] p-4 transition-colors hover:border-white/[0.15]"
                >
                  {/* Top identity row */}
                  <div className="flex items-start gap-3">
                    <a
                      href={coinPageUrl(coin)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="relative shrink-0"
                    >
                      {coin.image && !brokenImages.includes(coin.mint) ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={`/api/logo?url=${encodeURIComponent(coin.image)}`}
                          alt=""
                          loading="lazy"
                          onError={() =>
                            setBrokenImages((prev) => [...prev, coin.mint])
                          }
                          className="size-12 rounded-xl border border-white/[0.08] bg-[#1a1e26] object-cover"
                        />
                      ) : (
                        <span className="grid size-12 place-items-center rounded-xl border border-white/[0.08] bg-[#1a1e26] text-sm font-bold text-zinc-300">
                          {(coin.symbol || "?").slice(0, 1)}
                        </span>
                      )}
                      {rank && (
                        <span className="absolute -left-1.5 -top-1.5 rounded-md border border-white/10 bg-[#0b0d11] px-1.5 py-0.5 font-mono text-[10px] font-bold text-accent">
                          #{rank}
                        </span>
                      )}
                    </a>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <a
                          href={coinPageUrl(coin)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="truncate text-[15px] font-semibold text-zinc-100 hover:text-white"
                        >
                          {coin.name}
                        </a>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <span
                          dir="ltr"
                          className="inline-block max-w-[130px] truncate rounded-md bg-[#1a1e26] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-accent"
                        >
                          ${coin.symbol}
                        </span>
                        <span className="text-[11px] text-zinc-500">
                          {coin.platform === "pump" ? "pump.fun" : "bonk.fun"}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Optional description — compact 2-line clamp */}
                  {coin.description && (
                    <p className="mt-3 line-clamp-2 break-words text-xs leading-relaxed text-zinc-400">
                      {coin.description}
                    </p>
                  )}

                  {/* Clean tabular metrics strip */}
                  <dl
                    className={`mt-3.5 grid gap-2 rounded-lg border border-white/[0.06] bg-[#0d1015] px-3 py-2 ${
                      hasVol ? "grid-cols-3" : "grid-cols-2"
                    }`}
                  >
                    <div>
                      <dt className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                        MCap
                      </dt>
                      <dd className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-zinc-100">
                        {formatUsdCompact(coin.marketCapUsd)}
                      </dd>
                    </div>
                    {hasVol && (
                      <div>
                        <dt className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                          24h Vol
                        </dt>
                        <dd className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-accent">
                          {formatUsdCompact(coin.volume24hUsd!)}
                        </dd>
                      </div>
                    )}
                    <div className="text-right">
                      <dt className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                        {coin.lastTradeAt > 0 ? "Active" : "Age"}
                      </dt>
                      <dd className="mt-0.5 font-mono text-xs font-medium tabular-nums text-zinc-300">
                        {coin.lastTradeAt > 0
                          ? timeAgo(coin.lastTradeAt)
                          : timeAgo(coin.createdAt)}
                      </dd>
                    </div>
                  </dl>

                  {/* Footer action bar: clean icon socials + restrained Copy button */}
                  <div className="mt-3.5 flex flex-1 items-end justify-between gap-2 pt-0.5">
                    <div className="flex items-center gap-1.5">
                      {website && (
                        <SocialIconLink href={website} label="Website">
                          <circle cx="12" cy="12" r="9" />
                          <path d="M3 12h18M12 3a14.5 14.5 0 0 0 0 18M12 3a14.5 14.5 0 0 1 0 18" />
                        </SocialIconLink>
                      )}
                      {twitter && (
                        <SocialIconLink href={twitter} label="X / Twitter">
                          <path d="M4 4l11.733 16h4.267l-11.733 -16zM4 20l6.768 -6.768m2.46 -2.46l6.772 -6.772" />
                        </SocialIconLink>
                      )}
                      {telegram && (
                        <SocialIconLink href={telegram} label="Telegram">
                          <path d="m22 2-7 20-4-9-9-4Z" />
                          <path d="M22 2 11 13" />
                        </SocialIconLink>
                      )}
                      <SocialIconLink
                        href={coinPageUrl(coin)}
                        label="Open original"
                      >
                        <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                        <polyline points="15 3 21 3 21 9" />
                        <line x1="10" x2="21" y1="14" y2="3" />
                      </SocialIconLink>
                    </div>

                    <button
                      type="button"
                      disabled={copying !== null}
                      onClick={() => copyCoin(coin)}
                      className="btn-subtle h-8.5 px-3.5 text-xs"
                    >
                      {copying === coin.mint ? "Copying…" : "Copy coin →"}
                    </button>
                  </div>
                </article>
              );
            })}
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
            className="w-full max-w-sm rounded-xl border border-white/10 bg-[#12151b] p-6"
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

function SocialIconLink({
  href,
  label,
  children,
}: {
  href: string;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={label}
      title={label}
      className="grid size-8 place-items-center rounded-lg border border-white/[0.07] bg-[#181c23] text-zinc-400 transition-colors hover:border-white/20 hover:text-zinc-100"
    >
      <svg
        viewBox="0 0 24 24"
        className="size-3.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        {children}
      </svg>
    </a>
  );
}
