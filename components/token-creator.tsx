"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import { buildCreateTokenTransaction } from "@/lib/token";
import {
  explainSimulationError,
  explainTransactionFailure,
} from "@/lib/simulation-error";
import { resizeLogo, uploadBlob, uploadMetadataJson } from "@/lib/upload";
import {
  blobToDataUrl,
  clearDraft,
  dataUrlToFile,
  loadDraft,
  saveDraft,
} from "@/lib/draft";
import { addMyToken } from "@/lib/my-tokens";
import { consumeMetaPrefill } from "@/lib/meta-prefill";
import {
  CREATE_DRAFT_KEY,
  INITIAL_FORM,
  type CreateDraft,
  type FormState,
} from "@/lib/create-draft";
import { explorerUrl } from "@/lib/network";
import { xIntentUrl } from "@/app/coin/[mint]/share-actions";
import { CoinGenerator, type GeneratedCoin } from "./coin-generator";
import { useNetwork } from "./solana-providers";
import { CurveLaunchStep } from "./create/curve-launch-step";
import { launchpadEnabledFor, syncLaunchpadPreviewFromUrl } from "@/lib/launchpad-flags";

const U64_MAX = 2n ** 64n - 1n;

const FEE_WALLET = process.env.NEXT_PUBLIC_FEE_WALLET;
const FEE_SOL = Number(process.env.NEXT_PUBLIC_FEE_SOL ?? 0);
/** Fee charged per revoked authority, on top of the base service fee. */
const REVOKE_FEE_SOL = Number(process.env.NEXT_PUBLIC_REVOKE_FEE_SOL ?? 0.1);
/** Rough rent + transaction costs, matching the estimate shown in the UI. */
const NETWORK_COST_SOL = 0.02;

type Phase =
  | { step: "idle" }
  | { step: "uploading" }
  | { step: "signing" }
  | { step: "confirming"; signature: string }
  | { step: "done"; mint: string; signature: string; mode: LaunchMode }
  | { step: "error"; message: string };

const STEP_LABELS = ["Identity", "Story", "Launch"];

export type LaunchMode = "curve" | "mint";

function formatSupply(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  return digits ? BigInt(digits).toLocaleString("en-US") : "";
}

export function TokenCreator({
  lockedMode,
}: {
  /** Force one launch path (the /mint page locks the simple mint tool). */
  lockedMode?: LaunchMode;
} = {}) {
  const { connection } = useConnection();
  const { publicKey, sendTransaction, signTransaction, connected } =
    useWallet();
  const { setVisible: openWalletModal } = useWalletModal();
  const { network } = useNetwork();

  const [wizardStep, setWizardStep] = useState(0);
  const [form, setForm] = useState<FormState>(INITIAL_FORM);
  // Curve launches are rolled out per wallet, or per browser after visiting
  // with ?launchpad=1 (lib/launchpad-flags.ts). localStorage is client-only,
  // so the preview flag is read after mount to avoid a hydration mismatch.
  const [previewOn, setPreviewOn] = useState(false);
  useEffect(() => {
    syncLaunchpadPreviewFromUrl();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage is unavailable during SSR
    setPreviewOn(launchpadEnabledFor(null));
  }, []);
  const curveAllowed =
    lockedMode !== "mint" && (previewOn || launchpadEnabledFor(publicKey?.toBase58()));
  const [modeChoice, setModeChoice] = useState<LaunchMode | null>(null);
  const mode: LaunchMode =
    lockedMode ?? (curveAllowed ? (modeChoice ?? "curve") : "mint");
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [showSocials, setShowSocials] = useState(false);
  const [phase, setPhase] = useState<Phase>({ step: "idle" });
  const [airdropBusy, setAirdropBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Set when a homepage "Launch a coin in this meta" CTA was clicked.
  const [metaHint, setMetaHint] = useState<string | null>(null);

  // Serialized copy of the (resized) logo so the draft can round-trip it.
  const [logoDraft, setLogoDraft] = useState<CreateDraft["logo"]>(null);
  const draftRestored = useRef(false);

  // Restore any saved draft once on mount (localStorage is client-only, so
  // this must happen after hydration).
  useEffect(() => {
    const draft = loadDraft<CreateDraft>(CREATE_DRAFT_KEY);
    if (draft) {
      // localStorage does not exist during SSR, so the draft cannot be a
      // useState initializer without a hydration mismatch; restoring it once
      // after mount is the documented exception to this rule.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setForm({ ...INITIAL_FORM, ...draft.form });
      setShowSocials(Boolean(draft.showSocials));
      if (draft.logo?.dataUrl) {
        try {
          setLogoFile(
            dataUrlToFile(draft.logo.dataUrl, draft.logo.name || "logo.png")
          );
          setLogoPreview(draft.logo.dataUrl);
          setLogoDraft(draft.logo);
          setWizardStep(Math.min(Math.max(draft.wizardStep ?? 0, 0), 2));
        } catch {
          // Corrupt logo data: keep the text fields, stay on step 1.
        }
      }
      // Without a restorable logo the step-1 gate applies again, so the
      // wizard stays on step 1 where the "upload a logo" message shows.
    }
    // Meta CTA on the Explore page: prefill the theme without clobbering a
    // restored draft's own description.
    const prefill = consumeMetaPrefill();
    if (prefill) {
      setMetaHint(prefill.meta);
      setForm((f) =>
        f.description.trim() ? f : { ...f, description: prefill.description }
      );
    }
    draftRestored.current = true;
  }, []);

  // Persist the draft (debounced) so a refresh doesn't wipe the form.
  useEffect(() => {
    if (!draftRestored.current) return;
    if (phase.step === "done") {
      clearDraft(CREATE_DRAFT_KEY);
      return;
    }
    // Never overwrite a stored draft with a pristine, untouched form.
    const pristine =
      wizardStep === 0 &&
      !logoDraft &&
      JSON.stringify(form) === JSON.stringify(INITIAL_FORM);
    if (pristine) return;
    const t = setTimeout(() => {
      saveDraft(CREATE_DRAFT_KEY, {
        form,
        wizardStep,
        showSocials,
        logo: logoDraft,
      } satisfies CreateDraft);
    }, 300);
    return () => clearTimeout(t);
  }, [form, wizardStep, showSocials, logoDraft, phase.step]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const supplyDigits = form.supply.replace(/\D/g, "");
  const supplyBig = supplyDigits ? BigInt(supplyDigits) : 0n;

  const revokeCount = [form.revokeFreeze, form.revokeMint, form.revokeUpdate]
    .filter(Boolean).length;
  const revokeFeeSol = +(revokeCount * REVOKE_FEE_SOL).toFixed(2);
  const totalFeeSol = +(FEE_SOL + revokeFeeSol).toFixed(2);

  const step1Error = useMemo(() => {
    if (!form.name.trim()) return "Name your coin to continue";
    if (form.name.length > 32) return "Name must be 32 characters or fewer";
    if (!form.symbol.trim()) return "Add a ticker to continue";
    if (!logoFile) return "Upload a logo to continue";
    return null;
  }, [form.name, form.symbol, logoFile]);

  const step2Error = useMemo(() => {
    if (mode === "curve") return null; // supply/decimals are fixed by the curve
    if (supplyBig < 1n) return "Supply must be at least 1";
    if (supplyBig * 10n ** BigInt(form.decimals) > U64_MAX)
      return "Supply too large for Solana (lower supply or decimals)";
    return null;
  }, [supplyBig, form.decimals, mode]);

  const busy =
    phase.step === "uploading" ||
    phase.step === "signing" ||
    phase.step === "confirming";

  // AI generator results overwrite the identity fields — generation is an
  // explicit button press, and the draft system keeps everything recoverable.
  const applyGenerated = (coin: GeneratedCoin) => {
    setForm((f) => ({
      ...f,
      name: coin.name,
      symbol: coin.symbol,
      description: coin.description,
    }));
    if (coin.image) {
      onPickLogo(dataUrlToFile(coin.image, "ai-logo.png"));
    }
  };

  const onPickLogo = (file: File | null) => {
    setLogoFile(file);
    if (logoPreview) URL.revokeObjectURL(logoPreview);
    setLogoPreview(file ? URL.createObjectURL(file) : null);
    if (file) {
      // Store a resized copy in the draft; the original may exceed quota.
      resizeLogo(file)
        .then(blobToDataUrl)
        .then((dataUrl) => setLogoDraft({ dataUrl, name: file.name }))
        .catch(() => setLogoDraft(null));
    } else {
      setLogoDraft(null);
    }
  };

  const requestAirdrop = useCallback(async () => {
    if (!publicKey) return;
    setAirdropBusy(true);
    try {
      const sig = await connection.requestAirdrop(publicKey, LAMPORTS_PER_SOL);
      const latest = await connection.getLatestBlockhash();
      await connection.confirmTransaction(
        { signature: sig, ...latest },
        "confirmed"
      );
    } catch {
      alert(
        "Airdrop failed (the devnet faucet rate-limits). Try https://faucet.solana.com instead."
      );
    } finally {
      setAirdropBusy(false);
    }
  }, [connection, publicKey]);

  const createToken = useCallback(async () => {
    if (!publicKey || !logoFile || step1Error || step2Error) return;
    try {
      setPhase({ step: "uploading" });

      // Fail fast with a clear message before spending time on uploads.
      const balance = await connection.getBalance(publicKey);
      const neededSol = totalFeeSol + NETWORK_COST_SOL;
      if (balance < neededSol * LAMPORTS_PER_SOL)
        throw new Error(
          `Not enough SOL: launching this coin costs ~${neededSol.toFixed(
            2
          )} SOL but your wallet only has ${(
            balance / LAMPORTS_PER_SOL
          ).toFixed(3)} SOL. Top up and try again.`
        );

      const logoUrl = await uploadBlob(await resizeLogo(logoFile));

      const extensions: Record<string, string> = {};
      if (form.website.trim()) extensions.website = form.website.trim();
      if (form.twitter.trim()) extensions.twitter = form.twitter.trim();
      if (form.telegram.trim()) extensions.telegram = form.telegram.trim();

      const metadataUrl = await uploadMetadataJson({
        name: form.name.trim(),
        symbol: form.symbol.trim().toUpperCase(),
        description: form.description.trim(),
        image: logoUrl,
        ...(Object.keys(extensions).length ? { extensions } : {}),
      });

      setPhase({ step: "signing" });

      const additionalMetadata: [string, string][] = Object.entries(extensions);
      if (form.description.trim())
        additionalMetadata.unshift(["description", form.description.trim()]);

      const { transaction, mintKeypair, mint } =
        await buildCreateTokenTransaction(connection, {
          payer: publicKey,
          name: form.name.trim(),
          symbol: form.symbol.trim().toUpperCase(),
          uri: metadataUrl,
          decimals: form.decimals,
          supply: supplyBig,
          revokeMintAuthority: form.revokeMint,
          revokeFreezeAuthority: form.revokeFreeze,
          revokeUpdateAuthority: form.revokeUpdate,
          additionalMetadata,
          fee:
            FEE_WALLET && totalFeeSol > 0
              ? { recipient: new PublicKey(FEE_WALLET), sol: totalFeeSol }
              : undefined,
        });

      const { blockhash, lastValidBlockHeight } =
        await connection.getLatestBlockhash();
      transaction.feePayer = publicKey;
      transaction.recentBlockhash = blockhash;

      // A transaction that would fail must never reach the wallet: Phantom
      // shows its malicious-dApp warning whenever its own simulation fails.
      const sim = await connection.simulateTransaction(transaction);
      if (sim.value.err)
        throw new Error(explainSimulationError(sim.value.err, sim.value.logs));

      let signature: string;
      if (signTransaction) {
        // Phantom's multi-signer guidance: the wallet must sign before any
        // other signer, so the mint keypair signs after, never before.
        const signed = await signTransaction(transaction);
        signed.partialSign(mintKeypair);
        signature = await connection.sendRawTransaction(signed.serialize());
      } else {
        // Wallets without signTransaction (some mobile ones) can only take
        // pre-signed extra signers.
        signature = await sendTransaction(transaction, connection, {
          signers: [mintKeypair],
        });
      }

      setPhase({ step: "confirming", signature });
      const result = await connection.confirmTransaction(
        { signature, blockhash, lastValidBlockHeight },
        "confirmed"
      );
      if (result.value.err)
        throw new Error(explainTransactionFailure(result.value.err));

      // The token exists on-chain now: drop the draft immediately (don't wait
      // for the effect — a refresh mid-render would restore stale data) and
      // remember the launch on this device.
      clearDraft(CREATE_DRAFT_KEY);
      addMyToken({
        mint: mint.toBase58(),
        name: form.name.trim(),
        symbol: form.symbol.trim().toUpperCase(),
        image: logoUrl,
        network,
        createdAt: Date.now(),
      });

      setPhase({ step: "done", mint: mint.toBase58(), signature, mode: "mint" });

      // Record the launch for the social-proof wall (fire and forget).
      fetch("/api/launches", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mint: mint.toBase58(),
          creator: publicKey.toBase58(),
          name: form.name.trim(),
          symbol: form.symbol.trim().toUpperCase(),
          image: logoUrl,
          network,
          description: form.description.trim() || undefined,
          supply: supplyDigits,
          decimals: form.decimals,
          website: form.website.trim() || undefined,
          twitter: form.twitter.trim() || undefined,
          telegram: form.telegram.trim() || undefined,
        }),
      }).catch(() => {});

      const confetti = (await import("canvas-confetti")).default;
      confetti({ particleCount: 160, spread: 75, origin: { y: 0.6 } });
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      setPhase({
        step: "error",
        message: /reject|cancel|declin/i.test(message)
          ? "You declined the transaction in your wallet."
          : message,
      });
    }
  }, [
    publicKey,
    logoFile,
    step1Error,
    step2Error,
    form,
    supplyBig,
    supplyDigits,
    totalFeeSol,
    connection,
    sendTransaction,
    signTransaction,
    network,
  ]);

  if (phase.step === "done") {
    return (
      <SuccessCard
        mint={phase.mint}
        signature={phase.signature}
        name={form.name}
        symbol={form.symbol}
        logoPreview={logoPreview}
        network={network}
        mode={phase.mode}
        onReset={() => {
          setForm(INITIAL_FORM);
          onPickLogo(null);
          setPhase({ step: "idle" });
          setWizardStep(0);
        }}
      />
    );
  }

  const hasIdentity = Boolean(form.name || form.symbol || logoPreview);

  return (
    <div className="rounded-2xl border border-white/[0.08] bg-gradient-to-b from-[#0d110e] to-[#090b0a] shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_24px_60px_-24px_rgba(0,0,0,0.9)]">
      {/* Step progress — centered, the form sits directly on the page */}
      <ol
        className="flex items-center justify-center gap-2 px-5 pt-6"
        aria-label="Progress"
      >
        {STEP_LABELS.map((label, i) => (
          <li key={label} className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => i < wizardStep && !busy && setWizardStep(i)}
              className={`grid size-8 place-items-center rounded-full text-xs font-bold transition-all ${
                i === wizardStep
                  ? "border border-[#00a95c] bg-gradient-to-b from-[#45ffab] via-[#00e57a] to-[#00c065] text-[#04170c] shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_2px_10px_-2px_rgba(0,229,122,0.5)]"
                  : i < wizardStep
                    ? "border border-accent/30 bg-accent/15 text-accent shadow-[inset_0_1px_0_rgba(0,229,122,0.15)]"
                    : "border border-white/10 bg-white/[0.06] text-zinc-500 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
              }`}
              aria-current={i === wizardStep ? "step" : undefined}
              title={label}
            >
              {i < wizardStep ? "✓" : i + 1}
            </button>
            {i < STEP_LABELS.length - 1 && (
              <span
                className={`h-px w-8 ${i < wizardStep ? "bg-accent/40" : "bg-white/15"}`}
              />
            )}
          </li>
        ))}
      </ol>

      {metaHint && (
        <p className="mx-5 mt-4 flex items-center justify-between gap-3 rounded-lg border border-accent/20 bg-accent/[0.06] px-4 py-2.5 text-xs text-zinc-300 sm:mx-6">
          <span>
            Riding the <strong className="text-accent">{metaHint}</strong> meta
            — name and ticker are yours to invent
          </span>
          <button
            type="button"
            onClick={() => setMetaHint(null)}
            className="text-zinc-500 transition-colors hover:text-zinc-300"
            aria-label="Dismiss meta hint"
          >
            ✕
          </button>
        </p>
      )}

      {/* Live coin preview — appears once the coin starts taking shape */}
      {hasIdentity && (
        <div className="mx-5 mt-5 flex items-center gap-3 rounded-xl border border-accent/15 bg-accent/[0.04] px-4 py-3 sm:mx-6">
          {logoPreview ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={logoPreview}
              alt=""
              className="size-10 rounded-full object-cover ring-1 ring-accent/40"
            />
          ) : (
            <div className="grid size-10 place-items-center rounded-full border border-white/10 bg-white/5 text-zinc-600">
              <IconBase>
                <circle cx="8" cy="8" r="6" />
                <path d="M18.09 10.37A6 6 0 1 1 10.34 18" />
                <path d="M7 6h1v4" />
                <path d="m16.71 13.88.7.71-2.82 2.82" />
              </IconBase>
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold">
              {form.name || (
                <span className="text-zinc-500">Unnamed coin</span>
              )}{" "}
              <span className="font-mono font-medium text-accent">
                {form.symbol ? `$${form.symbol.toUpperCase()}` : ""}
              </span>
            </p>
            <p className="text-xs text-zinc-500">
              {mode === "curve"
                ? "1,000,000,000 supply · bonding curve"
                : supplyBig > 0n
                  ? `${supplyBig.toLocaleString("en-US")} supply`
                  : ""}
            </p>
          </div>
        </div>
      )}

      <div className="p-5 sm:p-6">
        {/* ——— Step 1: Identity ——— */}
        {wizardStep === 0 && (
          <div className="grid gap-4">
            <CoinGenerator onGenerated={applyGenerated} />
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              className="hidden"
              onChange={(e) => onPickLogo(e.target.files?.[0] ?? null)}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Coin name" hint={`${form.name.length}/32`}>
                <input
                  className={inputCls}
                  placeholder="Doge Wif Laser Eyes"
                  maxLength={32}
                  autoFocus
                  value={form.name}
                  onChange={(e) => set("name", e.target.value)}
                />
              </Field>
              <Field label="Ticker" hint={`${form.symbol.length}/10`}>
                <input
                  className={`${inputCls} uppercase`}
                  placeholder="LAZER"
                  maxLength={10}
                  value={form.symbol}
                  onChange={(e) =>
                    set("symbol", e.target.value.replace(/[^a-zA-Z0-9]/g, ""))
                  }
                />
              </Field>
            </div>
            <Field label="Logo">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex h-24 w-full items-center justify-center gap-3 rounded-xl border border-dashed border-white/20 bg-black/25 text-sm text-zinc-400 shadow-[inset_0_1.5px_3px_rgba(0,0,0,0.3)] transition-colors hover:border-accent/50 hover:bg-accent/[0.04] hover:text-zinc-200"
              >
                {logoPreview ? (
                  <>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={logoPreview}
                      alt="Logo preview"
                      className="size-16 rounded-full object-cover"
                    />
                    <span>Change logo</span>
                  </>
                ) : (
                  <span>Click to upload — PNG, JPG, WebP or GIF</span>
                )}
              </button>
            </Field>
            <button
              type="button"
              disabled={!!step1Error}
              onClick={() => setWizardStep(1)}
              className={ctaCls}
            >
              {step1Error ?? "Continue →"}
            </button>
          </div>
        )}

        {/* ——— Step 2: Story ——— */}
        {wizardStep === 1 && (
          <div className="grid gap-4">
            {mode === "mint" && (
              <Field label="Total supply">
                <input
                  className={inputCls}
                  inputMode="numeric"
                  autoFocus
                  value={formatSupply(form.supply)}
                  onChange={(e) => set("supply", e.target.value)}
                />
              </Field>
            )}
            <Field label="Description" hint="shown in wallets & explorers — optional">
              <textarea
                className={`${inputCls} min-h-20 resize-y`}
                placeholder="The first coin with actual laser eyes. Much wow."
                maxLength={500}
                value={form.description}
                onChange={(e) => set("description", e.target.value)}
              />
            </Field>

            <button
              type="button"
              onClick={() => setShowSocials((s) => !s)}
              className="w-fit text-sm text-zinc-400 transition-colors hover:text-zinc-200"
            >
              {showSocials ? "▾" : "▸"} Socials &amp; advanced (optional)
            </button>
            {showSocials && (
              <div className="grid gap-4 rounded-lg border border-white/10 bg-white/[0.02] p-4 sm:grid-cols-2">
                <Field label="Website">
                  <input
                    className={inputCls}
                    placeholder="https://…"
                    value={form.website}
                    onChange={(e) => set("website", e.target.value)}
                  />
                </Field>
                <Field label="Twitter / X">
                  <input
                    className={inputCls}
                    placeholder="https://x.com/…"
                    value={form.twitter}
                    onChange={(e) => set("twitter", e.target.value)}
                  />
                </Field>
                <Field label="Telegram">
                  <input
                    className={inputCls}
                    placeholder="https://t.me/…"
                    value={form.telegram}
                    onChange={(e) => set("telegram", e.target.value)}
                  />
                </Field>
                {mode === "mint" && (
                  <Field label="Decimals">
                    <input
                      className={inputCls}
                      type="number"
                      min={0}
                      max={9}
                      value={form.decimals}
                      onChange={(e) =>
                        set(
                          "decimals",
                          Math.max(0, Math.min(9, Number(e.target.value) || 0))
                        )
                      }
                    />
                  </Field>
                )}
              </div>
            )}

            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setWizardStep(0)}
                className={backCls}
              >
                ← Back
              </button>
              <button
                type="button"
                disabled={!!step2Error}
                onClick={() => setWizardStep(2)}
                className={ctaCls}
              >
                {step2Error ?? "Almost there →"}
              </button>
            </div>
          </div>
        )}

        {/* ——— Step 3: choose the launch path (curve is the default when
            the wallet is allow-listed; the /mint page locks the simple tool) */}
        {wizardStep === 2 && curveAllowed && !lockedMode && (
          <div className="mb-4 grid gap-2 sm:grid-cols-2">
            <ModeCard
              active={mode === "curve"}
              title="Launch on the bonding curve"
              badge="recommended"
              desc="Tradable on CoinBlast instantly. You earn 0.25% of every trade. Graduates to Raydium at 85 SOL."
              onClick={() => !busy && setModeChoice("curve")}
            />
            <ModeCard
              active={mode === "mint"}
              title="Simple mint"
              desc="Full supply to your wallet, no market. Create a pool yourself later."
              onClick={() => !busy && setModeChoice("mint")}
            />
          </div>
        )}

        {wizardStep === 2 && mode === "curve" && (
          <CurveLaunchStep
            form={form}
            logoFile={logoFile}
            onBack={() => setWizardStep(1)}
            onDone={(r) => {
              clearDraft(CREATE_DRAFT_KEY);
              setPhase({ step: "done", mint: r.mint, signature: r.signature, mode: "curve" });
              import("canvas-confetti").then(({ default: confetti }) =>
                confetti({ particleCount: 160, spread: 75, origin: { y: 0.6 } })
              );
            }}
          />
        )}

        {/* ——— Step 3 (simple mint): Review & launch ——— */}
        {wizardStep === 2 && mode === "mint" && (
          <div className="grid gap-4">
            <div>
              <p className="text-sm font-semibold">
                Revoke authorities{" "}
                <span className="normal-case text-zinc-500">
                  (selected by default)
                </span>
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-zinc-500">
                Active authorities are red flags for buyers and DEX screeners.
                Revoking all three is how coins pass rug checks — unselect only
                if you know what you&apos;re doing.
              </p>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-3">
              <RevokeCard
                icon={
                  <IconBase>
                    <line x1="2" x2="22" y1="12" y2="12" />
                    <line x1="12" x2="12" y1="2" y2="22" />
                    <path d="m20 16-4-4 4-4" />
                    <path d="m4 8 4 4-4 4" />
                    <path d="m16 4-4 4-4-4" />
                    <path d="m8 20 4-4 4 4" />
                  </IconBase>
                }
                title="Revoke Freeze"
                desc="Freeze authority can freeze holder wallets. Revoke so nobody ever can."
                checked={form.revokeFreeze}
                onChange={(v) => set("revokeFreeze", v)}
              />
              <RevokeCard
                icon={
                  <IconBase>
                    <circle cx="8" cy="8" r="6" />
                    <path d="M18.09 10.37A6 6 0 1 1 10.34 18" />
                    <path d="M7 6h1v4" />
                    <path d="m16.71 13.88.7.71-2.82 2.82" />
                  </IconBase>
                }
                title="Revoke Mint"
                desc="Mint authority can print more supply. Revoke to lock supply forever."
                checked={form.revokeMint}
                onChange={(v) => set("revokeMint", v)}
              />
              <RevokeCard
                icon={
                  <IconBase>
                    <path d="M12 20h9" />
                    <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
                  </IconBase>
                }
                title="Revoke Update"
                desc="Update authority can rewrite your metadata. Revoke to make it immutable."
                checked={form.revokeUpdate}
                onChange={(v) => set("revokeUpdate", v)}
              />
            </div>

            {/* Transparent cost breakdown */}
            <dl className="grid gap-1.5 rounded-lg border border-white/10 bg-white/[0.02] p-4 text-sm">
              <div className="flex justify-between">
                <dt className="text-zinc-500">Solana network rent &amp; fees</dt>
                <dd className="font-mono font-medium">~0.02 SOL</dd>
              </div>
              {FEE_SOL > 0 && (
                <div className="flex justify-between">
                  <dt className="text-zinc-500">Base service fee</dt>
                  <dd className="font-mono font-medium">{FEE_SOL} SOL</dd>
                </div>
              )}
              <div className="flex justify-between">
                <dt className="text-zinc-500">
                  Authority revokes ({revokeCount} × {REVOKE_FEE_SOL} SOL)
                </dt>
                <dd className="font-mono font-medium text-pos">
                  {revokeCount > 0 ? `${revokeFeeSol.toFixed(1)} SOL` : "—"}
                </dd>
              </div>
              <div className="mt-1 flex justify-between border-t border-white/10 pt-2">
                <dt className="text-zinc-400">Total</dt>
                <dd className="font-mono font-bold">
                  ~{(NETWORK_COST_SOL + totalFeeSol).toFixed(2)} SOL
                </dd>
              </div>
            </dl>

            {phase.step === "error" && (
              <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
                {phase.message}
              </p>
            )}

            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => !busy && setWizardStep(1)}
                className={backCls}
              >
                ← Back
              </button>
              {connected ? (
                <button
                  type="button"
                  disabled={!!step1Error || !!step2Error || busy}
                  onClick={createToken}
                  className={ctaCls}
                >
                  {phase.step === "uploading"
                    ? "> uploading metadata…"
                    : phase.step === "signing"
                      ? "> approve in wallet…"
                      : phase.step === "confirming"
                        ? "> confirming on-chain…"
                        : `Deploy $${form.symbol.toUpperCase() || "COIN"}`}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => openWalletModal(true)}
                  className={ctaCls}
                >
                  Connect wallet
                </button>
              )}
            </div>

            <p className="text-center text-xs text-zinc-600">
              Signed in your own wallet · keys never leave your device
            </p>

            {network === "devnet" && connected && (
              <button
                type="button"
                onClick={requestAirdrop}
                disabled={airdropBusy}
                className="text-center text-sm text-zinc-500 underline-offset-4 hover:text-zinc-300 hover:underline disabled:opacity-50"
              >
                {airdropBusy
                  ? "Requesting devnet SOL…"
                  : "Need devnet SOL? Get a free airdrop"}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

const inputCls = "field-input";

const ctaCls = "btn-primary h-11 flex-1 text-sm";

const backCls = "btn-secondary h-11 px-5 text-sm";

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="grid gap-1.5">
      <span className="flex items-baseline justify-between text-sm font-medium text-zinc-300">
        {label}
        {hint && <span className="text-xs text-zinc-600">{hint}</span>}
      </span>
      {children}
    </label>
  );
}

function IconBase({ children }: { children: React.ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="size-4"
      aria-hidden
    >
      {children}
    </svg>
  );
}

function RevokeCard({
  icon,
  title,
  desc,
  checked,
  onChange,
}: {
  icon: React.ReactNode;
  title: string;
  desc: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`flex flex-col rounded-xl border p-3 text-left transition-all ${
        checked
          ? "border-accent/50 bg-gradient-to-b from-accent/[0.12] to-accent/[0.04] shadow-[inset_0_1px_0_rgba(0,229,122,0.15)]"
          : "border-white/10 bg-white/[0.02] opacity-70 hover:border-white/20 hover:opacity-100"
      }`}
    >
      <span className="flex w-full items-center justify-between">
        <span
          className={`grid size-8 place-items-center rounded-lg border shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] ${
            checked
              ? "border-accent/40 bg-accent/10 text-accent"
              : "border-white/15 bg-white/[0.04] text-zinc-500"
          }`}
        >
          {icon}
        </span>
        <span
          className={`font-mono text-xs font-bold ${checked ? "text-pos" : "text-zinc-500"}`}
        >
          +{REVOKE_FEE_SOL} SOL
        </span>
      </span>
      <span className="mt-2.5 text-sm font-bold">{title}</span>
      <span className="mt-1 flex-1 text-[11px] leading-relaxed text-zinc-500">
        {desc}
      </span>
      <span
        className={`mt-3 grid h-8 w-full place-items-center rounded-full border text-[11px] font-bold uppercase tracking-wider transition-colors ${
          checked
            ? "border-accent/40 bg-accent/15 text-accent shadow-[inset_0_1px_0_rgba(0,229,122,0.2)]"
            : "border-white/15 text-zinc-500 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
        }`}
      >
        {checked ? "Selected ✓" : "Select"}
      </span>
    </button>
  );
}

function ModeCard({
  active,
  title,
  desc,
  badge,
  onClick,
}: {
  active: boolean;
  title: string;
  desc: string;
  badge?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onClick}
      className={`rounded-xl border p-3 text-left transition-all ${
        active
          ? "border-accent/50 bg-gradient-to-b from-accent/[0.12] to-accent/[0.04] shadow-[inset_0_1px_0_rgba(0,229,122,0.15)]"
          : "border-white/10 bg-white/[0.02] opacity-70 hover:border-white/20 hover:opacity-100"
      }`}
    >
      <span className="flex items-center gap-2 text-sm font-bold">
        {title}
        {badge && (
          <span className="rounded bg-accent/15 px-1.5 py-px text-[9px] font-bold uppercase tracking-wider text-accent">
            {badge}
          </span>
        )}
      </span>
      <span className="mt-1 block text-[11px] leading-relaxed text-zinc-500">{desc}</span>
    </button>
  );
}

function SuccessCard({
  mint,
  signature,
  name,
  symbol,
  logoPreview,
  network,
  mode,
  onReset,
}: {
  mint: string;
  signature: string;
  name: string;
  symbol: string;
  logoPreview: string | null;
  network: "devnet" | "mainnet-beta";
  mode: LaunchMode;
  onReset: () => void;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="rounded-2xl border border-accent/20 bg-gradient-to-b from-[#0d110e] to-[#090b0a] p-8 text-center shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_24px_60px_-24px_rgba(0,0,0,0.9)]">
      {logoPreview ? (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img
          src={logoPreview}
          alt=""
          className="mx-auto size-20 rounded-full object-cover ring-4 ring-pos/30"
        />
      ) : (
        <div className="mx-auto grid size-20 place-items-center rounded-full bg-white/5 text-3xl">
          🎉
        </div>
      )}
      <h2 className="mt-4 text-2xl font-bold">
        {name} <span className="font-mono text-pos">${symbol.toUpperCase()}</span>{" "}
        is live!
      </h2>
      <p className="mt-1 text-sm text-zinc-400">
        {mode === "curve"
          ? "Your coin is trading on the bonding curve — share it and let the buys roll in."
          : `Your token has been created on ${network === "mainnet-beta" ? "Solana mainnet" : "Solana devnet"}.`}
      </p>

      <button
        type="button"
        onClick={() => {
          navigator.clipboard.writeText(mint);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        }}
        className="mt-5 w-full truncate rounded-lg border border-white/10 bg-zinc-950/60 px-4 py-3 font-mono text-xs text-zinc-300 transition-colors hover:border-pos/40"
        title="Copy mint address"
      >
        {copied ? "Copied ✓" : mint}
      </button>

      <div className="mt-4 flex flex-wrap justify-center gap-3 text-sm">
        <a className="btn-secondary px-4 py-2 text-sm" href={`/coin/${mint}`}>
          View coin page →
        </a>
        <a
          className="btn-secondary px-4 py-2 text-sm"
          href={xIntentUrl(symbol, mint)}
          target="_blank"
          rel="noopener noreferrer"
        >
          Share on X ↗
        </a>
        <a
          className="btn-secondary px-4 py-2 text-sm"
          href={explorerUrl(`token/${mint}`, network)}
          target="_blank"
          rel="noopener noreferrer"
        >
          View on Solscan ↗
        </a>
        <a
          className="btn-secondary px-4 py-2 text-sm"
          href={explorerUrl(`tx/${signature}`, network)}
          target="_blank"
          rel="noopener noreferrer"
        >
          Transaction ↗
        </a>
      </div>

      {mode === "curve" ? (
        <a className="btn-primary mt-4 h-11 w-full text-sm" href={`/coin/${mint}`}>
          Open your coin page →
        </a>
      ) : (
        <>
          <a
            className="btn-primary mt-4 h-11 w-full text-sm"
            href={`/liquidity?mint=${mint}`}
          >
            Next step: create a liquidity pool
          </a>
          <p className="mt-2 text-xs text-zinc-600">
            No pool, no market — this is how your coin becomes tradable.
          </p>
        </>
      )}

      <button
        type="button"
        onClick={onReset}
        className="mt-6 text-sm text-zinc-400 underline-offset-4 hover:text-zinc-200 hover:underline"
      >
        Create another coin
      </button>
    </div>
  );
}
