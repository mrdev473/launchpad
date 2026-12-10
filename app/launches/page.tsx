import type { Metadata } from "next";
import { LaunchDirectory } from "@/components/launch-directory";

export const metadata: Metadata = {
  title: "All coins launched on CoinBlast",
  description:
    "Every coin ever blasted off from CoinBlast, by everyone, newest first. Click any coin for its share page.",
};

export default function LaunchesPage() {
  return (
    <main className="relative flex-1">
      <div className="mx-auto w-full max-w-6xl px-4 pb-20 sm:px-6">
        <section className="pt-8 text-center sm:pt-12">
          <h1 className="text-3xl font-bold leading-tight tracking-tight sm:text-4xl">
            Every coin. <span className="text-accent">Every launch.</span>
          </h1>
          <p className="mx-auto mt-2.5 max-w-lg text-sm leading-relaxed text-zinc-400 sm:text-[15px]">
            The full launch history of CoinBlast, newest first. Click any coin
            for its share page.
          </p>
        </section>

        <LaunchDirectory />
      </div>
    </main>
  );
}
