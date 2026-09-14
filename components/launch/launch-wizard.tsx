"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { LAMPORTS_PER_SOL } from "@solana/web3.js";
import { formatEther, parseEther, type Hex } from "viem";
import { useAccount, useBalance, usePublicClient, useReadContract, useWriteContract } from "wagmi";
import { ChainMark } from "@/components/chain-mark";
import { CoinLogo } from "@/components/coin-logo";
import { QuotePicker } from "@/components/launch/quote-picker";
import { SOL_QUOTE, type QuoteAsset } from "@/lib/quotes/list";
import { EvmConnectButton } from "@/components/connect-button";
import { useNetwork } from "@/components/solana-providers";
import { useActiveChain, type ChainKey } from "@/lib/chain-context";
import { CREATE_DRAFT_KEY, INITIAL_FORM, type CreateDraft, type FormState } from "@/lib/create-draft";
import { CURVE_LAUNCH_RENT_SOL, launchOnCurve, type CurveLaunchPhase, type CurveLaunchResult } from "@/lib/create/curve-launch";
import { quoteBuy, rawAmount, uiAmount, type CurvePoolState } from "@/lib/curve/math";
import { CURVE_GRADUATION_SOL, CURVE_QUOTE_DECIMALS, CURVE_SUPPLY, CURVE_TOKEN_DECIMALS, CURVE_TOTAL_FUND_RAISING, CURVE_TOTAL_SELL, DEFAULT_SLIPPAGE_BPS } from "@/lib/curve/params";
import { blobToDataUrl, clearDraft, dataUrlToFile, loadDraft, saveDraft } from "@/lib/draft";
import { memeLauncherAbi } from "@/lib/evm/abi";
import { EVM_LAUNCH_ENABLED, evmLinks, robinhood } from "@/lib/evm/chain";
import { decodeLauncherLogs } from "@/lib/evm/decode";
import { buildEvmLaunchCall, classifyEvmError, EVM_LP_FEE, planEvmLaunch } from "@/lib/evm/launch";
import { RAYDIUM_PROTOCOL_FEE_BPS } from "@/lib/launchlab/config";
import { consumeMetaPrefill } from "@/lib/meta-prefill";
import { addMyToken } from "@/lib/my-tokens";
import { explorerUrl } from "@/lib/network";
import { xIntentUrl } from "@/lib/share";
import { resizeLogo, uploadBlob } from "@/lib/upload";

const PLATFORM_FEE_BPS = Number(process.env.NEXT_PUBLIC_LAUNCHLAB_PLATFORM_FEE_BPS ?? 50);
const CREATOR_FEE_BPS = Number(process.env.NEXT_PUBLIC_LAUNCHLAB_CREATOR_FEE_BPS ?? 25);
const TOTAL_FEE_BPS = RAYDIUM_PROTOCOL_FEE_BPS + PLATFORM_FEE_BPS + CREATOR_FEE_BPS;

const STEPS = ["Details", "Dev buy", "Launch"] as const;
const PHASE_LABEL: Record<string, string> = {
  uploading: "Uploading image & metadata…",
  preparing: "Preparing your launch…",
  signing: "Approve in your wallet…",
  confirming: "Confirming on-chain…",
  creating: "Creating your coin on-chain (≈30 s)…",
  registering: "Listing your coin…",
};
type EvmPhase = "uploading" | "signing" | "confirming" | "registering";

type Done = { mint: string; signature: string; chain: ChainKey };

/** Bags-style launch: details → dev buy → launch, with a live preview card. Chain switch: Solana curve or Robinhood (Uniswap v4). */
export function LaunchWizard() {
  const { connection } = useConnection();
  const wallet = useWallet();
  const { setVisible: openWalletModal } = useWalletModal();
  const { network } = useNetwork();
  const { chain, setChain } = useActiveChain();
  const evm = useAccount();
  const evmClient = usePublicClient({ chainId: robinhood.chainId });
  const { writeContractAsync } = useWriteContract();
  const evmBalance = useBalance({ address: evm.address, chainId: robinhood.chainId, query: { enabled: Boolean(evm.address) } });
  const feeQuote = useReadContract({
    address: robinhood.launcher?.launcher,
    abi: memeLauncherAbi,
    functionName: "quote",
    chainId: robinhood.chainId,
    query: { enabled: Boolean(robinhood.launcher), refetchInterval: 60_000 },
  });

  const [step, setStep] = useState(0);
  const [form, setForm] = useState<FormState>(INITIAL_FORM);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [logoDraft, setLogoDraft] = useState<CreateDraft["logo"]>(null);
  const [devBuy, setDevBuy] = useState("");
  const [quote, setQuote] = useState<QuoteAsset>(SOL_QUOTE);
  const [solBalance, setSolBalance] = useState<number | null>(null);
  const [phase, setPhase] = useState<CurveLaunchPhase | EvmPhase | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [metaHint, setMetaHint] = useState<string | null>(null);
  const [initState, setInitState] = useState<CurvePoolState | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const draftRestored = useRef(false);

  const isEvm = chain === "robinhood";
  const isSolQuote = quote.mint === SOL_QUOTE.mint;

  // Restore a saved draft once after mount (localStorage is client-only).
  useEffect(() => {
    const draft = loadDraft<CreateDraft>(CREATE_DRAFT_KEY);
    if (draft) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- documented exception: localStorage after hydration
      setForm({ ...INITIAL_FORM, ...draft.form });
      if (draft.logo?.dataUrl) {
        try {
          setLogoFile(dataUrlToFile(draft.logo.dataUrl, draft.logo.name || "logo.png"));
          setLogoPreview(draft.logo.dataUrl);
          setLogoDraft(draft.logo);
        } catch {
          /* corrupt logo: keep the text fields */
        }
      }
    }
    const prefill = consumeMetaPrefill();
    if (prefill) {
      setMetaHint(prefill.meta);
      setForm((f) => (f.description.trim() ? f : { ...f, description: prefill.description }));
    }
    draftRestored.current = true;
  }, []);

  // Persist the draft (debounced).
  useEffect(() => {
    if (!draftRestored.current) return;
    if (done) {
      clearDraft(CREATE_DRAFT_KEY);
      return;
    }
    const pristine = !logoDraft && JSON.stringify(form) === JSON.stringify(INITIAL_FORM);
    if (pristine) return;
    const t = setTimeout(() => saveDraft(CREATE_DRAFT_KEY, { form, wizardStep: 0, showSocials: true, logo: logoDraft } satisfies CreateDraft), 300);
    return () => clearTimeout(t);
  }, [form, logoDraft, done]);

  // Fresh-pool reserves for the Solana dev-buy preview (from the SDK bundle, lazily).
  useEffect(() => {
    let cancelled = false;
    import("@raydium-io/raydium-sdk-v2").then(({ LaunchpadPoolInitParam }) => {
      if (cancelled) return;
      setInitState({
        virtualA: BigInt(LaunchpadPoolInitParam.virtualA.toString()),
        virtualB: BigInt(LaunchpadPoolInitParam.virtualB.toString()),
        realA: 0n,
        realB: 0n,
        totalSellA: CURVE_TOTAL_SELL,
        totalFundRaisingB: CURVE_TOTAL_FUND_RAISING,
        supply: CURVE_SUPPLY,
        decimalsA: CURVE_TOKEN_DECIMALS,
        decimalsB: CURVE_QUOTE_DECIMALS,
        status: 0,
      });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Solana wallet balance for the dev-buy step.
  useEffect(() => {
    const pk = wallet.publicKey;
    if (!pk) return;
    let cancelled = false;
    const t = setTimeout(() => {
      connection.getBalance(pk).then((l) => !cancelled && setSolBalance(l / LAMPORTS_PER_SOL)).catch(() => {});
    }, 0);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [connection, wallet.publicKey]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((f) => ({ ...f, [key]: value }));

  const onPickLogo = (file: File | null) => {
    setLogoFile(file);
    if (logoPreview) URL.revokeObjectURL(logoPreview);
    setLogoPreview(file ? URL.createObjectURL(file) : null);
    if (file) {
      resizeLogo(file)
        .then(blobToDataUrl)
        .then((dataUrl) => setLogoDraft({ dataUrl, name: file.name }))
        .catch(() => setLogoDraft(null));
    } else setLogoDraft(null);
  };

  const detailsError = useMemo(() => {
    if (!form.name.trim()) return "Give your coin a name";
    if (form.name.length > 32) return "Name must be 32 characters or fewer";
    if (!form.symbol.trim()) return "Add a ticker";
    if (!logoFile) return "Add a coin image";
    return null;
  }, [form.name, form.symbol, logoFile]);

  const devBuyNum = Number(devBuy) || 0;
  const symbol = form.symbol.trim().toUpperCase() || "TICKER";
  const busy = phase !== null;

  // ── Solana preview ────────────────────────────────────────────────────
  const solPreview = useMemo(() => {
    if (isEvm || !initState || devBuyNum <= 0) return null;
    try {
      const q = quoteBuy(
        initState,
        rawAmount(devBuyNum, CURVE_QUOTE_DECIMALS),
        { protocolFeeRate: BigInt(RAYDIUM_PROTOCOL_FEE_BPS * 100), platformFeeRate: BigInt(PLATFORM_FEE_BPS * 100), creatorFeeRate: BigInt(CREATOR_FEE_BPS * 100), shareFeeRate: 0n },
        DEFAULT_SLIPPAGE_BPS
      );
      const tokens = uiAmount(q.amountOut, CURVE_TOKEN_DECIMALS);
      return { tokens, pct: (tokens / uiAmount(CURVE_SUPPLY, CURVE_TOKEN_DECIMALS)) * 100 };
    } catch {
      return null;
    }
  }, [isEvm, initState, devBuyNum]);

  // ── Robinhood preview ─────────────────────────────────────────────────
  const creationFeeWei = feeQuote.data ? feeQuote.data[0] : 0n;
  const liquidityFeeWei = feeQuote.data ? feeQuote.data[1] : 0n;
  const launchesPaused = feeQuote.data ? feeQuote.data[3] : false;
  const evmPreview = useMemo(() => {
    if (!isEvm) return null;
    try {
      const wei = devBuyNum > 0 ? parseEther(devBuy) : 0n;
      const p = planEvmLaunch(wei, creationFeeWei, liquidityFeeWei);
      return { tokens: Number(p.firstBuyTokens / 10n ** 18n), pct: p.firstBuyPct, totalEth: Number(formatEther(p.value)), startingMcapEth: p.startingMcapEth, error: null as string | null };
    } catch (e) {
      return { tokens: 0, pct: 0, totalEth: 0, startingMcapEth: 1, error: e instanceof Error ? e.message : String(e) };
    }
  }, [isEvm, devBuy, devBuyNum, creationFeeWei, liquidityFeeWei]);
  const evmBalanceEth = evmBalance.data ? Number(formatEther(evmBalance.data.value)) : null;
  const evmReady = evm.isConnected && evm.chainId === robinhood.chainId;

  // ── Launch: Solana ────────────────────────────────────────────────────
  const launchSolana = async () => {
    if (!wallet.publicKey || !logoFile) return;
    setError(null);
    try {
      const result: CurveLaunchResult = await launchOnCurve({
        connection,
        wallet: { publicKey: wallet.publicKey, signTransaction: wallet.signTransaction, sendTransaction: wallet.sendTransaction },
        network,
        input: { name: form.name, symbol: form.symbol, description: form.description, website: form.website, twitter: form.twitter, telegram: form.telegram, logoFile, firstBuySol: isSolQuote ? devBuyNum : 0, quoteMint: quote.mint },
        onPhase: setPhase,
      });
      setPhase(null);
      clearDraft(CREATE_DRAFT_KEY);
      setDone({ mint: result.mint, signature: result.signature, chain: "solana" });
      import("canvas-confetti").then(({ default: confetti }) => confetti({ particleCount: 160, spread: 75, origin: { y: 0.6 } }));
    } catch (e) {
      setPhase(null);
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  // ── Launch: Robinhood ─────────────────────────────────────────────────
  const launchRobinhood = async () => {
    if (!evm.address || !logoFile || !robinhood.launcher || !evmClient) return;
    setError(null);
    try {
      setPhase("uploading");
      const logoUrl = await uploadBlob(await resizeLogo(logoFile));
      const salt = ("0x" + Array.from(crypto.getRandomValues(new Uint8Array(32))).map((b) => b.toString(16).padStart(2, "0")).join("")) as Hex;
      const call = buildEvmLaunchCall({
        name: form.name,
        symbol: form.symbol,
        description: form.description,
        website: form.website,
        twitter: form.twitter,
        logoUrl,
        firstBuyWei: devBuyNum > 0 ? parseEther(devBuy) : 0n,
        salt,
        creationFeeWei,
        liquidityFeeWei,
      });
      setPhase("signing");
      const hash = await writeContractAsync({ address: robinhood.launcher.launcher, abi: call.abi, functionName: call.functionName, args: call.args, value: call.value, chainId: robinhood.chainId });
      setPhase("confirming");
      const receipt = await evmClient.waitForTransactionReceipt({ hash, timeout: 120_000 });
      if (receipt.status !== "success") throw new Error("The launch transaction failed on-chain.");
      const created = decodeLauncherLogs(receipt.logs).find((l) => l.eventName === "TokenCreated");
      const token = created && created.eventName === "TokenCreated" ? created.args.token.toLowerCase() : null;
      setPhase("registering");
      const res = await fetch("/api/launch/evm-register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ txHash: hash, token, image: logoUrl, description: form.description, website: form.website, twitter: form.twitter, telegram: form.telegram }),
      });
      const body = (await res.json().catch(() => ({}))) as { mint?: string; error?: string };
      const mint = body.mint ?? token;
      if (!mint) throw new Error(body.error ?? "Launched, but the coin could not be listed yet. It will appear within a minute.");
      addMyToken({ mint, name: form.name.trim(), symbol: form.symbol.trim().toUpperCase(), image: logoUrl, network, createdAt: Date.now() });
      setPhase(null);
      clearDraft(CREATE_DRAFT_KEY);
      setDone({ mint, signature: hash, chain: "robinhood" });
      import("canvas-confetti").then(({ default: confetti }) => confetti({ particleCount: 160, spread: 75, origin: { y: 0.6 } }));
    } catch (e) {
      setPhase(null);
      setError(classifyEvmError(e));
    }
  };

  if (done) {
    return <SuccessCard done={done} name={form.name} symbol={symbol} logoPreview={logoPreview} network={network} />;
  }

  const payAsset = isEvm ? "ETH" : "SOL";
  const balance = isEvm ? evmBalanceEth : solBalance;
  const canLaunch = isEvm ? evmReady : wallet.connected;

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
      {/* Form column */}
      <div className="min-w-0">
        <div className="grid grid-cols-3 gap-2" aria-label={`Step ${step + 1} of 3`}>
          {STEPS.map((s, i) => (
            <div key={s} className={`h-2 rounded-full ${i <= step ? "bg-accent" : "bg-white/10"}`} title={s} />
          ))}
        </div>

        {metaHint && (
          <p className="mt-5 flex items-center justify-between rounded-xl border border-accent/20 bg-accent/[0.06] px-4 py-2.5 text-xs text-zinc-300">
            <span>Riding the <strong className="text-accent">{metaHint}</strong> meta — name and ticker are yours</span>
            <button type="button" onClick={() => setMetaHint(null)} className="text-zinc-500 hover:text-zinc-300" aria-label="Dismiss">✕</button>
          </p>
        )}

        {step === 0 && (
          <div className="mt-8">
            <h1 className="text-3xl font-extrabold tracking-tight">Launch a coin</h1>
            <p className="mt-1 text-zinc-500">Launch a coin in seconds</p>
            <input ref={fileInputRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={(e) => onPickLogo(e.target.files?.[0] ?? null)} />
            <div className="mt-6 grid gap-5">
              <div className="grid gap-5 sm:grid-cols-2">
                <Field label="Name">
                  <input className="field-input h-12" placeholder="coin name" maxLength={32} autoFocus value={form.name} onChange={(e) => set("name", e.target.value)} />
                </Field>
                <Field label="Ticker">
                  <input className="field-input h-12 uppercase" placeholder="ticker" maxLength={10} value={form.symbol} onChange={(e) => set("symbol", e.target.value.replace(/[^a-zA-Z0-9]/g, ""))} />
                </Field>
              </div>
              <Field label="Description">
                <textarea className="field-input min-h-28 resize-y" placeholder="Enter a description for the coin" maxLength={400} value={form.description} onChange={(e) => set("description", e.target.value)} />
              </Field>
              <Field label="Coin image">
                <button type="button" onClick={() => fileInputRef.current?.click()} className="flex h-16 w-full items-center gap-3 rounded-xl border border-dashed border-white/20 bg-black/25 px-3 text-left text-sm text-zinc-400 transition-colors hover:border-accent/50 hover:text-zinc-200">
                  {logoPreview ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={logoPreview} alt="" className="size-10 rounded-lg object-cover" />
                  ) : (
                    <span className="grid size-10 place-items-center rounded-lg border border-white/10 bg-white/[0.04] text-zinc-500">
                      <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="9" cy="10" r="1.5" /><path d="m21 15-5-4-4 3-3-2-6 5" /></svg>
                    </span>
                  )}
                  <span>{logoPreview ? "Change image" : "Choose image"}<span className="block text-xs text-zinc-600">PNG, JPG, WebP or GIF · square works best</span></span>
                </button>
              </Field>
              <div className="grid gap-5 sm:grid-cols-2">
                <Field label="Chain">
                  <Select
                    value={chain}
                    onChange={(v) => setChain(v as ChainKey)}
                    options={[
                      { id: "solana", label: "Solana", icon: <ChainMark chain="solana" /> },
                      { id: "robinhood", label: EVM_LAUNCH_ENABLED ? "Robinhood" : "Robinhood — coming soon", icon: <ChainMark chain="robinhood" />, disabled: !EVM_LAUNCH_ENABLED },
                    ]}
                  />
                </Field>
                <Field label="Paired asset" hint={isEvm ? "Trades against ETH on Uniswap from the first block." : `Graduates once the curve raises ${CURVE_GRADUATION_SOL} ${quote.symbol}.`}>
                  {isEvm ? (
                    <Select value="eth" options={[{ id: "eth", label: "ETH", icon: <ChainMark chain="robinhood" /> }]} />
                  ) : (
                    <QuotePicker value={quote} onChange={setQuote} disabled={busy} />
                  )}
                </Field>
              </div>
              <div className="grid gap-5 sm:grid-cols-3">
                <Field label="X profile">
                  <input className="field-input h-12" placeholder="x.com/handle" value={form.twitter} onChange={(e) => set("twitter", e.target.value)} />
                </Field>
                <Field label="Telegram">
                  <input className="field-input h-12" placeholder="t.me/group" value={form.telegram} onChange={(e) => set("telegram", e.target.value)} />
                </Field>
                <Field label="Website">
                  <input className="field-input h-12" placeholder="https://website.com" value={form.website} onChange={(e) => set("website", e.target.value)} />
                </Field>
              </div>
            </div>
          </div>
        )}

        {step === 1 && !isEvm && !isSolQuote && (
          <div className="mt-8">
            <h1 className="text-3xl font-extrabold tracking-tight">Dev buy</h1>
            <p className="mt-1 text-zinc-500">Not available for {quote.symbol} pairs yet.</p>
            <div className="mt-6 rounded-xl border border-white/10 bg-white/[0.02] p-5 text-sm text-zinc-400">
              Your coin launches paired with <span className="font-semibold text-zinc-100">{quote.symbol}</span>. The first buy is only wired for SOL pairs right now, so launch without one and buy on the coin page the second it&apos;s live — you&apos;ll still be first.
            </div>
          </div>
        )}

        {step === 1 && (isEvm || isSolQuote) && (
          <div className="mt-8">
            <h1 className="text-3xl font-extrabold tracking-tight">Dev buy</h1>
            <p className="mt-1 text-zinc-500">Buy your coin before anyone else. Optional.</p>
            <div className="mt-6 rounded-xl border border-white/[0.12] bg-black/30 p-4 focus-within:border-accent/60">
              <div className="flex items-center gap-3">
                <input
                  className="min-w-0 flex-1 bg-transparent font-mono text-3xl font-bold text-zinc-100 outline-none placeholder:text-zinc-700"
                  inputMode="decimal"
                  placeholder="0.00"
                  value={devBuy}
                  disabled={busy}
                  autoFocus
                  onChange={(e) => setDevBuy(e.target.value.replace(/[^0-9.]/g, ""))}
                />
                <span className="flex items-center gap-1.5 font-semibold"><ChainMark chain={chain} /> {payAsset}</span>
              </div>
              <p className="mt-1 text-xs text-zinc-500">{balance === null ? "Connect a wallet to see your balance" : `Balance ${balance.toFixed(4)} ${payAsset}`}</p>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {[10, 25, 50, 100].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  disabled={balance === null || busy}
                  onClick={() => {
                    const reserve = isEvm ? Number(formatEther(creationFeeWei + liquidityFeeWei)) + 0.001 : CURVE_LAUNCH_RENT_SOL + 0.01;
                    setDevBuy((Math.max(0, (balance ?? 0) - reserve) * (pct / 100)).toFixed(4).replace(/\.?0+$/, ""));
                  }}
                  className="chip !text-xs disabled:opacity-40"
                >
                  {pct}%
                </button>
              ))}
              {(isEvm ? [0.005, 0.01, 0.05] : [0.1, 0.5, 1]).map((v) => (
                <button key={v} type="button" disabled={busy} onClick={() => setDevBuy(String(v))} className="chip font-mono !text-xs">{v} {payAsset}</button>
              ))}
            </div>
            <p className="mt-4 text-sm text-zinc-400">
              {isEvm ? (
                evmPreview?.error && devBuyNum > 0 ? (
                  <span className="text-warn">{evmPreview.error}</span>
                ) : devBuyNum > 0 && evmPreview ? (
                  <>You&apos;d get ≈ <span className="font-mono text-zinc-100">{evmPreview.tokens.toLocaleString("en-US")}</span> ${symbol} ({evmPreview.pct.toFixed(2)}% of supply), bought in the launch transaction itself so nobody can front-run you.</>
                ) : (
                  "Leave it at 0 to launch without buying. You can always buy on Uniswap afterwards."
                )
              ) : solPreview ? (
                <>You&apos;d get ≈ <span className="font-mono text-zinc-100">{Math.floor(solPreview.tokens).toLocaleString("en-US")}</span> ${symbol} ({solPreview.pct.toFixed(2)}% of supply), bought in the same step as the launch so nobody can front-run you.</>
              ) : (
                "Leave it at 0 to launch without buying. You can always buy on the coin page afterwards."
              )}
            </p>
          </div>
        )}

        {step === 2 && (
          <div className="mt-8">
            <h1 className="text-3xl font-extrabold tracking-tight">Launch</h1>
            <p className="mt-1 text-zinc-500">{isEvm ? "One transaction. Your coin and its Uniswap pool exist in the same block." : "One payment. Your coin is live within about 30 seconds."}</p>
            {isEvm ? (
              <dl className="mt-6 grid gap-2 rounded-xl border border-white/10 bg-white/[0.02] p-4 text-sm">
                <Row label="Robinhood Chain gas" value="≈ cents" />
                <Row label="Launch fee" value={feeQuote.data ? `${formatEther(creationFeeWei)} ETH` : "…"} accent={creationFeeWei === 0n} sub="charged by the launcher contract, shown before you sign" />
                <Row label="Dev buy" value={devBuyNum > 0 ? `${devBuy} ETH` : "—"} />
                <Row label="Pool fee on every swap" value={`${(EVM_LP_FEE / 10_000).toFixed(2)}%`} sub="paid to your locked liquidity position — collect it any time on Uniswap" />
                <div className="mt-1 flex justify-between border-t border-white/10 pt-3">
                  <dt className="text-zinc-300">Total from your wallet</dt>
                  <dd className="font-mono text-base font-bold">{evmPreview ? evmPreview.totalEth.toFixed(4) : "…"} ETH + gas</dd>
                </div>
              </dl>
            ) : (
              <dl className="mt-6 grid gap-2 rounded-xl border border-white/10 bg-white/[0.02] p-4 text-sm">
                <Row label="Solana network rent & fees" value={`${CURVE_LAUNCH_RENT_SOL} SOL`} />
                <Row label="CoinFast launch fee" value="free" accent />
                <Row label="Paired with" value={quote.symbol} sub={isSolQuote ? undefined : `Traders buy and sell your coin with ${quote.symbol}. Graduates at the ${quote.symbol} equivalent of ${CURVE_GRADUATION_SOL} SOL.`} />
                <Row label="Dev buy" value={isSolQuote && devBuyNum > 0 ? `${devBuyNum} SOL` : "—"} />
                <Row label="Trading fee on every buy & sell" value={`${(TOTAL_FEE_BPS / 100).toFixed(2)}%`} sub={`${(RAYDIUM_PROTOCOL_FEE_BPS / 100).toFixed(2)}% Raydium · ${(PLATFORM_FEE_BPS / 100).toFixed(2)}% CoinFast · ${(CREATOR_FEE_BPS / 100).toFixed(2)}% to you, paid in ${quote.symbol}`} />
                <div className="mt-1 flex justify-between border-t border-white/10 pt-3">
                  <dt className="text-zinc-300">Total from your wallet</dt>
                  <dd className="font-mono text-base font-bold">{(CURVE_LAUNCH_RENT_SOL + (isSolQuote ? devBuyNum : 0)).toFixed(3)} SOL</dd>
                </div>
              </dl>
            )}
            <ul className="mt-4 grid gap-1.5 text-xs text-zinc-500">
              {isEvm ? (
                <>
                  <li>🔒 The whole supply goes into a Uniswap v4 pool, locked for ten years. Nobody can pull it.</li>
                  <li>💸 You earn the {(EVM_LP_FEE / 10_000).toFixed(0)}% pool fee on every swap, paid to your position.</li>
                  <li>🧾 Fixed supply, no minting, no pausing, no blacklist, no transfer tax.</li>
                </>
              ) : (
                <>
                  <li>🔒 Liquidity is locked by the program. Nobody can pull it, including us.</li>
                  <li>🎓 At {CURVE_GRADUATION_SOL} SOL raised the coin moves into a locked Raydium pool automatically.</li>
                  <li>💸 You earn {(CREATOR_FEE_BPS / 100).toFixed(2)}% of every trade, paid to your wallet automatically.</li>
                </>
              )}
            </ul>
            {isEvm && launchesPaused && <p className="mt-4 rounded-xl border border-warn/30 bg-warn/10 px-4 py-3 text-sm text-warn">Robinhood launches are paused right now.</p>}
            {error && <p className="mt-4 rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-red-300">{error}</p>}
            {phase && <p className="mt-4 rounded-xl border border-accent/20 bg-accent/[0.06] px-4 py-3 text-sm text-zinc-200">{PHASE_LABEL[phase] ?? phase}</p>}
          </div>
        )}

        {/* Bottom bar */}
        <div className="mt-10 grid grid-cols-2 gap-3 border-t border-white/[0.07] pt-6">
          <button type="button" disabled={busy} onClick={() => (step === 0 ? history.back() : setStep((s) => s - 1))} className="btn-secondary h-14 text-base">
            Back
          </button>
          {step < 2 ? (
            <button type="button" disabled={step === 0 && !!detailsError} onClick={() => setStep((s) => s + 1)} className="btn-primary h-14 text-base">
              {step === 0 && detailsError ? detailsError : "Continue"}
            </button>
          ) : canLaunch ? (
            <button type="button" disabled={busy || !logoFile || (isEvm && (launchesPaused || !feeQuote.data || Boolean(evmPreview?.error)))} onClick={isEvm ? launchRobinhood : launchSolana} className="btn-primary h-14 text-base">
              {busy ? "Launching…" : `Launch $${symbol}`}
            </button>
          ) : isEvm ? (
            <EvmConnectButton className="!h-14 w-full !text-base" />
          ) : (
            <button type="button" onClick={() => openWalletModal(true)} className="btn-primary h-14 text-base">
              Connect wallet to launch
            </button>
          )}
        </div>
      </div>

      {/* Preview column */}
      <aside className="lg:sticky lg:top-[92px] lg:self-start">
        <div className="card p-3">
          <div className="aspect-square w-full overflow-hidden rounded-xl bg-white/[0.03]">
            {logoPreview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logoPreview} alt="" className="size-full object-cover" />
            ) : (
              <div className="grid size-full place-items-center text-zinc-700">
                <svg viewBox="0 0 24 24" className="size-14" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="9" cy="10" r="1.5" /><path d="m21 15-5-4-4 3-3-2-6 5" /></svg>
              </div>
            )}
          </div>
          <p className="mt-3 truncate text-lg font-bold">
            {form.name || "Coin"} <span className="font-mono text-zinc-500">${symbol}</span>
          </p>
          <p className="mt-0.5 line-clamp-3 text-sm text-zinc-500">{form.description || "Enter description of coin"}</p>
        </div>
        <div className="card mt-3 p-4 text-sm">
          <p className="font-semibold">Details</p>
          <div className="mt-2 grid gap-1.5">
            <KV k="Chain" v={<span className="flex items-center gap-1.5"><ChainMark chain={chain} /> {isEvm ? "Robinhood" : "Solana"}</span>} />
            <KV k="paired with" v={<span className="flex items-center gap-1.5"><ChainMark chain={chain} /> {isEvm ? "ETH" : quote.symbol}</span>} />
            {isEvm ? <KV k="starting market cap" v={`${evmPreview?.startingMcapEth ?? 1} ETH`} /> : <KV k="graduates at" v={isSolQuote ? `${CURVE_GRADUATION_SOL} SOL` : `≈ ${CURVE_GRADUATION_SOL} SOL in ${quote.symbol}`} />}
            {devBuyNum > 0 && (isEvm || isSolQuote) && <KV k="dev buy" v={`${devBuy} ${payAsset}`} />}
          </div>
        </div>
        <div className="card mt-3 p-4 text-sm">
          <p className="font-semibold">Creator fees</p>
          <div className="mt-2 grid gap-1.5">
            <KV k="You" v={isEvm ? `100% · ${(EVM_LP_FEE / 10_000).toFixed(0)}% of every swap` : `100% · ${(CREATOR_FEE_BPS / 100).toFixed(2)}% of every trade`} />
          </div>
          <p className="mt-2 text-xs text-zinc-600">{isEvm ? "Collect from your Uniswap position whenever you like." : "Paid to your wallet automatically."} Fee sharing with other creators is coming.</p>
        </div>
      </aside>
    </div>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="grid content-start gap-1.5">
      <span className="text-sm font-medium text-zinc-300">{label}</span>
      {children}
      {hint && <span className="text-xs text-zinc-500">{hint}</span>}
    </label>
  );
}

function Row({ label, value, sub, accent }: { label: string; value: string; sub?: string; accent?: boolean }) {
  return (
    <div>
      <div className="flex justify-between">
        <dt className="text-zinc-500">{label}</dt>
        <dd className={`font-mono font-medium ${accent ? "text-pos" : ""}`}>{value}</dd>
      </div>
      {sub && <p className="text-[11px] text-zinc-600">{sub}</p>}
    </div>
  );
}

function KV({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between rounded-lg bg-white/[0.04] px-3 py-2">
      <span className="text-zinc-500">{k}</span>
      <span className="font-medium text-zinc-100">{v}</span>
    </div>
  );
}

function Select({ value, options, onChange }: { value: string; options: { id: string; label: string; icon?: React.ReactNode; disabled?: boolean }[]; onChange?: (v: string) => void }) {
  return (
    <div className="relative">
      <select value={value} onChange={(e) => onChange?.(e.target.value)} disabled={!onChange} className="field-input h-12 w-full appearance-none !pl-12 pr-10 disabled:opacity-100" aria-label="Choose">
        {options.map((o) => (
          <option key={o.id} value={o.id} disabled={o.disabled}>{o.label}</option>
        ))}
      </select>
      <span className="pointer-events-none absolute inset-y-0 left-4 flex items-center [&>svg]:size-5">{options.find((o) => o.id === value)?.icon}</span>
      <span className="pointer-events-none absolute inset-y-0 right-4 grid place-items-center text-zinc-500">
        <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m6 9 6 6 6-6" /></svg>
      </span>
    </div>
  );
}

function SuccessCard({ done, name, symbol, logoPreview, network }: { done: Done; name: string; symbol: string; logoPreview: string | null; network: "devnet" | "mainnet-beta" }) {
  const txHref = done.chain === "robinhood" ? evmLinks.tx(done.signature) : explorerUrl(`tx/${done.signature}`, network);
  return (
    <div className="mx-auto max-w-md">
      <div className="card p-6 text-center">
        <div className="mx-auto size-28 overflow-hidden rounded-2xl bg-white/[0.04]">
          {logoPreview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logoPreview} alt="" className="size-full object-cover" />
          ) : (
            <CoinLogo src={null} symbol={symbol} mint={done.mint} className="size-full !rounded-2xl" />
          )}
        </div>
        <h2 className="mt-4 text-2xl font-extrabold">
          {name} <span className="font-mono text-accent">${symbol}</span> is live
        </h2>
        <p className="mt-1 flex items-center justify-center gap-1.5 text-sm text-zinc-400">
          <ChainMark chain={done.chain} className="size-4" /> {done.chain === "robinhood" ? "Trading on Uniswap, Robinhood Chain." : "Trading started the second it launched."} Share it and let the buys roll in.
        </p>
        <Link href={`/coin/${done.mint}`} className="btn-primary mt-5 h-12 w-full text-base">Open your coin page</Link>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <a className="btn-secondary h-11 text-sm" href={xIntentUrl(symbol, done.mint)} target="_blank" rel="noopener noreferrer">Share on X ↗</a>
          <a className="btn-secondary h-11 text-sm" href={txHref} target="_blank" rel="noopener noreferrer">Transaction ↗</a>
        </div>
        <p className="mt-4 break-all font-mono text-[11px] text-zinc-600">{done.mint}</p>
      </div>
    </div>
  );
}
