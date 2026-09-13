import Link from "next/link";

export function SiteFooter({ note }: { note?: string }) {
  return (
    <footer className="border-t border-white/[0.07] pb-20 pt-8 text-center text-xs leading-relaxed text-zinc-600 sm:pb-8">
      <p className="mx-auto max-w-2xl px-4">
        {note ?? "CoinBlast is a token-creation tool, not financial advice. A listing here is not an endorsement. Meme coins are extremely risky — most go to zero."}
      </p>
      <p className="mt-2">
        <Link href="/terms" className="underline-offset-4 hover:text-zinc-300 hover:underline">Terms &amp; risks</Link>
        <span className="mx-2">·</span>
        <Link href="/about" className="underline-offset-4 hover:text-zinc-300 hover:underline">How it works</Link>
      </p>
    </footer>
  );
}
