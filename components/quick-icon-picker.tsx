"use client";

import { useState } from "react";

interface Palette {
  id: string;
  label: string;
  bg1: string;
  bg2: string;
  fg: string;
}

const PALETTES: Palette[] = [
  { id: "emerald", label: "Emerald", bg1: "#143d2b", bg2: "#07140e", fg: "#00dc72" },
  { id: "violet", label: "Violet", bg1: "#2e1b5b", bg2: "#100921", fg: "#c4b5fd" },
  { id: "amber", label: "Amber", bg1: "#452907", bg2: "#160d03", fg: "#fbbf24" },
  { id: "cyan", label: "Cyan", bg1: "#0c3547", bg2: "#051219", fg: "#38bdf8" },
  { id: "rose", label: "Rose", bg1: "#4a1226", bg2: "#17050c", fg: "#fb7185" },
  { id: "mono", label: "Mono", bg1: "#272c36", bg2: "#0e1116", fg: "#f4f4f5" },
];

const EMOJIS = [
  "🚀",
  "🐸",
  "🐶",
  "🐱",
  "🔥",
  "⚡",
  "💎",
  "👑",
  "👽",
  "🦍",
  "🌙",
  "💀",
];

function renderQuickIconPng(opts: {
  palette: Palette;
  glyph: string;
  isText: boolean;
}): Promise<File> {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;

  // Smooth radial gradient background for clean depth at all sizes.
  const grad = ctx.createRadialGradient(
    size * 0.35,
    size * 0.25,
    size * 0.08,
    size * 0.5,
    size * 0.5,
    size * 0.72
  );
  grad.addColorStop(0, opts.palette.bg1);
  grad.addColorStop(1, opts.palette.bg2);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Subtle geometric inner ring so the coin looks crisp in circular wallet masks.
  ctx.strokeStyle = "rgba(255,255,255,0.12)";
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size * 0.41, 0, Math.PI * 2);
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  if (opts.isText) {
    const text = opts.glyph.slice(0, 4).toUpperCase() || "COIN";
    const fontSize =
      text.length <= 2 ? 210 : text.length === 3 ? 164 : 132;
    ctx.fillStyle = opts.palette.fg;
    ctx.font = `800 ${fontSize}px system-ui, -apple-system, BlinkMacSystemFont, sans-serif`;
    ctx.fillText(text, size / 2, size / 2 + 6);
  } else {
    ctx.font =
      '224px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
    ctx.fillText(opts.glyph, size / 2, size / 2 + 12);
  }

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) return reject(new Error("Could not generate icon"));
      resolve(new File([blob], "quick-icon.png", { type: "image/png" }));
    }, "image/png");
  });
}

/**
 * Zero-cost client-side 512×512 PNG generator so visitors without an image on
 * their phone can create a clean token logo in 2 taps and never bounce on Step 1.
 */
export function QuickIconPicker({
  symbol,
  name,
  onGenerated,
  onClose,
}: {
  symbol: string;
  name: string;
  onGenerated: (file: File) => void;
  onClose: () => void;
}) {
  const [paletteId, setPaletteId] = useState(PALETTES[0].id);
  const [mode, setMode] = useState<"emoji" | "ticker">("emoji");
  const [emoji, setEmoji] = useState(EMOJIS[0]);

  const palette = PALETTES.find((p) => p.id === paletteId) ?? PALETTES[0];
  const tickerText = (
    symbol.replace(/[^a-zA-Z0-9]/g, "") ||
    name.replace(/[^a-zA-Z0-9]/g, "") ||
    "CB"
  )
    .slice(0, 4)
    .toUpperCase();

  const apply = async () => {
    const file = await renderQuickIconPng({
      palette,
      glyph: mode === "ticker" ? tickerText : emoji,
      isText: mode === "ticker",
    });
    onGenerated(file);
  };

  return (
    <div className="rounded-xl border border-white/[0.09] bg-[#161a22] p-4">
      <div className="flex items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border border-white/[0.07] bg-[#0e1116] p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setMode("emoji")}
            className={`rounded-md px-2.5 py-1 font-semibold transition-colors ${
              mode === "emoji"
                ? "bg-[#222732] text-zinc-100"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            Emoji
          </button>
          <button
            type="button"
            onClick={() => setMode("ticker")}
            className={`rounded-md px-2.5 py-1 font-semibold transition-colors ${
              mode === "ticker"
                ? "bg-[#222732] text-zinc-100"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            Ticker ({tickerText})
          </button>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="text-xs text-zinc-500 hover:text-zinc-300"
        >
          Back to upload
        </button>
      </div>

      <div className="mt-4 flex flex-col items-center gap-4 sm:flex-row sm:items-start">
        {/* Live preview */}
        <div
          className="grid size-24 shrink-0 place-items-center rounded-2xl border border-white/15 select-none"
          style={{
            background: `radial-gradient(circle at 35% 25%, ${palette.bg1}, ${palette.bg2})`,
          }}
        >
          {mode === "ticker" ? (
            <span
              className="font-extrabold tracking-tight"
              style={{
                color: palette.fg,
                fontSize: tickerText.length <= 2 ? 36 : tickerText.length === 3 ? 28 : 22,
              }}
            >
              {tickerText}
            </span>
          ) : (
            <span className="text-5xl leading-none">{emoji}</span>
          )}
        </div>

        <div className="w-full min-w-0 flex-1 space-y-3">
          {/* Color swatches */}
          <div className="flex flex-wrap items-center gap-2">
            {PALETTES.map((p) => (
              <button
                key={p.id}
                type="button"
                aria-label={p.label}
                onClick={() => setPaletteId(p.id)}
                className={`size-7 rounded-lg border transition-transform ${
                  paletteId === p.id
                    ? "scale-105 border-white ring-2 ring-accent/50"
                    : "border-white/15 hover:scale-105"
                }`}
                style={{
                  background: `linear-gradient(135deg, ${p.bg1}, ${p.fg})`,
                }}
              />
            ))}
          </div>

          {mode === "emoji" && (
            <div className="grid grid-cols-6 gap-1.5">
              {EMOJIS.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => setEmoji(em)}
                  className={`grid h-9 place-items-center rounded-lg border text-lg transition-colors ${
                    emoji === em
                      ? "border-accent/50 bg-accent/15"
                      : "border-white/[0.07] bg-[#0e1116] hover:border-white/20"
                  }`}
                >
                  {em}
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() => void apply()}
            className="btn-subtle h-9 w-full text-xs"
          >
            Use this icon ✓
          </button>
        </div>
      </div>
    </div>
  );
}
