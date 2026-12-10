"use client";

import { useEffect, useRef, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";

type Category = "bug" | "question";
type Phase = "idle" | "sending" | "sent";

/**
 * Floating "report a bug / ask a question" button with a minimal hand-built
 * dialog (the site has no modal component or UI library). Submissions land in
 * the reports store and show up on /admin.
 */
export function FeedbackWidget({ inline = false }: { inline?: boolean }) {
  const { publicKey } = useWallet();
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<Category>("bug");
  const [message, setMessage] = useState("");
  const [email, setEmail] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const honeypotRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    textareaRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  async function submit() {
    const trimmed = message.trim();
    if (trimmed.length < 3) {
      setError("Tell us a bit more — at least a few words.");
      return;
    }
    setError(null);
    setPhase("sending");
    try {
      const res = await fetch("/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category,
          message: trimmed,
          email: email.trim() || undefined,
          wallet: publicKey?.toBase58(),
          website: honeypotRef.current?.value ?? "",
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error ?? "Something went wrong — try again.");
      }
      setPhase("sent");
      setTimeout(() => {
        setOpen(false);
        setPhase("idle");
        setMessage("");
        setEmail("");
      }, 1800);
    } catch (err) {
      setPhase("idle");
      setError(err instanceof Error ? err.message : "Something went wrong.");
    }
  }

  const toggleCls = (active: boolean) =>
    `h-9 flex-1 rounded-lg border text-sm transition-colors ${
      active
        ? "border-accent/50 bg-accent/10 text-accent"
        : "border-white/10 bg-white/[0.03] text-zinc-400 hover:text-zinc-200"
    }`;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={
          inline
            ? "cursor-pointer text-zinc-400 transition-colors hover:text-accent"
            : "btn-secondary fixed bottom-4 right-4 z-30 h-9 px-3 text-xs shadow-lg shadow-black/40 sm:bottom-5 sm:right-5 sm:h-10 sm:px-4 sm:text-sm"
        }
      >
        {inline ? "Bug / question" : "🐛 Bug / question"}
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={() => setOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Report a bug or ask a question"
            className="w-full max-w-md rounded-xl border border-white/10 bg-[#0c0f0d] p-6"
            onClick={(e) => e.stopPropagation()}
          >
            {phase === "sent" ? (
              <p className="py-8 text-center text-sm text-zinc-300">
                Thanks — your {category === "bug" ? "report" : "question"} is
                in. We read every one. 🚀
              </p>
            ) : (
              <div className="space-y-4">
                <div className="flex items-start justify-between">
                  <h2 className="text-base font-semibold">
                    Found a bug? Got a question?
                  </h2>
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    aria-label="Close"
                    className="-mr-1 -mt-1 rounded p-1 text-zinc-500 hover:text-zinc-200"
                  >
                    ✕
                  </button>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    className={toggleCls(category === "bug")}
                    onClick={() => setCategory("bug")}
                  >
                    🐛 Bug report
                  </button>
                  <button
                    type="button"
                    className={toggleCls(category === "question")}
                    onClick={() => setCategory("question")}
                  >
                    ❓ Question
                  </button>
                </div>

                <textarea
                  ref={textareaRef}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  maxLength={2000}
                  placeholder={
                    category === "bug"
                      ? "What went wrong? What did you expect to happen?"
                      : "What would you like to know?"
                  }
                  className="field-input min-h-28 w-full resize-y"
                />

                <div>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    maxLength={200}
                    placeholder="Email for a reply (optional)"
                    className="field-input w-full"
                  />
                  <p className="mt-1 text-xs text-zinc-600">
                    {publicKey
                      ? "Your connected wallet is included so we can look into your launches."
                      : "Optional — only if you want an answer back."}
                  </p>
                </div>

                {/* Honeypot — humans never see or fill this. */}
                <input
                  ref={honeypotRef}
                  type="text"
                  name="website"
                  tabIndex={-1}
                  autoComplete="off"
                  aria-hidden="true"
                  className="absolute -left-[9999px] h-0 w-0 opacity-0"
                />

                {error && (
                  <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
                    {error}
                  </p>
                )}

                <button
                  type="button"
                  onClick={submit}
                  disabled={phase === "sending"}
                  className="btn-primary h-11 w-full text-sm"
                >
                  {phase === "sending" ? "Sending…" : "Send"}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
