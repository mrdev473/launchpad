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
import { trackFunnel } from "@/lib/funnel";
import { xIntentUrl } from "@/app/coin/[mint]/share-actions";
import { QuickIconPicker } from "./quick-icon-picker";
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
const MAX_LOGO_INPUT_BYTES = 10 * 1024 * 1024;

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
  const [showQuickIcon, setShowQuickIcon] = useState(false);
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

  const [metaHint, setMetaHint] = useState<string | null>(null);
  const [copiedFrom, setCopiedFrom] = useState<string | null>(null);

  const [logoDraft, setLogoDraft] = useState<CreateDraft["logo"]>(null);
  const draftRestored = useRef(false);

  useEffect(() => {
    return () => {
      if (logoPreviewRef.current?.startsWith("blob:")) {
        URL.revokeObjectURL(logoPreviewRef.current);
      }
    };
  }, []);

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
            const targetStep = Math.min(Math.max(draft.wizardStep ?? 0, 0), 2);
            setWizardStep(targetStep);
            if (targetStep === 2) trackFunnel("step3_reached");
          } catch {
            // Corrupt logo data: keep the text fields, stay on step 1.
          }
        }
      } else {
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

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    if (key === "name" || key === "symbol") trackFunnel("step1_started");
    setForm((f) => ({ ...f, [key]: value }));
  };

  const supplyDigits = form.supply.replace(/\D/g, "");
  const supplyBig = supplyDigits ? BigInt(supplyDigits) : 0n;

  const revokeCount = [form.revokeFreeze, form.revokeMint, form.revokeUpdate]
    .filter(Boolean).length;
  const revokeFeeSol = +(revokeCount * REVOKE_FEE_SOL).toFixed(4);
  const totalFeeSol = +(FEE_SOL + revokeFeeSol).toFixed(4);
  const chargedFeeSol = FEE_WALLET ? totalFeeSol : 0;
  const minBaseSol = +(NETWORK_COST_SOL + (FEE_WALLET ? FEE_SOL : 0)).toFixed(4);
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
    setShowQuickIcon(false);
    trackFunnel("step1_started");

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
    trackFunnel("step2_reached");
    setWizardStep(1);
  };

  const advanceStep2 = () => {
    if (step2Error) {
      setStep2Attempted(true);
      return;
    }
    setStep2Attempted(false);
    trackFunnel("step3_reached");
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
    trackFunnel("launch_clicked");
    try {
      setPhase({ step: "uploading" });

      const balance = await connection.getBalance(publicKey);
      setSolBalance(balance / LAMPORTS_PER_SOL);
      if (balance < requiredSol * LAMPORTS_PER_SOL) {
        trackFunnel("launch_insufficient_sol");
        throw new Error(
          `Not enough SOL: launching this coin costs ~${requiredSol.toFixed(
            2
          )} SOL but your wallet only has ${(
            balance / LAMPORTS_PER_SOL
          ).toFixed(3)} SOL. Top up or turn off optional revokes and try again.`
        );
      }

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

      const sim = await connection.simulateTransaction(transaction);
      if (sim.value.err)
        throw new Error(explainSimulationError(sim.value.err, sim.value.logs));

      let signature: string;
      let rawTx: Buffer | null = null;
      if (signTransaction) {
        const signed = await signTransaction(transaction);
        signed.partialSign(mintKeypair);
        rawTx = signed.serialize();
        signature = await connection.sendRawTransaction(rawTx);
      } else {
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
      trackFunnel("launch_success", false);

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
      confetti({ particleCount: 140, spread: 70, origin: { y: 0.6 } });
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      const declined = /reject|cancel|declin/i.test(message);
      if (declined) {
        trackFunnel("launch_declined", false);
      } else if (!/Not enough SOL/i.test(message)) {
        trackFunnel("launch_error", false);
      }
      setPhase({
        step: "error",
        message: declined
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

  const shortOnSol =
    connected && solBalance !== null && solBalance < requiredSol;

  // Track upfront low-SOL friction once when the user lands on Step 3 short.
  useEffect(() => {
    if (wizardStep === 2 && shortOnSol && phase.step !== "done") {
      trackFunnel("launch_insufficient_sol");
    }
  }, [wizardStep, shortOnSol, phase.step]);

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

  const canAffordBase =
    shortOnSol && solBalance !== null && solBalance >= minBaseSol && revokeCount > 0;
  const affordableRevokes =
    canAffordBase && solBalance !== null && REVOKE_FEE_SOL > 0 && FEE_WALLET
      ? Math.min(
          revokeCount,
          Math.max(0, Math.floor((solBalance - minBaseSol) / REVOKE_FEE_SOL))
        )
      : 0;

  const applyAffordableRevokes = (targetCount: number) => {
    trackFunnel("low_sol_rescue");
    setPhase({ step: "idle" });
    setForm((f) => ({
      ...f,
      // Prioritize Mint & Freeze revokes (most important for RugCheck).
      revokeMint: targetCount >= 1,
      revokeFreeze: targetCount >= 2,
      revokeUpdate: targetCount >= 3,
    }));
  };

  return (
    <div onPaste={wizardStep === 0 ? onPasteLogo : undefined}>
      {/* Matte, clean 1-2-3 stepper */}
      <ol
        className="mb-5 flex items-center justify-center gap-2 sm:mb-6 sm:gap-3"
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
                  className={`grid size-7 place-items-center rounded-lg text-xs font-bold transition-colors sm:size-8 ${
                    i === wizardStep
                      ? "bg-accent text-[#05130b]"
                      : i < wizardStep
                        ? "border border-accent/40 bg-accent/15 text-accent"
                        : "border border-white/[0.08] bg-[#161a22] text-zinc-500"
                  }`}
                >
                  {i < wizardStep ? "✓" : i + 1}
                </span>
                <span
                  className={`text-xs font-medium ${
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
                  className={`h-px w-6 sm:w-12 ${
                    i < wizardStep ? "bg-accent/50" : "bg-white/[0.1]"
                  }`}
                />
              )}
            </li>
          );
        })}
      </ol>

      <div className="surface-card">
        {needsWalletApp && wizardStep === 0 && (
          <div className="mx-5 mt-5 flex items-center justify-between gap-3 rounded-lg border border-white/[0.08] bg-[#161a22] px-3.5 py-2.5 text-xs text-zinc-300 sm:mx-6">
            <span>
              On mobile? Open in{" "}
              <strong className="text-zinc-100">Phantom</strong> or{" "}
              <strong className="text-zinc-100">Solflare</strong> so your wallet
              connects cleanly.
            </span>
            <button
              type="button"
              onClick={() => openWalletModal(true)}
              className="btn-subtle h-7 shrink-0 px-2.5 text-xs"
            >
              Open app
            </button>
          </div>
        )}

        {copiedFrom && (
          <div className="mx-5 mt-5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-accent/25 bg-accent/[0.06] px-4 py-2.5 text-xs text-zinc-300 sm:mx-6">
            <span>
              Copied{" "}
              <strong className="font-mono text-accent">${copiedFrom}</strong> —{" "}
              {wizardStep === 2
                ? "ready to launch in one signature."
                : "edit anything or launch right away."}
            </span>
            <div className="flex items-center gap-3">
              {wizardStep === 2 ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setWizardStep(0)}
                  className="font-semibold text-zinc-200 underline-offset-4 hover:text-white hover:underline disabled:opacity-50"
                >
                  Edit details
                </button>
              ) : (
                !step1Error &&
                !step2Error && (
                  <button
                    type="button"
                    onClick={() => {
                      trackFunnel("step3_reached");
                      setWizardStep(2);
                    }}
                    className="font-semibold text-accent underline-offset-4 hover:underline"
                  >
                    Jump to Launch →
                  </button>
                )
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
          <p className="mx-5 mt-5 flex items-center justify-between gap-3 rounded-lg border border-accent/25 bg-accent/[0.06] px-4 py-2.5 text-xs text-zinc-300 sm:mx-6">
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

        {/* Compact token preview bar on Steps 2 & 3 */}
        {hasIdentity && wizardStep > 0 && (
          <div className="mx-5 mt-5 flex items-center gap-3 rounded-lg border border-white/[0.07] bg-[#0e1116] px-3.5 py-2.5 sm:mx-6">
            {logoPreview ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={logoPreview}
                alt=""
                className="size-10 rounded-lg border border-white/10 object-cover"
              />
            ) : (
              <div className="grid size-10 place-items-center rounded-lg border border-white/10 bg-[#1a1e26] text-xs font-bold text-zinc-500">
                {(form.symbol || "?").slice(0, 1)}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-zinc-100">
                {form.name || (
                  <span className="text-zinc-500">Unnamed coin</span>
                )}{" "}
                <span className="font-mono text-accent">
                  {form.symbol ? `$${form.symbol.toUpperCase()}` : ""}
                </span>
              </p>
              <p className="font-mono text-xs text-zinc-500">
                {supplyBig > 0n
                  ? `${supplyBig.toLocaleString("en-US")} supply · ${form.decimals} decimals`
                  : ""}
              </p>
            </div>
          </div>
        )}

        <div className="p-5 sm:p-6">
          {/* ——— Step 1: Identity ——— */}
          {wizardStep === 0 && (
            <div className="grid gap-4 sm:gap-5">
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
                    placeholder="Meme Coin"
                    maxLength={32}
                    value={form.name}
                    onChange={(e) => set("name", e.target.value)}
                  />
                </Field>
                <Field label="Token Symbol" hint={`${form.symbol.length}/10`}>
                  <input
                    ref={symbolInputRef}
                    className={`${inputCls} uppercase`}
                    placeholder="MEME"
                    maxLength={10}
                    value={form.symbol}
                    onChange={(e) =>
                      set("symbol", e.target.value.replace(/[^a-zA-Z0-9]/g, ""))
                    }
                  />
                </Field>
              </div>

              <div className="grid gap-1.5">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-medium text-zinc-300">
                    Token Image
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowQuickIcon((v) => !v)}
                    className="text-xs font-medium text-accent transition-colors hover:text-[#14eb83]"
                  >
                    {showQuickIcon
                      ? "← Upload image"
                      : "No image? Create quick icon →"}
                  </button>
                </div>

                {showQuickIcon ? (
                  <QuickIconPicker
                    symbol={form.symbol}
                    name={form.name}
                    onGenerated={(file) => {
                      trackFunnel("quick_icon_used");
                      onPickLogo(file);
                    }}
                    onClose={() => setShowQuickIcon(false)}
                  />
                ) : (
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
                      className={`flex min-h-[144px] w-full flex-col items-center justify-center gap-2.5 rounded-xl border border-dashed px-4 py-5 text-center transition-colors sm:min-h-[164px] ${
                        dragging
                          ? "border-accent bg-accent/[0.07] text-zinc-100"
                          : "border-white/[0.14] bg-[#161a22] text-zinc-400 hover:border-white/[0.28] hover:bg-[#1a1f29] hover:text-zinc-200"
                      }`}
                    >
                      {logoPreview ? (
                        <div className="flex flex-col items-center gap-2.5 sm:flex-row sm:gap-4">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={logoPreview}
                            alt="Logo preview"
                            className="size-20 rounded-xl border border-white/15 object-cover"
                          />
                          <div className="text-center sm:text-left">
                            <p className="text-sm font-semibold text-zinc-100">
                              Image uploaded
                            </p>
                            <p className="mt-0.5 text-xs text-zinc-500">
                              Click or drop a new file to replace
                            </p>
                          </div>
                        </div>
                      ) : (
                        <>
                          <span className="grid size-10 place-items-center rounded-lg border border-white/[0.08] bg-[#1f242f] text-zinc-300">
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
                              PNG, JPG, WebP or GIF · paste with Ctrl/⌘+V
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
                        className="absolute right-2.5 top-2.5 grid size-7 place-items-center rounded-lg border border-white/10 bg-[#0b0d11]/90 text-xs text-zinc-300 transition-colors hover:border-red-400/50 hover:text-red-300"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                )}
                {logoError && (
                  <p className="text-xs text-red-400">{logoError}</p>
                )}
              </div>

              {step1Attempted && step1Error && (
                <p className="rounded-lg border border-amber-500/25 bg-amber-500/[0.08] px-3.5 py-2.5 text-xs text-amber-200">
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
                  <Link
                    href="/copy"
                    className="text-xs text-zinc-400 transition-colors hover:text-accent"
                  >
                    No idea yet? Copy a trending coin →
                  </Link>
                )}
                <button
                  type="button"
                  onClick={advanceStep1}
                  className="btn-primary h-11 w-full px-6 text-sm sm:w-auto"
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
                              : "border-white/[0.08] bg-[#1a1e26] text-zinc-400 hover:border-white/20 hover:text-zinc-200"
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
                  className={`${inputCls} font-mono`}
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
                  placeholder="Short description of your token…"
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
                <div className="grid gap-4 rounded-xl border border-white/[0.07] bg-[#0e1116] p-4 sm:grid-cols-2">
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
                      className={`${inputCls} font-mono`}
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
                <p className="rounded-lg border border-amber-500/25 bg-amber-500/[0.08] px-3.5 py-2.5 text-xs text-amber-200">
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
                <p className="text-sm font-semibold text-zinc-100">
                  Revoke authorities
                </p>
                <p className="mt-1 text-xs leading-relaxed text-zinc-500">
                  DexScreener and RugCheck flag active authorities. All three
                  are enabled by default — switch any off if you want to keep
                  control.
                </p>
              </div>

              {/* Clean toggle rows — effortless to scan & tap on mobile and desktop */}
              <div className="grid gap-2">
                <RevokeToggleRow
                  title="Revoke Freeze Authority"
                  tag="RugCheck ✓"
                  desc="Prevents freezing holder wallets so buyers can always trade."
                  checked={form.revokeFreeze}
                  onChange={(v) => set("revokeFreeze", v)}
                />
                <RevokeToggleRow
                  title="Revoke Mint Authority"
                  tag="RugCheck ✓"
                  desc="Permanently locks supply so nobody can mint extra tokens."
                  checked={form.revokeMint}
                  onChange={(v) => set("revokeMint", v)}
                />
                <RevokeToggleRow
                  title="Revoke Update Authority"
                  tag="Immutable"
                  desc="Locks name, ticker and logo metadata permanently on-chain."
                  checked={form.revokeUpdate}
                  onChange={(v) => set("revokeUpdate", v)}
                />
              </div>

              {/* Transparent cost breakdown */}
              <dl className="grid gap-1.5 rounded-xl border border-white/[0.07] bg-[#0e1116] p-4 text-sm">
                <div className="flex justify-between">
                  <dt className="text-zinc-500">Solana network rent &amp; fees</dt>
                  <dd className="font-mono font-medium tabular-nums text-zinc-200">
                    ~0.02 SOL
                  </dd>
                </div>
                {FEE_SOL > 0 && (
                  <div className="flex justify-between">
                    <dt className="text-zinc-500">Base service fee</dt>
                    <dd className="font-mono font-medium tabular-nums text-zinc-200">
                      {formatSol(FEE_SOL)} SOL
                    </dd>
                  </div>
                )}
                <div className="flex justify-between">
                  <dt className="text-zinc-500">
                    Authority revokes ({revokeCount} ×{" "}
                    {formatSol(REVOKE_FEE_SOL)} SOL)
                  </dt>
                  <dd className="font-mono font-medium tabular-nums text-zinc-200">
                    {revokeCount > 0 ? `${formatSol(revokeFeeSol)} SOL` : "—"}
                  </dd>
                </div>
                <div className="mt-1 flex justify-between border-t border-white/[0.08] pt-2">
                  <dt className="font-medium text-zinc-200">Total</dt>
                  <dd className="font-mono font-bold tabular-nums text-zinc-100">
                    ~{estimatedTotalSol.toFixed(2)} SOL
                  </dd>
                </div>
                {connected && solBalance !== null && (
                  <div className="flex justify-between text-xs">
                    <dt className="text-zinc-500">Your wallet balance</dt>
                    <dd
                      className={`font-mono font-medium tabular-nums ${
                        shortOnSol ? "text-amber-300" : "text-zinc-400"
                      }`}
                    >
                      {solBalance.toFixed(3)} SOL
                    </dd>
                  </div>
                )}
              </dl>

              {shortOnSol && !busy && (
                <div className="rounded-xl border border-amber-500/25 bg-amber-500/[0.08] p-3.5 text-xs leading-relaxed text-amber-200">
                  <p>
                    You need ~{(requiredSol - (solBalance ?? 0)).toFixed(3)}{" "}
                    more SOL to launch with these revokes selected.
                  </p>
                  {canAffordBase && (
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      {affordableRevokes > 0 && (
                        <button
                          type="button"
                          onClick={() => applyAffordableRevokes(affordableRevokes)}
                          className="rounded-lg border border-amber-400/40 bg-amber-400/15 px-3 py-1.5 font-semibold text-amber-100 transition-colors hover:bg-amber-400/25"
                        >
                          Use {affordableRevokes}{" "}
                          {affordableRevokes === 1 ? "revoke" : "revokes"} (~
                          {(
                            minBaseSol +
                            affordableRevokes * REVOKE_FEE_SOL
                          ).toFixed(2)}{" "}
                          SOL)
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => applyAffordableRevokes(0)}
                        className="rounded-lg border border-white/15 bg-[#12151b] px-3 py-1.5 font-semibold text-zinc-100 transition-colors hover:border-white/30"
                      >
                        Turn off revokes (~{minBaseSol.toFixed(2)} SOL)
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Designed waiting state during on-chain launch */}
              {busy && (
                <LaunchProgress step={phase.step} />
              )}

              {phase.step === "error" && (
                <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
                  {phase.message}
                </p>
              )}

              <div className="flex gap-3">
                <button
                  type="button"
                  disabled={busy}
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

              <p className="text-center text-xs text-zinc-500">
                Signed in your wallet · Token-2022 standard · keys never leave
                your device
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
const backCls = "btn-secondary h-11 px-4 text-sm sm:px-5";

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
          <span className="text-right text-xs text-zinc-500">{hint}</span>
        )}
      </span>
      {children}
    </label>
  );
}

function LaunchProgress({
  step,
}: {
  step: "uploading" | "signing" | "confirming";
}) {
  const steps: { id: "uploading" | "signing" | "confirming"; label: string }[] =
    [
      { id: "uploading", label: "Uploading logo & metadata" },
      { id: "signing", label: "Approve transaction in your wallet" },
      { id: "confirming", label: "Confirming on Solana" },
    ];
  const activeIdx = steps.findIndex((s) => s.id === step);

  return (
    <ol className="grid gap-2 rounded-xl border border-white/[0.08] bg-[#0e1116] p-4 text-xs">
      {steps.map((s, idx) => {
        const done = idx < activeIdx;
        const active = idx === activeIdx;
        return (
          <li key={s.id} className="flex items-center gap-2.5">
            <span
              className={`grid size-5 shrink-0 place-items-center rounded-md font-mono text-[10px] font-bold ${
                done
                  ? "bg-accent/20 text-accent"
                  : active
                    ? "bg-accent text-[#05130b]"
                    : "bg-[#1a1e26] text-zinc-600"
              }`}
            >
              {done ? "✓" : idx + 1}
            </span>
            <span
              className={
                done
                  ? "text-zinc-400"
                  : active
                    ? "font-medium text-zinc-100"
                    : "text-zinc-600"
              }
            >
              {s.label}
              {active ? "…" : ""}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function RevokeToggleRow({
  title,
  tag,
  desc,
  checked,
  onChange,
}: {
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
      className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-3 text-left transition-colors ${
        checked
          ? "border-accent/35 bg-[#141c19]"
          : "border-white/[0.07] bg-[#161a22] hover:border-white/[0.15]"
      }`}
    >
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-zinc-100">{title}</span>
          <span
            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
              checked
                ? "bg-accent/15 text-accent"
                : "bg-[#1f242f] text-zinc-500"
            }`}
          >
            {tag}
          </span>
        </div>
        <p className="mt-0.5 text-xs leading-relaxed text-zinc-400">{desc}</p>
      </div>

      <div className="flex shrink-0 items-center gap-3">
        <span
          className={`font-mono text-xs font-semibold tabular-nums ${
            checked ? "text-accent" : "text-zinc-500"
          }`}
        >
          +{formatSol(REVOKE_FEE_SOL)} SOL
        </span>
        {/* Crisp matte switch */}
        <span
          aria-hidden
          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
            checked ? "bg-accent" : "bg-[#262b36]"
          }`}
        >
          <span
            className={`inline-block size-4 rounded-full bg-[#0b0d11] transition-transform ${
              checked ? "translate-x-6" : "translate-x-1"
            }`}
          />
        </span>
      </div>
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
    <div className="surface-card p-6 text-center sm:p-8">
      {logoPreview ? (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img
          src={logoPreview}
          alt=""
          className="mx-auto size-20 rounded-2xl border border-white/15 object-cover"
        />
      ) : (
        <div className="mx-auto grid size-20 place-items-center rounded-2xl border border-white/10 bg-[#1a1e26] text-2xl font-bold text-accent">
          ✓
        </div>
      )}
      <h2 className="mt-4 text-2xl font-bold text-zinc-100">
        {name}{" "}
        <span className="font-mono text-accent">${symbol.toUpperCase()}</span>{" "}
        is live
      </h2>
      <p className="mt-1 text-sm text-zinc-400">
        Token created on{" "}
        {network === "mainnet-beta" ? "Solana mainnet" : "Solana devnet"}.
      </p>

      <button
        type="button"
        onClick={() => {
          navigator.clipboard.writeText(mint);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        }}
        className="mt-5 w-full truncate rounded-lg border border-white/[0.08] bg-[#0e1116] px-4 py-3 font-mono text-xs text-zinc-300 transition-colors hover:border-white/20"
        title="Copy mint address"
      >
        {copied ? "Copied ✓" : mint}
      </button>

      {/* Primary upsell first so creators make their coin tradable right away */}
      <div className="mt-5 rounded-xl border border-accent/25 bg-[#141c19] p-4">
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

      <div className="mt-5 flex flex-wrap justify-center gap-2 text-sm">
        <Link
          className="btn-secondary px-3.5 py-2 text-xs sm:text-sm"
          href={`/coin/${mint}`}
        >
          View coin page →
        </Link>
        <a
          className="btn-secondary px-3.5 py-2 text-xs sm:text-sm"
          href={xIntentUrl(symbol, mint)}
          target="_blank"
          rel="noopener noreferrer"
        >
          Share on X ↗
        </a>
        <a
          className="btn-secondary px-3.5 py-2 text-xs sm:text-sm"
          href={explorerUrl(`token/${mint}`, network)}
          target="_blank"
          rel="noopener noreferrer"
        >
          Solscan ↗
        </a>
        <a
          className="btn-secondary px-3.5 py-2 text-xs sm:text-sm"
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
