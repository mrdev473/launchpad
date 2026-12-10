import type { Metadata } from "next";
import { CopyCoins } from "@/components/copy-coins";

export const metadata: Metadata = {
  title: "Copy trending coins — CoinBlast",
  description:
    "Live trending memecoins from pump.fun and bonk.fun. Copy any token — name, ticker and image — into the creator in one click.",
};

export default function CopyPage() {
  return (
    <main className="relative flex-1">
      <div className="mx-auto w-full max-w-6xl px-4 pb-20 sm:px-6">
        <section className="pt-8 sm:pt-12">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.16em] text-zinc-500">
                <span className="relative flex size-2">
                  <span className="absolute inline-flex size-2 animate-ping rounded-full bg-accent opacity-75" />
                  <span className="relative inline-flex size-2 rounded-full bg-accent" />
                </span>
                Live feed · pump.fun &amp; bonk.fun
              </p>
              <h1 className="mt-2 text-2xl font-bold tracking-tight text-zinc-100 sm:text-4xl">
                Copy a winning coin
              </h1>
              <p className="mt-1.5 max-w-xl text-sm text-zinc-400">
                One click loads the name, ticker, and logo straight into the
                creator — edit anything and launch in seconds.
              </p>
            </div>
          </div>
        </section>

        <CopyCoins />
      </div>
    </main>
  );
}
