"use client";

import { useState } from "react";

export interface GeneratedCoin {
  name: string;
  symbol: string;
  description: string;
  /** Logo as a data URL, or null when image generation failed. */
  image: string | null;
}

/** One-line idea in, full coin identity out. Parent decides how to apply it. */
export function CoinGenerator({
  onGenerated,
}: {
  onGenerated: (coin: GeneratedCoin) => void;
}) {
  const [idea, setIdea] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const generate = async () => {
    const prompt = idea.trim();
    if (prompt.length < 3 || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/generate-coin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error || "Generation failed — try again");
      }
      onGenerated(data as GeneratedCoin);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Generation failed — try again"
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-accent/20 bg-accent/[0.05] p-4">
      <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-accent">
        ✦ AI coin generator
      </p>
      <div className="mt-2.5 flex gap-2">
        <input
          className="field-input flex-1 text-sm"
          placeholder="a corgi that trades futures…"
          maxLength={200}
          value={idea}
          disabled={busy}
          onChange={(e) => setIdea(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              generate();
            }
          }}
        />
        <button
          type="button"
          onClick={generate}
          disabled={busy || idea.trim().length < 3}
          className="btn-primary shrink-0 px-4 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy ? "Cooking…" : "Generate"}
        </button>
      </div>
      {busy && (
        <p className="mt-2 text-xs text-zinc-500">
          Naming your coin and drawing the logo — takes a few seconds…
        </p>
      )}
      {error && <p className="mt-2 text-xs text-danger">{error}</p>}
      {!busy && !error && (
        <p className="mt-2 text-xs text-zinc-600">
          Type an idea and get a name, ticker, lore and logo — everything stays
          editable.
        </p>
      )}
    </div>
  );
}
