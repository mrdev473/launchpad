"use client";

import dynamic from "next/dynamic";

// The wallet button renders differently depending on localStorage state, so it
// must be client-only to avoid hydration mismatches.
const WalletMultiButton = dynamic(
  () =>
    import("@solana/wallet-adapter-react-ui").then(
      (m) => m.WalletMultiButton
    ),
  { ssr: false }
);

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.07] bg-[#070908]/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <a href="/" className="flex items-center gap-2.5">
          <span className="grid size-8 place-items-center rounded-[9px] border border-[#00a95c] bg-gradient-to-b from-[#45ffab] via-[#00e57a] to-[#00c065] shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_2px_8px_-2px_rgba(0,229,122,0.5)]">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="#04170c"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="size-[18px]"
              aria-hidden
            >
              <path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z" />
              <path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z" />
              <path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0" />
              <path d="M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5" />
            </svg>
          </span>
          <span className="text-lg font-bold tracking-tight">
            Launch<span className="text-accent">pad</span>
          </span>
        </a>

        <nav className="hidden items-center gap-7 text-sm text-zinc-400 sm:flex">
          <a
            href="/#create"
            className="relative font-semibold text-zinc-100 transition-colors hover:text-accent"
          >
            Create
            <span className="absolute -right-4 -top-3 rounded bg-gradient-to-b from-[#ff7a6e] to-[#e5484d] px-1 py-px text-[9px] font-bold uppercase text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_1px_3px_rgba(0,0,0,0.5)]">
              hot
            </span>
          </a>
          <a href="/liquidity" className="transition-colors hover:text-zinc-100">
            Liquidity
          </a>
          <a href="/#how" className="transition-colors hover:text-zinc-100">
            How it works
          </a>
          <a href="/#pricing" className="transition-colors hover:text-zinc-100">
            Pricing
          </a>
          <a href="/#faq" className="transition-colors hover:text-zinc-100">
            FAQ
          </a>
        </nav>

        <WalletMultiButton />
      </div>
    </header>
  );
}
