import Link from "next/link";
import { FeedbackWidget } from "@/components/feedback-widget";

export function SiteFooter() {
  return (
    <footer className="border-t border-white/[0.07] py-8 text-center text-xs leading-relaxed text-zinc-500">
      <div className="mx-auto flex max-w-4xl flex-col items-center gap-4 px-4">
        <nav
          aria-label="Footer"
          className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-zinc-400"
        >
          <Link href="/#how" className="transition-colors hover:text-zinc-100">
            How it works
          </Link>
          <Link
            href="/#pricing"
            className="transition-colors hover:text-zinc-100"
          >
            Pricing
          </Link>
          <Link href="/#faq" className="transition-colors hover:text-zinc-100">
            FAQ
          </Link>
          <Link
            href="/launches"
            className="transition-colors hover:text-zinc-100"
          >
            All launches
          </Link>
          <a
            href="https://github.com/mrdev473/launchpad"
            target="_blank"
            rel="noopener noreferrer"
            className="transition-colors hover:text-zinc-100"
          >
            Open Source (GitHub) ↗
          </a>
          <FeedbackWidget inline />
        </nav>
        <p className="max-w-2xl text-zinc-600">
          CoinBlast is a non-custodial token-creation tool, not financial
          advice. Creating a token does not give it value or a market. Trading
          crypto is risky — do your own research.
        </p>
      </div>
    </footer>
  );
}
