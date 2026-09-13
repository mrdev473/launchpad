"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { resizeLogo } from "@/lib/upload";
import {
  blobToDataUrl,
  clearDraft,
  dataUrlToFile,
  loadDraft,
  saveDraft,
} from "@/lib/draft";
import { consumeMetaPrefill } from "@/lib/meta-prefill";
import {
  CREATE_DRAFT_KEY,
  INITIAL_FORM,
  type CreateDraft,
  type FormState,
} from "@/lib/create-draft";
import { explorerUrl } from "@/lib/network";
import { xIntentUrl } from "@/lib/share";
import { useNetwork } from "./solana-providers";
import { CurveLaunchStep } from "./create/curve-launch-step";

type Phase = { step: "idle" } | { step: "done"; mint: string; signature: string };

const STEP_LABELS = ["Identity", "Story", "Launch"];

/** Three-step launch wizard: identity → story → launch on the bonding curve. */
export function TokenCreator() {
  const { network } = useNetwork();

  const [wizardStep, setWizardStep] = useState(0);
  const [form, setForm] = useState<FormState>(INITIAL_FORM);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [showSocials, setShowSocials] = useState(false);
  const [phase, setPhase] = useState<Phase>({ step: "idle" });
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

  const step1Error = useMemo(() => {
    if (!form.name.trim()) return "Name your coin to continue";
    if (form.name.length > 32) return "Name must be 32 characters or fewer";
    if (!form.symbol.trim()) return "Add a ticker to continue";
    if (!logoFile) return "Upload a logo to continue";
    return null;
  }, [form.name, form.symbol, logoFile]);

  const busy = false;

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
              1,000,000,000 supply · bonding curve
            </p>
          </div>
        </div>
      )}

      <div className="p-5 sm:p-6">
        {/* ——— Step 1: Identity ——— */}
        {wizardStep === 0 && (
          <div className="grid gap-4">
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
                onClick={() => setWizardStep(2)}
                className={ctaCls}
              >
                Almost there →
              </button>
            </div>
          </div>
        )}

        {/* ——— Step 3: launch on the bonding curve ——— */}
        {wizardStep === 2 && (
          <CurveLaunchStep
            form={form}
            logoFile={logoFile}
            onBack={() => setWizardStep(1)}
            onDone={(r) => {
              clearDraft(CREATE_DRAFT_KEY);
              setPhase({ step: "done", mint: r.mint, signature: r.signature });
              import("canvas-confetti").then(({ default: confetti }) =>
                confetti({ particleCount: 160, spread: 75, origin: { y: 0.6 } })
              );
            }}
          />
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
        Your coin is trading on the bonding curve — share it and let the buys roll in.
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

      <a className="btn-primary mt-4 h-11 w-full text-sm" href={`/coin/${mint}`}>
        Open your coin page →
      </a>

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
