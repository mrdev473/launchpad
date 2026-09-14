"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { LAMPORTS_PER_SOL } from "@solana/web3.js";
import { CoinLogo } from "@/components/coin-logo";
import { useNetwork } from "@/components/solana-providers";
import { CREATE_DRAFT_KEY, INITIAL_FORM, type CreateDraft, type FormState } from "@/lib/create-draft";
import { CURVE_LAUNCH_RENT_SOL, launchOnCurve, type CurveLaunchPhase, type CurveLaunchResult } from "@/lib/create/curve-launch";
import { quoteBuy, rawAmount, uiAmount, type CurvePoolState } from "@/lib/curve/math";
import { CURVE_GRADUATION_SOL, CURVE_QUOTE_DECIMALS, CURVE_SUPPLY, CURVE_TOKEN_DECIMALS, CURVE_TOTAL_FUND_RAISING, CURVE_TOTAL_SELL, DEFAULT_SLIPPAGE_BPS } from "@/lib/curve/params";
import { blobToDataUrl, clearDraft, dataUrlToFile, loadDraft, saveDraft } from "@/lib/draft";
import { RAYDIUM_PROTOCOL_FEE_BPS } from "@/lib/launchlab/config";
import { consumeMetaPrefill } from "@/lib/meta-prefill";
import { explorerUrl } from "@/lib/network";
import { xIntentUrl } from "@/lib/share";
import { resizeLogo } from "@/lib/upload";

const PLATFORM_FEE_BPS = Number(process.env.NEXT_PUBLIC_LAUNCHLAB_PLATFORM_FEE_BPS ?? 50);
const CREATOR_FEE_BPS = Number(process.env.NEXT_PUBLIC_LAUNCHLAB_CREATOR_FEE_BPS ?? 25);
const TOTAL_FEE_BPS = RAYDIUM_PROTOCOL_FEE_BPS + PLATFORM_FEE_BPS + CREATOR_FEE_BPS;

const STEPS = ["Details", "Dev buy", "Launch"] as const;
const PHASE_LABEL: Record<CurveLaunchPhase, string> = {
  uploading: "Uploading image & metadata…",
  preparing: "Preparing your launch…",
  signing: "Approve the payment in your wallet…",
  confirming: "Confirming payment…",
  creating: "Creating your coin on-chain (≈30 s)…",
  registering: "Listing your coin…",
};

type Done = { mint: string; signature: string };

/** Bags-style launch: details → dev buy → launch, with a live preview card on the right. */
export function LaunchWizard() {
  const { connection } = useConnection();
  const wallet = useWallet();
  const { setVisible: openWalletModal } = useWalletModal();
  const { network } = useNetwork();

  const [step, setStep] = useState(0);
  const [form, setForm] = useState<FormState>(INITIAL_FORM);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [logoDraft, setLogoDraft] = useState<CreateDraft["logo"]>(null);
  const [devBuy, setDevBuy] = useState("");
  const [solBalance, setSolBalance] = useState<number | null>(null);
  const [phase, setPhase] = useState<CurveLaunchPhase | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [metaHint, setMetaHint] = useState<string | null>(null);
  const [initState, setInitState] = useState<CurvePoolState | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const draftRestored = useRef(false);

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

  // Fresh-pool reserves for the dev-buy preview (from the SDK bundle, lazily).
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

  // Wallet balance for the dev-buy step.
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

  const devBuySol = Number(devBuy) || 0;
  const preview = useMemo(() => {
    if (!initState || devBuySol <= 0) return null;
    try {
      const q = quoteBuy(
        initState,
        rawAmount(devBuySol, CURVE_QUOTE_DECIMALS),
        { protocolFeeRate: BigInt(RAYDIUM_PROTOCOL_FEE_BPS * 100), platformFeeRate: BigInt(PLATFORM_FEE_BPS * 100), creatorFeeRate: BigInt(CREATOR_FEE_BPS * 100), shareFeeRate: 0n },
        DEFAULT_SLIPPAGE_BPS
      );
      const tokens = uiAmount(q.amountOut, CURVE_TOKEN_DECIMALS);
      return { tokens, pct: (tokens / uiAmount(CURVE_SUPPLY, CURVE_TOKEN_DECIMALS)) * 100 };
    } catch {
      return null;
    }
  }, [initState, devBuySol]);

  const symbol = form.symbol.trim().toUpperCase() || "TICKER";
  const busy = phase !== null;
  const totalSol = CURVE_LAUNCH_RENT_SOL + devBuySol;

  const launch = async () => {
    if (!wallet.publicKey || !logoFile) return;
    setError(null);
    try {
      const result: CurveLaunchResult = await launchOnCurve({
        connection,
        wallet: { publicKey: wallet.publicKey, signTransaction: wallet.signTransaction, sendTransaction: wallet.sendTransaction },
        network,
        input: { name: form.name, symbol: form.symbol, description: form.description, website: form.website, twitter: form.twitter, telegram: form.telegram, logoFile, firstBuySol: devBuySol },
        onPhase: setPhase,
      });
      setPhase(null);
      clearDraft(CREATE_DRAFT_KEY);
      setDone({ mint: result.mint, signature: result.signature });
      import("canvas-confetti").then(({ default: confetti }) => confetti({ particleCount: 160, spread: 75, origin: { y: 0.6 } }));
    } catch (e) {
      setPhase(null);
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  if (done) {
    return <SuccessCard mint={done.mint} signature={done.signature} name={form.name} symbol={symbol} logoPreview={logoPreview} network={network} />;
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
      {/* Form column */}
      <div className="min-w-0">
        {/* Progress */}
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
                <textarea className="field-input min-h-28 resize-y" placeholder="Enter a description for the coin" maxLength={500} value={form.description} onChange={(e) => set("description", e.target.value)} />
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
                    value="solana"
                    options={[
                      { id: "solana", label: "Solana", icon: <SolanaMark /> },
                      { id: "robinhood", label: "Robinhood — coming soon", disabled: true },
                    ]}
                  />
                </Field>
                <Field label="Paired asset" hint={`Graduates once the curve raises ${CURVE_GRADUATION_SOL} SOL.`}>
                  <Select value="sol" options={[{ id: "sol", label: "SOL", icon: <SolanaMark /> }, { id: "more", label: "Stocks & more — coming soon", disabled: true }]} />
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

        {step === 1 && (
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
                <span className="flex items-center gap-1.5 font-semibold"><SolanaMark /> SOL</span>
              </div>
              <p className="mt-1 text-xs text-zinc-500">{solBalance === null ? "Connect a wallet to see your balance" : `Balance ${solBalance.toFixed(3)} SOL`}</p>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {[10, 25, 50, 100].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  disabled={solBalance === null || busy}
                  onClick={() => setDevBuy((Math.max(0, (solBalance ?? 0) - CURVE_LAUNCH_RENT_SOL - 0.01) * (pct / 100)).toFixed(3).replace(/\.?0+$/, ""))}
                  className="chip !text-xs disabled:opacity-40"
                >
                  {pct}%
                </button>
              ))}
              {[0.1, 0.5, 1].map((v) => (
                <button key={v} type="button" disabled={busy} onClick={() => setDevBuy(String(v))} className="chip font-mono !text-xs">{v} SOL</button>
              ))}
            </div>
            <p className="mt-4 text-sm text-zinc-400">
              {preview ? (
                <>You&apos;d get ≈ <span className="font-mono text-zinc-100">{Math.floor(preview.tokens).toLocaleString("en-US")}</span> ${symbol} ({preview.pct.toFixed(2)}% of supply), bought in the same step as the launch so nobody can front-run you.</>
              ) : (
                "Leave it at 0 to launch without buying. You can always buy on the coin page afterwards."
              )}
            </p>
          </div>
        )}

        {step === 2 && (
          <div className="mt-8">
            <h1 className="text-3xl font-extrabold tracking-tight">Launch</h1>
            <p className="mt-1 text-zinc-500">One payment. Your coin is live within about 30 seconds.</p>
            <dl className="mt-6 grid gap-2 rounded-xl border border-white/10 bg-white/[0.02] p-4 text-sm">
              <Row label="Solana network rent & fees" value={`${CURVE_LAUNCH_RENT_SOL} SOL`} />
              <Row label="CoinBlast launch fee" value="free" accent />
              <Row label="Dev buy" value={devBuySol > 0 ? `${devBuySol} SOL` : "—"} />
              <Row label="Trading fee on every buy & sell" value={`${(TOTAL_FEE_BPS / 100).toFixed(2)}%`} sub={`${(RAYDIUM_PROTOCOL_FEE_BPS / 100).toFixed(2)}% Raydium · ${(PLATFORM_FEE_BPS / 100).toFixed(2)}% CoinBlast · ${(CREATOR_FEE_BPS / 100).toFixed(2)}% to you`} />
              <div className="mt-1 flex justify-between border-t border-white/10 pt-3">
                <dt className="text-zinc-300">Total from your wallet</dt>
                <dd className="font-mono text-base font-bold">{totalSol.toFixed(3)} SOL</dd>
              </div>
            </dl>
            <ul className="mt-4 grid gap-1.5 text-xs text-zinc-500">
              <li>🔒 Liquidity is locked by the program. Nobody can pull it, including us.</li>
              <li>🎓 At {CURVE_GRADUATION_SOL} SOL raised the coin moves into a locked Raydium pool automatically.</li>
              <li>💸 You earn {(CREATOR_FEE_BPS / 100).toFixed(2)}% of every trade, paid to your wallet automatically.</li>
            </ul>
            {error && <p className="mt-4 rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-red-300">{error}</p>}
            {phase && <p className="mt-4 rounded-xl border border-accent/20 bg-accent/[0.06] px-4 py-3 text-sm text-zinc-200">{PHASE_LABEL[phase]}</p>}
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
          ) : wallet.connected ? (
            <button type="button" disabled={busy || !logoFile} onClick={launch} className="btn-primary h-14 text-base">
              {busy ? "Launching…" : `Launch $${symbol}`}
            </button>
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
            <KV k="Chain" v={<span className="flex items-center gap-1.5"><SolanaMark /> Solana</span>} />
            <KV k="paired with" v={<span className="flex items-center gap-1.5"><SolanaMark /> SOL</span>} />
            <KV k="graduates at" v={`${CURVE_GRADUATION_SOL} SOL`} />
            {devBuySol > 0 && <KV k="dev buy" v={`${devBuySol} SOL`} />}
          </div>
        </div>
        <div className="card mt-3 p-4 text-sm">
          <p className="font-semibold">Creator fees</p>
          <div className="mt-2 grid gap-1.5">
            <KV k="You" v={`100% · ${(CREATOR_FEE_BPS / 100).toFixed(2)}% of every trade`} />
          </div>
          <p className="mt-2 text-xs text-zinc-600">Paid to your wallet automatically. Fee sharing with other creators is coming.</p>
        </div>
      </aside>
    </div>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="grid gap-1.5">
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

/** A read-only styled select (the only enabled option is the current one, for now). */
function Select({ value, options }: { value: string; options: { id: string; label: string; icon?: React.ReactNode; disabled?: boolean }[] }) {
  return (
    <div className="relative">
      <select value={value} onChange={() => {}} className="field-input h-12 w-full appearance-none !pl-11 pr-10" aria-label="Choose">
        {options.map((o) => (
          <option key={o.id} value={o.id} disabled={o.disabled}>{o.label}</option>
        ))}
      </select>
      <span className="pointer-events-none absolute inset-y-0 left-4 grid place-items-center">{options.find((o) => o.id === value)?.icon}</span>
      <span className="pointer-events-none absolute inset-y-0 right-4 grid place-items-center text-zinc-500">
        <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m6 9 6 6 6-6" /></svg>
      </span>
    </div>
  );
}

function SolanaMark() {
  return (
    <svg viewBox="0 0 24 24" className="size-4" aria-hidden>
      <path fill="currentColor" d="M5.2 15.6a.8.8 0 0 1 .56-.23h14.7a.4.4 0 0 1 .28.68l-2.9 2.9a.8.8 0 0 1-.57.23H2.6a.4.4 0 0 1-.28-.68l2.9-2.9Zm0-10.86a.8.8 0 0 1 .56-.24h14.7a.4.4 0 0 1 .28.68l-2.9 2.9a.8.8 0 0 1-.57.24H2.6a.4.4 0 0 1-.28-.68l2.9-2.9Zm12.07 5.4a.8.8 0 0 0-.57-.24H2a.4.4 0 0 0-.28.68l2.9 2.9a.8.8 0 0 0 .57.24h14.7a.4.4 0 0 0 .28-.68l-2.9-2.9Z" />
    </svg>
  );
}

function SuccessCard({ mint, signature, name, symbol, logoPreview, network }: { mint: string; signature: string; name: string; symbol: string; logoPreview: string | null; network: "devnet" | "mainnet-beta" }) {
  return (
    <div className="mx-auto max-w-md">
      <div className="card p-6 text-center">
        <div className="mx-auto size-28 overflow-hidden rounded-2xl bg-white/[0.04]">
          {logoPreview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logoPreview} alt="" className="size-full object-cover" />
          ) : (
            <CoinLogo src={null} symbol={symbol} mint={mint} className="size-full !rounded-2xl" />
          )}
        </div>
        <h2 className="mt-4 text-2xl font-extrabold">
          {name} <span className="font-mono text-accent">${symbol}</span> is live
        </h2>
        <p className="mt-1 text-sm text-zinc-400">Trading started the second it launched. Share it and let the buys roll in.</p>
        <Link href={`/coin/${mint}`} className="btn-primary mt-5 h-12 w-full text-base">Open your coin page</Link>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <a className="btn-secondary h-11 text-sm" href={xIntentUrl(symbol, mint)} target="_blank" rel="noopener noreferrer">Share on X ↗</a>
          <a className="btn-secondary h-11 text-sm" href={explorerUrl(`tx/${signature}`, network)} target="_blank" rel="noopener noreferrer">Transaction ↗</a>
        </div>
        <p className="mt-4 break-all font-mono text-[11px] text-zinc-600">{mint}</p>
      </div>
    </div>
  );
}
