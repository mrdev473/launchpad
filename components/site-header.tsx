"use client";

import dynamic from "next/dynamic";
import Link from "next/link";

// The wallet button renders differently depending on localStorage state, so it
// must be client-only to avoid hydration mismatches. The loading placeholder
// reserves the button's footprint so the header doesn't shift when it mounts.
const WalletMultiButton = dynamic(
  () =>
    import("@solana/wallet-adapter-react-ui").then(
      (m) => m.WalletMultiButton
    ),
  {
    ssr: false,
    loading: () => (
      <div className="h-12 w-[173px] rounded-md bg-white/[0.04]" aria-hidden />
    ),
  }
);

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.07] bg-[#070908]/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5">
          <span className="grid size-8 place-items-center rounded-[9px] border border-[#00a95c] bg-gradient-to-b from-[#45ffab] via-[#00e57a] to-[#00c065] shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_2px_8px_-2px_rgba(0,229,122,0.5)]">
            {/* Blast mark: coin mid-explosion */}
            <svg viewBox="0 0 24 24" className="size-[19px]" aria-hidden>
              <path
                fill="#04170c"
                d="M12 1L13.99 7.2L19.78 4.22L16.8 10.01L23 12L16.8 13.99L19.78 19.78L13.99 16.8L12 23L10.01 16.8L4.22 19.78L7.2 13.99L1 12L7.2 10.01L4.22 4.22L10.01 7.2Z"
              />
              <circle cx="12" cy="12" r="4.25" fill="#45ffab" stroke="#04170c" strokeWidth="1.4" />
            </svg>
          </span>
          <span className="text-lg font-bold tracking-tight">
            Coin<span className="text-accent">Blast</span>
            <span className="font-semibold text-zinc-500">.fun</span>
          </span>
        </Link>

        <nav className="hidden items-center gap-7 text-sm text-zinc-400 sm:flex">
          <Link
            href="/#create"
            className="relative font-semibold text-zinc-100 transition-colors hover:text-accent"
          >
            Create
            <span className="absolute -right-4 -top-3 rounded bg-gradient-to-b from-[#ff7a6e] to-[#e5484d] px-1 py-px text-[9px] font-bold uppercase text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_1px_3px_rgba(0,0,0,0.5)]">
              hot
            </span>
          </Link>
          <Link href="/explore" className="transition-colors hover:text-zinc-100">
            Explore
          </Link>
          <Link href="/launches" className="transition-colors hover:text-zinc-100">
            Launches
          </Link>
          <Link href="/copy" className="transition-colors hover:text-zinc-100">
            Copy Coins
          </Link>
          <Link href="/liquidity" className="transition-colors hover:text-zinc-100">
            Liquidity
          </Link>
          <Link href="/#how" className="transition-colors hover:text-zinc-100">
            How it works
          </Link>
          <Link href="/#pricing" className="transition-colors hover:text-zinc-100">
            Pricing
          </Link>
          <Link href="/#faq" className="transition-colors hover:text-zinc-100">
            FAQ
          </Link>
        </nav>

        <WalletMultiButton />
      </div>
    </header>
  );
}
