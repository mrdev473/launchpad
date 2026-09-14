import Link from "next/link";

export function SiteFooter({ note }: { note?: string }) {
  return (
    <footer className="border-t border-white/[0.07] pb-20 pt-8 text-center text-xs leading-relaxed text-zinc-600 sm:pb-8">
      <p className="mx-auto max-w-2xl px-4">
        {note ?? "CoinFast is software, not an investment service. Creating or trading meme coins is highly speculative; tokens can become worthless and blockchain transactions cannot be reversed. Nothing here is financial, legal or tax advice."}
      </p>
      <p className="mt-2">
        <Link href="/terms" className="underline-offset-4 hover:text-zinc-300 hover:underline">Terms &amp; risks</Link>
        <span className="mx-2">·</span>
        <Link href="/about" className="underline-offset-4 hover:text-zinc-300 hover:underline">How it works</Link>
      </p>
    </footer>
  );
}
