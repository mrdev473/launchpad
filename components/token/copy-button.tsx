"use client";

import { useState } from "react";

export function CopyButton({ text, label, className = "" }: { text: string; label: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
      className={`font-mono text-xs text-zinc-400 transition-colors hover:text-accent ${className}`}
      title={`Copy ${label}`}
    >
      {copied ? "Copied ✓" : label}
    </button>
  );
}
