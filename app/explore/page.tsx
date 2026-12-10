import type { Metadata } from "next";
import { CurrentMeta } from "@/components/current-meta";
import { LaunchFeed } from "@/components/launch-feed";

export const metadata: Metadata = {
  title: "Explore coins & the current meta — CoinBlast",
  description:
    "The current pump.fun meta — AI-clustered trending themes — plus every coin launched on CoinBlast, live.",
};

export default function ExplorePage() {
  return (
    <main className="relative flex-1">
      <div className="mx-auto w-full max-w-6xl px-4 pb-20 sm:px-6">
        <section className="pt-8 text-center sm:pt-12">
          <p className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.16em] text-zinc-500">
            <span className="relative flex size-2">
              <span className="absolute inline-flex size-2 animate-ping rounded-full bg-accent opacity-75" />
              <span className="relative inline-flex size-2 rounded-full bg-accent" />
            </span>
            Live from pump.fun &amp; bonk.fun
          </p>
          <h1 className="mt-2.5 text-3xl font-bold leading-tight tracking-tight sm:text-4xl">
            See what&rsquo;s <span className="text-accent">cooking.</span>
          </h1>
          <p className="mx-auto mt-2.5 max-w-lg text-sm leading-relaxed text-zinc-400 sm:text-[15px]">
            The themes pumping right now, plus every coin launched on CoinBlast.
          </p>
        </section>

        <CurrentMeta />

        <LaunchFeed limit={12} viewAllHref="/launches" />
      </div>
    </main>
  );
}
