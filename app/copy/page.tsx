import type { Metadata } from "next";
import { SiteHeader } from "@/components/site-header";
import { CopyCoins } from "@/components/copy-coins";

export const metadata: Metadata = {
  title: "Copy trending coins — CoinBlast",
  description:
    "Live trending memecoins from pump.fun and bonk.fun. Copy any token — same name, ticker and image — and launch your own version in one signature.",
};

export default function CopyPage() {
  return (
    <>
      <SiteHeader />
      <main className="relative flex-1">
        <div
          aria-hidden
          className="hero-glow pointer-events-none absolute inset-x-0 top-0 h-[520px]"
        />
        <div className="relative mx-auto w-full max-w-6xl px-4 pb-24 sm:px-6">
          <section className="pt-14 text-center sm:pt-20">
            <p className="flex items-center justify-center gap-2.5 font-mono text-xs uppercase tracking-[0.2em] text-zinc-500">
              <span className="relative flex size-2">
                <span className="absolute inline-flex size-2 animate-ping rounded-full bg-accent opacity-75" />
                <span className="relative inline-flex size-2 rounded-full bg-accent" />
              </span>
              Live from pump.fun &amp; bonk.fun
            </p>
            <h1 className="mt-4 text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl">
              Copy a <span className="text-accent">winning coin.</span>
            </h1>
            <p className="mx-auto mt-4 max-w-lg text-base leading-relaxed text-zinc-400">
              These coins are trading right now. One click copies the name,
              ticker and image into the creator — launch your own version
              before the community does.
            </p>
          </section>

          <CopyCoins />
        </div>
      </main>

      <footer className="border-t border-white/[0.07] py-8 text-center text-xs leading-relaxed text-zinc-600">
        <p className="mx-auto max-w-2xl px-4">
          CoinBlast is a token-creation tool, not financial advice. Copied
          coins are new, independent tokens — not the originals.
        </p>
      </footer>
    </>
  );
}
