import type { Metadata } from "next";
import { SiteFooter } from "@/components/site-footer";
import Link from "next/link";
import { LaunchInfo, LaunchStats } from "@/components/create/launch-info";

export const metadata: Metadata = {
  title: "How CoinBlast works",
  description: "Bonding-curve launches, fees, graduation to Raydium, and answers to common questions.",
};

export default function AboutPage() {
  return (
    <>
    <main className="relative flex-1">
      <div aria-hidden className="hero-glow pointer-events-none absolute inset-x-0 top-0 h-[420px]" />
      <div className="relative mx-auto w-full max-w-6xl px-4 pb-24 sm:px-6">
        <section className="mx-auto max-w-2xl pt-12 text-center sm:pt-16">
          <h1 className="text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">
            How <span className="text-accent">CoinBlast</span> works
          </h1>
          <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-zinc-400 sm:text-base">
            One payment, one coin, trading from the first second. Here is exactly what happens and what it costs.
          </p>
          <LaunchStats />
          <div className="mt-8">
            <Link href="/create" className="btn-primary h-11 px-7 text-sm">Launch a coin →</Link>
          </div>
        </section>
        <LaunchInfo />
      </div>
    </main>
    <SiteFooter />
    </>
  );
}
