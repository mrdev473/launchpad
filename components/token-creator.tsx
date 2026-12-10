"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type DragEvent,
} from "react";
import Link from "next/link";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { useConnectWallet } from "@/components/mobile-wallet-button";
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
  decodeDraftParam,
  type CreateDraft,
  type FormState,
} from "@/lib/create-draft";
import { explorerUrl } from "@/lib/network";
import { xIntentUrl } from "@/app/coin/[mint]/share-actions";
import { useNetwork } from "./solana-providers";

const U64_MAX = 2n ** 64n - 1n;

const FEE_WALLET = process.env.NEXT_PUBLIC_FEE_WALLET;
const FEE_SOL = Number(process.env.NEXT_PUBLIC_FEE_SOL ?? 0);
/** Fee charged per revoked authority, on top of the base service fee. */
const REVOKE_FEE_SOL = Number(process.env.NEXT_PUBLIC_REVOKE_FEE_SOL ?? 0.1);
/** Rough rent + transaction costs, matching the estimate shown in the UI. */
const NETWORK_COST_SOL = 0.02;

const ALLOWED_IMAGE_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
]);
const MAX_LOGO_INPUT_BYTES = 10 * 1024 * 1024; // Resized client-side to 512px PNG

const SUPPLY_PRESETS: { label: string; value: string }[] = [
  { label: "1M", value: "1000000" },
  { label: "100M", value: "100000000" },
  { label: "1B", value: "1000000000" },
  { label: "10B", value: "10000000000" },
];

type Phase =
  | { step: "idle" }
  | { step: "uploading" }
  | { step: "signing" }
  | { step: "confirming"; signature: string }
  | { step: "done"; mint: string; signature: string }
  | { step: "error"; message: string };

const STEP_LABELS = ["Identity", "Details", "Launch"];

function formatSupply(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  return digits ? BigInt(digits).toLocaleString("en-US") : "";
}

function formatSol(val: number): string {
  return Number(val.toFixed(4)).toString();
}

export function TokenCreator() {
  const { connection } = useConnection();
  const { publicKey, sendTransaction, signTransaction, connected } =
    useWallet();
  const { needsWalletApp, setVisible: openWalletModal } = useConnectWallet();
  const { network } = useNetwork();

  const [wizardStep, setWizardStep] = useState(0);
  const [form, setForm] = useState<FormState>(INITIAL_FORM);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [showSocials, setShowSocials] = useState(false);
  const [step1Attempted, setStep1Attempted] = useState(false);
  const [step2Attempted, setStep2Attempted] = useState(false);
  const [phase, setPhase] = useState<Phase>({ step: "idle" });
  const [airdropBusy, setAirdropBusy] = useState(false);
  const [solBalance, setSolBalance] = useState<number | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const symbolInputRef = useRef<HTMLInputElement>(null);
  const logoPreviewRef = useRef<string | null>(null);

  // Set when arriving from Explore ("Launch a coin in this meta") or /copy.
  const [metaHint, setMetaHint] = useState<string | null>(null);
  const [copiedFrom, setCopiedFrom] = useState<string | null>(null);

  // Serialized copy of the (resized) logo so the draft can round-trip it.
  const [logoDraft, setLogoDraft] = useState<CreateDraft["logo"]>(null);
  const draftRestored = useRef(false);

  // Revoke any object URL on unmount.
  useEffect(() => {
    return () => {
      if (logoPreviewRef.current?.startsWith("blob:")) {
        URL.revokeObjectURL(logoPreviewRef.current);
      }
    };
  }, []);

  // Restore any saved draft (or mobile wallet deep-link ?d= payload) once on
  // mount. Deferred via microtask so setState isn't synchronous in the effect.
  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (cancelled) return;
      const draft = loadDraft<CreateDraft>(CREATE_DRAFT_KEY);
      if (draft) {
        setForm({ ...INITIAL_FORM, ...draft.form });
        setShowSocials(Boolean(draft.showSocials));
        if (draft.copiedFrom) setCopiedFrom(draft.copiedFrom);
        if (draft.logo?.dataUrl) {
          try {
            setLogoFile(
              dataUrlToFile(draft.logo.dataUrl, draft.logo.name || "logo.png")
            );
            logoPreviewRef.current = draft.logo.dataUrl;
            setLogoPreview(draft.logo.dataUrl);
            setLogoDraft(draft.logo);
            setWizardStep(Math.min(Math.max(draft.wizardStep ?? 0, 0), 2));
          } catch {
            // Corrupt logo data: keep the text fields, stay on step 1.
          }
        }
      } else {
        // Check if we arrived from Safari/Chrome via a mobile wallet deep link.
        const url = new URL(window.location.href);
        const encoded = url.searchParams.get("d");
        if (encoded) {
          const decoded = decodeDraftParam(encoded);
          if (decoded) {
            setForm((f) => ({ ...f, ...decoded }));
            if (decoded.website || decoded.twitter || decoded.telegram) {
              setShowSocials(true);
            }
          }
          url.searchParams.delete("d");
          window.history.replaceState({}, "", url.pathname + url.search + url.hash);
        }
      }

      const prefill = consumeMetaPrefill();
      if (prefill) {
        setMetaHint(prefill.meta);
        setForm((f) =>
          f.description.trim() ? f : { ...f, description: prefill.description }
        );
      }
      draftRestored.current = true;
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Persist the draft (debounced) so a refresh doesn't wipe the form.
  useEffect(() => {
    if (!draftRestored.current) return;
    if (phase.step === "done") {
      clearDraft(CREATE_DRAFT_KEY);
      return;
    }
    const pristine =
      wizardStep === 0 &&
      !logoDraft &&
      !copiedFrom &&
      JSON.stringify(form) === JSON.stringify(INITIAL_FORM);
    if (pristine) {
      clearDraft(CREATE_DRAFT_KEY);
      return;
    }
    const t = setTimeout(() => {
      saveDraft(CREATE_DRAFT_KEY, {
        form,
        wizardStep,
        showSocials,
        logo: logoDraft,
        ...(copiedFrom ? { copiedFrom } : {}),
      } satisfies CreateDraft);
    }, 300);
    return () => clearTimeout(t);
  }, [form, wizardStep, showSocials, logoDraft, copiedFrom, phase.step]);

  // Live SOL balance check when connected (used for upfront Step 3 feedback).
  useEffect(() => {
    let cancelled = false;
    if (!publicKey) {
      Promise.resolve().then(() => {
        if (!cancelled) setSolBalance(null);
      });
      return () => {
        cancelled = true;
      };
    }
    connection
      .getBalance(publicKey)
      .then((b) => {
        if (!cancelled) setSolBalance(b / LAMPORTS_PER_SOL);
      })
      .catch(() => {
        if (!cancelled) setSolBalance(null);
      });
    return () => {
      cancelled = true;
    };
  }, [publicKey, connection, wizardStep]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const supplyDigits = form.supply.replace(/\D/g, "");
  const supplyBig = supplyDigits ? BigInt(supplyDigits) : 0n;

  const revokeCount = [form.revokeFreeze, form.revokeMint, form.revokeUpdate]
    .filter(Boolean).length;
  const revokeFeeSol = +(revokeCount * REVOKE_FEE_SOL).toFixed(4);
  const totalFeeSol = +(FEE_SOL + revokeFeeSol).toFixed(4);
  const chargedFeeSol = FEE_WALLET ? totalFeeSol : 0;
  const estimatedTotalSol = +(NETWORK_COST_SOL + totalFeeSol).toFixed(4);
  const requiredSol = +(NETWORK_COST_SOL + chargedFeeSol).toFixed(4);

  const step1Error = useMemo(() => {
    if (!form.name.trim()) return "Enter a token name to continue";
    if (form.name.length > 32) return "Name must be 32 characters or fewer";
    if (!form.symbol.trim()) return "Enter a token symbol to continue";
    if (!logoFile) return "Upload a token image to continue";
    return null;
  }, [form.name, form.symbol, logoFile]);

  const step2Error = useMemo(() => {
    if (supplyBig < 1n) return "Supply must be at least 1";
    if (supplyBig * 10n ** BigInt(form.decimals) > U64_MAX)
      return "Supply too large for Solana (lower supply or decimals)";
    return null;
  }, [supplyBig, form.decimals]);

  const busy =
    phase.step === "uploading" ||
    phase.step === "signing" ||
    phase.step === "confirming";

  const onPickLogo = useCallback((file: File | null) => {
    if (fileInputRef.current) fileInputRef.current.value = "";
    setLogoError(null);

    if (file) {
      if (file.type && !ALLOWED_IMAGE_TYPES.has(file.type)) {
        setLogoError("Unsupported file type — use PNG, JPG, WebP, or GIF.");
        return;
      }
      if (file.size > MAX_LOGO_INPUT_BYTES) {
        setLogoError("Image is too large (max 10 MB).");
        return;
      }
    }

    if (logoPreviewRef.current?.startsWith("blob:")) {
      URL.revokeObjectURL(logoPreviewRef.current);
    }

    if (!file) {
      setLogoFile(null);
      logoPreviewRef.current = null;
      setLogoPreview(null);
      setLogoDraft(null);
      return;
    }

    const previewUrl = URL.createObjectURL(file);
    logoPreviewRef.current = previewUrl;
    setLogoFile(file);
    setLogoPreview(previewUrl);

    resizeLogo(file)
      .then(blobToDataUrl)
      .then((dataUrl) => setLogoDraft({ dataUrl, name: file.name }))
      .catch(() => {
        setLogoError("Could not read this image — try a PNG or JPG.");
        setLogoFile(null);
        if (logoPreviewRef.current?.startsWith("blob:")) {
          URL.revokeObjectURL(logoPreviewRef.current);
        }
        logoPreviewRef.current = null;
        setLogoPreview(null);
        setLogoDraft(null);
      });
  }, []);

  const onDropLogo = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0] ?? null;
    if (file) onPickLogo(file);
  };

  const onPasteLogo = (e: ClipboardEvent<HTMLDivElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.kind === "file" && item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          onPickLogo(file);
          return;
        }
      }
    }
  };

  const advanceStep1 = () => {
    if (step1Error) {
      setStep1Attempted(true);
      if (!form.name.trim() || form.name.length > 32) {
        nameInputRef.current?.focus();
      } else if (!form.symbol.trim()) {
        symbolInputRef.current?.focus();
      } else if (!logoFile) {
        fileInputRef.current?.click();
      }
      return;
    }
    setStep1Attempted(false);
    setWizardStep(1);
  };

  const advanceStep2 = () => {
    if (step2Error) {
      setStep2Attempted(true);
      return;
    }
    setStep2Attempted(false);
    setWizardStep(2);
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
      const bal = await connection.getBalance(publicKey);
      setSolBalance(bal / LAMPORTS_PER_SOL);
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
      setSolBalance(balance / LAMPORTS_PER_SOL);
      if (balance < requiredSol * LAMPORTS_PER_SOL)
        throw new Error(
          `Not enough SOL: launching this coin costs ~${requiredSol.toFixed(
            2
          )} SOL but your wallet only has ${(
            balance / LAMPORTS_PER_SOL
          ).toFixed(3)} SOL. Top up or uncheck optional revokes and try again.`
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
      let rawTx: Buffer | null = null;
      if (signTransaction) {
        // Phantom's multi-signer guidance: the wallet must sign before any
        // other signer, so the mint keypair signs after, never before.
        const signed = await signTransaction(transaction);
        signed.partialSign(mintKeypair);
        rawTx = signed.serialize();
        signature = await connection.sendRawTransaction(rawTx);
      } else {
        // Wallets without signTransaction (some mobile ones) can only take
        // pre-signed extra signers.
        signature = await sendTransaction(transaction, connection, {
          signers: [mintKeypair],
        });
      }

      setPhase({ step: "confirming", signature });
      const resend = rawTx
        ? setInterval(() => {
            connection
              .sendRawTransaction(rawTx!, { skipPreflight: true })
              .catch(() => {});
          }, 2_000)
        : null;
      const result = await connection
        .confirmTransaction(
          { signature, blockhash, lastValidBlockHeight },
          "confirmed"
        )
        .finally(() => {
          if (resend) clearInterval(resend);
        });
      if (result.value.err)
        throw new Error(explainTransactionFailure(result.value.err));

      clearDraft(CREATE_DRAFT_KEY);
      addMyToken({
        mint: mint.toBase58(),
        name: form.name.trim(),
        symbol: form.symbol.trim().toUpperCase(),
        image: logoUrl,
        network,
        createdAt: Date.now(),
      });

      setPhase({ step: "done", mint: mint.toBase58(), signature });

      const recordBody = JSON.stringify({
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
      });
      void (async () => {
        for (let attempt = 0; attempt < 6; attempt++) {
          if (attempt > 0)
            await new Promise((r) => setTimeout(r, 3_000 * attempt));
          try {
            const res = await fetch("/api/launches", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: recordBody,
            });
            if (res.ok || res.status === 400) return;
          } catch {
            // network blip — retry
          }
        }
      })();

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
    requiredSol,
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
        onReset={() => {
          setForm(INITIAL_FORM);
          setCopiedFrom(null);
          setStep1Attempted(false);
          setStep2Attempted(false);
          onPickLogo(null);
          setPhase({ step: "idle" });
          setWizardStep(0);
        }}
      />
    );
  }

  const hasIdentity = Boolean(form.name || form.symbol || logoPreview);
  const shortOnSol =
    connected && solBalance !== null && solBalance < requiredSol;

  return (
    <div onPaste={wizardStep === 0 ? onPasteLogo : undefined}>
      {/* Step progress sits cleanly above the card with generous breathing room */}
      <ol
        className="mb-6 flex items-center justify-center gap-2 sm:gap-3"
        aria-label="Progress"
      >
        {STEP_LABELS.map((label, i) => {
          const canJump =
            !busy &&
            (i < wizardStep ||
              (i === 1 && !step1Error) ||
              (i === 2 && !step1Error && !step2Error));
          return (
            <li key={label} className="flex items-center gap-2 sm:gap-3">
              <button
                type="button"
                disabled={!canJump && i !== wizardStep}
                onClick={() => canJump && setWizardStep(i)}
                className="group flex items-center gap-2 disabled:cursor-default"
                aria-current={i === wizardStep ? "step" : undefined}
              >
                <span
                  className={`grid size-8 place-items-center rounded-full text-xs font-bold transition-all ${
                    i === wizardStep
                      ? "border border-[#00a95c] bg-gradient-to-b from-[#45ffab] via-[#00e57a] to-[#00c065] text-[#04170c] shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_2px_12px_-2px_rgba(0,229,122,0.55)]"
                      : i < wizardStep
                        ? "border border-accent/40 bg-accent/15 text-accent"
                        : "border border-white/10 bg-white/[0.05] text-zinc-500"
                  }`}
                >
                  {i < wizardStep ? "✓" : i + 1}
                </span>
                <span
                  className={`hidden text-xs font-medium sm:inline ${
                    i === wizardStep
                      ? "text-zinc-100"
                      : i < wizardStep
                        ? "text-zinc-400 group-hover:text-zinc-200"
                        : "text-zinc-600"
                  }`}
                >
                  {label}
                </span>
              </button>
              {i < STEP_LABELS.length - 1 && (
                <span
                  className={`h-px w-8 sm:w-12 ${
                    i < wizardStep ? "bg-accent/45" : "bg-white/12"
                  }`}
                />
              )}
            </li>
          );
        })}
      </ol>

      <div className="rounded-2xl border border-white/[0.08] bg-gradient-to-b from-[#0e120f] to-[#090b0a] shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_24px_60px_-24px_rgba(0,0,0,0.9)]">
        {/* Early mobile prompt: open inside Phantom/Solflare before uploading logo */}
        {needsWalletApp && wizardStep === 0 && (
          <div className="mx-5 mt-5 flex items-center justify-between gap-3 rounded-xl border border-accent/20 bg-accent/[0.05] px-3.5 py-2.5 text-xs text-zinc-300 sm:mx-6">
            <span>
              On mobile? Launch inside{" "}
              <strong className="text-zinc-100">Phantom</strong> or{" "}
              <strong className="text-zinc-100">Solflare</strong> so your wallet
              connects cleanly.
            </span>
            <button
              type="button"
              onClick={() => openWalletModal(true)}
              className="shrink-0 rounded-full border border-accent/40 bg-accent/15 px-3 py-1 font-semibold text-accent transition-colors hover:bg-accent/25"
            >
              Open app
            </button>
          </div>
        )}

        {copiedFrom && wizardStep < 2 && (
          <div className="mx-5 mt-5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-accent/20 bg-accent/[0.06] px-4 py-2.5 text-xs text-zinc-300 sm:mx-6">
            <span>
              Copied <strong className="font-mono text-accent">${copiedFrom}</strong>{" "}
              — tweak anything or launch right away.
            </span>
            <div className="flex items-center gap-3">
              {!step1Error && !step2Error && (
                <button
                  type="button"
                  onClick={() => setWizardStep(2)}
                  className="font-semibold text-accent underline-offset-4 hover:underline"
                >
                  Jump to Launch →
                </button>
              )}
              <button
                type="button"
                onClick={() => setCopiedFrom(null)}
                className="text-zinc-500 transition-colors hover:text-zinc-300"
                aria-label="Dismiss copied banner"
              >
                ✕
              </button>
            </div>
          </div>
        )}

        {metaHint && (
          <p className="mx-5 mt-5 flex items-center justify-between gap-3 rounded-xl border border-accent/20 bg-accent/[0.06] px-4 py-2.5 text-xs text-zinc-300 sm:mx-6">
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

        {/* Live coin preview — shown on Steps 2 & 3 (or once identity is filled on Step 1) */}
        {hasIdentity && (wizardStep > 0 || Boolean(form.name && form.symbol)) && (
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
                {supplyBig > 0n
                  ? `${supplyBig.toLocaleString("en-US")} supply · ${form.decimals} decimals`
                  : ""}
              </p>
            </div>
          </div>
        )}

        <div className="p-5 sm:p-7">
          {/* ——— Step 1: Identity ——— */}
          {wizardStep === 0 && (
            <div className="grid gap-5">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="hidden"
                onChange={(e) => onPickLogo(e.target.files?.[0] ?? null)}
              />
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Token Name" hint={`${form.name.length}/32`}>
                  <input
                    ref={nameInputRef}
                    className={inputCls}
                    placeholder="Doge Wif Laser Eyes"
                    maxLength={32}
                    value={form.name}
                    onChange={(e) => set("name", e.target.value)}
                  />
                </Field>
                <Field label="Token Symbol" hint={`${form.symbol.length}/10`}>
                  <input
                    ref={symbolInputRef}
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

              <div className="grid gap-1.5">
                <span className="flex items-baseline justify-between gap-3 text-sm font-medium text-zinc-300">
                  Token Image
                  <span className="text-xs text-zinc-600">
                    PNG, JPG, WebP or GIF
                  </span>
                </span>
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={onDropLogo}
                  className="relative"
                >
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className={`flex min-h-[156px] w-full flex-col items-center justify-center gap-2.5 rounded-xl border border-dashed px-4 py-6 text-center transition-colors ${
                      dragging
                        ? "border-accent bg-accent/[0.08] text-zinc-100"
                        : "border-white/18 bg-black/25 text-zinc-400 shadow-[inset_0_1.5px_3px_rgba(0,0,0,0.3)] hover:border-accent/50 hover:bg-accent/[0.04] hover:text-zinc-200"
                    }`}
                  >
                    {logoPreview ? (
                      <div className="flex flex-col items-center gap-2.5 sm:flex-row sm:gap-4">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={logoPreview}
                          alt="Logo preview"
                          className="size-20 rounded-full object-cover ring-2 ring-accent/40"
                        />
                        <div className="text-center sm:text-left">
                          <p className="text-sm font-semibold text-zinc-100">
                            Logo ready
                          </p>
                          <p className="mt-0.5 text-xs text-zinc-500">
                            Click or drop another image to replace
                          </p>
                        </div>
                      </div>
                    ) : (
                      <>
                        <span className="grid size-11 place-items-center rounded-full border border-white/10 bg-white/[0.05] text-zinc-300">
                          <svg
                            viewBox="0 0 24 24"
                            className="size-5"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.75"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden
                          >
                            <path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242" />
                            <path d="M12 12v9" />
                            <path d="m16 16-4-4-4 4" />
                          </svg>
                        </span>
                        <div>
                          <p className="text-sm text-zinc-300">
                            <strong className="font-semibold text-zinc-100">
                              Click to upload
                            </strong>{" "}
                            or drag and drop
                          </p>
                          <p className="mt-0.5 text-xs text-zinc-500">
                            Square works best · paste with Ctrl/⌘+V
                          </p>
                        </div>
                      </>
                    )}
                  </button>
                  {logoPreview && (
                    <button
                      type="button"
                      onClick={() => onPickLogo(null)}
                      aria-label="Remove logo"
                      title="Remove logo"
                      className="absolute right-2.5 top-2.5 grid size-7 place-items-center rounded-full border border-white/15 bg-black/70 text-sm text-zinc-300 transition-colors hover:border-red-400/60 hover:text-red-300"
                    >
                      ✕
                    </button>
                  )}
                </div>
                {logoError && (
                  <p className="text-xs text-red-300">{logoError}</p>
                )}
              </div>

              {step1Attempted && step1Error && (
                <p className="rounded-lg border border-amber-500/25 bg-amber-500/[0.07] px-3.5 py-2.5 text-xs text-amber-200">
                  {step1Error}
                </p>
              )}

              <div className="flex flex-col-reverse items-center justify-between gap-3 pt-1 sm:flex-row">
                {JSON.stringify(form) !== JSON.stringify(INITIAL_FORM) ||
                logoPreview ? (
                  <button
                    type="button"
                    onClick={() => {
                      setForm(INITIAL_FORM);
                      setShowSocials(false);
                      setCopiedFrom(null);
                      setStep1Attempted(false);
                      onPickLogo(null);
                    }}
                    className="text-xs text-zinc-500 underline-offset-4 transition-colors hover:text-zinc-300 hover:underline"
                  >
                    Clear form
                  </button>
                ) : (
                  <span className="hidden text-xs text-zinc-600 sm:inline">
                    Step 1 of 3 · Takes under a minute
                  </span>
                )}
                <button
                  type="button"
                  onClick={advanceStep1}
                  className="btn-primary h-11 w-full px-7 text-sm sm:w-auto"
                >
                  Next →
                </button>
              </div>
            </div>
          )}

          {/* ——— Step 2: Details ——— */}
          {wizardStep === 1 && (
            <div className="grid gap-5">
              <div className="grid gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="coin-supply"
                    className="text-sm font-medium text-zinc-300"
                  >
                    Total Supply
                  </label>
                  <div className="flex items-center gap-1.5">
                    {SUPPLY_PRESETS.map((p) => {
                      const active = supplyDigits === p.value;
                      return (
                        <button
                          key={p.label}
                          type="button"
                          onClick={() => set("supply", p.value)}
                          className={`rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold transition-colors ${
                            active
                              ? "border-accent/50 bg-accent/15 text-accent"
                              : "border-white/10 bg-white/[0.04] text-zinc-400 hover:border-white/20 hover:text-zinc-200"
                          }`}
                        >
                          {p.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <input
                  id="coin-supply"
                  className={inputCls}
                  inputMode="numeric"
                  value={formatSupply(form.supply)}
                  onChange={(e) => set("supply", e.target.value)}
                />
              </div>

              <Field
                label="Description"
                hint="shown in wallets & explorers — optional"
              >
                <textarea
                  className={`${inputCls} min-h-24 resize-y`}
                  placeholder="The first coin with actual laser eyes. Much wow."
                  maxLength={500}
                  value={form.description}
                  onChange={(e) => set("description", e.target.value)}
                />
              </Field>

              <button
                type="button"
                onClick={() => setShowSocials((s) => !s)}
                className="flex w-fit items-center gap-1.5 text-sm text-zinc-400 transition-colors hover:text-zinc-200"
              >
                <span>{showSocials ? "▾" : "▸"}</span>
                <span>Socials &amp; decimals (optional)</span>
                <span className="text-xs text-zinc-600">
                  · boosts DexScreener trust
                </span>
              </button>
              {showSocials && (
                <div className="grid gap-4 rounded-xl border border-white/10 bg-white/[0.02] p-4 sm:grid-cols-2">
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
                  <Field label="Decimals" hint="9 is standard">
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
                </div>
              )}

              {step2Attempted && step2Error && (
                <p className="rounded-lg border border-amber-500/25 bg-amber-500/[0.07] px-3.5 py-2.5 text-xs text-amber-200">
                  {step2Error}
                </p>
              )}

              <div className="flex gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setWizardStep(0)}
                  className={backCls}
                >
                  ← Back
                </button>
                <button
                  type="button"
                  onClick={advanceStep2}
                  className={ctaCls}
                >
                  Next: Review &amp; Launch →
                </button>
              </div>
            </div>
          )}

          {/* ——— Step 3: Review & launch ——— */}
          {wizardStep === 2 && (
            <div className="grid gap-5">
              <div>
                <p className="text-sm font-semibold">
                  Revoke authorities{" "}
                  <span className="font-normal text-zinc-500">
                    (recommended for rug checks)
                  </span>
                </p>
                <p className="mt-1 text-xs leading-relaxed text-zinc-500">
                  Active authorities are red flags on DexScreener and RugCheck.
                  All three are selected by default — toggle any off if you want
                  to keep control.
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
                  tag="RugCheck ✓"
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
                  tag="RugCheck ✓"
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
                  tag="Immutable"
                  desc="Update authority can rewrite your metadata. Revoke to make it immutable."
                  checked={form.revokeUpdate}
                  onChange={(v) => set("revokeUpdate", v)}
                />
              </div>

              {/* Transparent cost breakdown */}
              <dl className="grid gap-1.5 rounded-xl border border-white/10 bg-white/[0.02] p-4 text-sm">
                <div className="flex justify-between">
                  <dt className="text-zinc-500">Solana network rent &amp; fees</dt>
                  <dd className="font-mono font-medium">~0.02 SOL</dd>
                </div>
                {FEE_SOL > 0 && (
                  <div className="flex justify-between">
                    <dt className="text-zinc-500">Base service fee</dt>
                    <dd className="font-mono font-medium">
                      {formatSol(FEE_SOL)} SOL
                    </dd>
                  </div>
                )}
                <div className="flex justify-between">
                  <dt className="text-zinc-500">
                    Authority revokes ({revokeCount} ×{" "}
                    {formatSol(REVOKE_FEE_SOL)} SOL)
                  </dt>
                  <dd className="font-mono font-medium text-pos">
                    {revokeCount > 0 ? `${formatSol(revokeFeeSol)} SOL` : "—"}
                  </dd>
                </div>
                <div className="mt-1 flex justify-between border-t border-white/10 pt-2">
                  <dt className="font-medium text-zinc-300">Total</dt>
                  <dd className="font-mono font-bold">
                    ~{estimatedTotalSol.toFixed(2)} SOL
                  </dd>
                </div>
                {connected && solBalance !== null && (
                  <div className="flex justify-between text-xs">
                    <dt className="text-zinc-500">Your wallet balance</dt>
                    <dd
                      className={`font-mono font-medium ${
                        shortOnSol ? "text-amber-300" : "text-zinc-400"
                      }`}
                    >
                      {solBalance.toFixed(3)} SOL
                    </dd>
                  </div>
                )}
              </dl>

              {shortOnSol && (
                <p className="rounded-lg border border-amber-500/25 bg-amber-500/[0.07] px-4 py-3 text-xs leading-relaxed text-amber-200">
                  You need ~{(requiredSol - (solBalance ?? 0)).toFixed(3)} more
                  SOL to launch with these options. Top up your wallet or
                  uncheck optional revokes above.
                </p>
              )}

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
                      ? "Uploading metadata…"
                      : phase.step === "signing"
                        ? "Approve in wallet…"
                        : phase.step === "confirming"
                          ? "Confirming on Solana…"
                          : `Launch $${form.symbol.toUpperCase() || "COIN"} · ~${estimatedTotalSol.toFixed(2)} SOL`}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => openWalletModal(true)}
                    className={ctaCls}
                  >
                    Connect wallet to launch
                  </button>
                )}
              </div>

              <p className="text-center text-xs text-zinc-600">
                Signed in your own wallet · Token-2022 standard · keys never
                leave your device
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
      <span className="flex items-baseline justify-between gap-3 text-sm font-medium text-zinc-300">
        {label}
        {hint && (
          <span className="text-right text-xs text-zinc-600">{hint}</span>
        )}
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
  tag,
  desc,
  checked,
  onChange,
}: {
  icon: React.ReactNode;
  title: string;
  tag: string;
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
      className={`flex flex-col rounded-xl border p-3.5 text-left transition-all ${
        checked
          ? "border-accent/50 bg-gradient-to-b from-accent/[0.12] to-accent/[0.04] shadow-[inset_0_1px_0_rgba(0,229,122,0.15)]"
          : "border-white/10 bg-white/[0.02] opacity-75 hover:border-white/20 hover:opacity-100"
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
          className={`font-mono text-xs font-bold ${
            checked ? "text-pos" : "text-zinc-500"
          }`}
        >
          +{formatSol(REVOKE_FEE_SOL)} SOL
        </span>
      </span>
      <span className="mt-2.5 flex items-center justify-between gap-2">
        <span className="text-sm font-bold">{title}</span>
        <span
          className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
            checked
              ? "bg-accent/15 text-accent"
              : "bg-white/[0.06] text-zinc-500"
          }`}
        >
          {tag}
        </span>
      </span>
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

function SuccessCard({
  mint,
  signature,
  name,
  symbol,
  logoPreview,
  network,
  onReset,
}: {
  mint: string;
  signature: string;
  name: string;
  symbol: string;
  logoPreview: string | null;
  network: "devnet" | "mainnet-beta";
  onReset: () => void;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="rounded-2xl border border-accent/25 bg-gradient-to-b from-[#0e120f] to-[#090b0a] p-6 text-center shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_24px_60px_-24px_rgba(0,0,0,0.9)] sm:p-8">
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
        {name}{" "}
        <span className="font-mono text-pos">${symbol.toUpperCase()}</span> is
        live!
      </h2>
      <p className="mt-1 text-sm text-zinc-400">
        Your token has been created on{" "}
        {network === "mainnet-beta" ? "Solana mainnet" : "Solana devnet"}.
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

      {/* Primary upsell first so creators make their coin tradable right away */}
      <div className="mt-5 rounded-xl border border-accent/25 bg-accent/[0.05] p-4">
        <p className="text-xs font-semibold uppercase tracking-wider text-accent">
          Step 2 of 2 — Make ${symbol.toUpperCase()} tradable
        </p>
        <p className="mt-1 text-xs text-zinc-400">
          Without a liquidity pool, nobody can buy or sell your coin yet.
        </p>
        <Link
          className="btn-primary mt-3 h-11 w-full text-sm"
          href={`/liquidity?mint=${mint}`}
        >
          Create Raydium Liquidity Pool →
        </Link>
      </div>

      <div className="mt-5 flex flex-wrap justify-center gap-2.5 text-sm">
        <Link className="btn-secondary px-4 py-2 text-xs sm:text-sm" href={`/coin/${mint}`}>
          View coin page →
        </Link>
        <a
          className="btn-secondary px-4 py-2 text-xs sm:text-sm"
          href={xIntentUrl(symbol, mint)}
          target="_blank"
          rel="noopener noreferrer"
        >
          Share on X ↗
        </a>
        <a
          className="btn-secondary px-4 py-2 text-xs sm:text-sm"
          href={explorerUrl(`token/${mint}`, network)}
          target="_blank"
          rel="noopener noreferrer"
        >
          Solscan ↗
        </a>
        <a
          className="btn-secondary px-4 py-2 text-xs sm:text-sm"
          href={explorerUrl(`tx/${signature}`, network)}
          target="_blank"
          rel="noopener noreferrer"
        >
          Transaction ↗
        </a>
      </div>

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
