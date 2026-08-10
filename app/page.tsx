import { SiteHeader } from "@/components/site-header";
import { TokenCreator } from "@/components/token-creator";
import { RecentLaunches } from "@/components/recent-launches";

const STATS = [
  { value: "~0.02 SOL", caption: "base network cost, paid to Solana" },
  { value: "60 sec", caption: "from first field to live token" },
  { value: "100%", caption: "of the supply goes to your wallet" },
];

const STEPS = [
  {
    n: "01",
    title: "Name it",
    body: "Pick a name, ticker and logo. Your coin takes shape live as you type.",
  },
  {
    n: "02",
    title: "Sign once",
    body: "One transaction from your own wallet covers everything — mint, metadata, supply and revokes.",
  },
  {
    n: "03",
    title: "It's live",
    body: "Full supply lands in your wallet, authorities revoked, visible in every wallet and explorer.",
  },
];

const FAQS: [string, string][] = [
  [
    "How much does it cost?",
    "The base launch costs only Solana's network rent and fees — about 0.02 SOL. Each authority revoke you select adds 0.1 SOL; with all three selected the total is ~0.32 SOL. Other creators charge 0.5 SOL base plus the same per-revoke fees.",
  ],
  [
    "Do you ever touch my token or funds?",
    "Never. The transaction is built in your browser and signed inside your own wallet. Your keys never leave your device, and 100% of the supply mints straight to you.",
  ],
  [
    "What does “revoke mint authority” mean, and should I?",
    "Revoking mint authority permanently locks the supply — nobody (including you) can ever mint more. DEX screeners like DexScreener check for this before flagging a coin as safe, so for meme coins it's strongly recommended. Same idea for freeze (holder wallets can never be frozen) and update (metadata becomes immutable).",
  ],
  [
    "Will my logo and name show up in wallets and explorers?",
    "Yes. Your coin uses Token-2022 with on-chain metadata: name, ticker and logo live on the mint itself and are picked up by Phantom, Solscan, Jupiter and the rest.",
  ],
  [
    "Do I need to know how to code?",
    "No. If you can fill in three fields and approve a transaction in your wallet, you can launch a token.",
  ],
  [
    "How do people actually trade my coin?",
    "Creating the token is step one. To make it tradable you create a liquidity pool — and you can do that right here on the Liquidity page: pair your tokens with SOL in a Raydium pool, one signature, done. Until there's a pool, the coin exists but has no market.",
  ],
];

const primaryBtnCls = "btn-primary h-11 px-7 text-sm";

function Eyebrow({ children }: { children: React.ReactNode }) {
  return (
    <p className="font-mono text-xs uppercase tracking-[0.2em] text-zinc-500">
      {children}
    </p>
  );
}

export default function Home() {
  return (
    <>
      {/* Announcement bar */}
      <div className="flex items-center justify-center gap-2 border-b border-white/[0.06] bg-[#0b0e0c] px-4 py-2 text-center font-mono text-[11px] uppercase tracking-wider text-zinc-500">
        <span className="relative flex size-1.5">
          <span className="absolute inline-flex size-1.5 animate-ping rounded-full bg-accent opacity-75" />
          <span className="relative inline-flex size-1.5 rounded-full bg-accent" />
        </span>
        <span>
          <span className="font-bold text-accent">~0.02 SOL</span> network cost
          — cheapest way to blast a coin onto Solana
        </span>
      </div>

      <SiteHeader />

      <main className="relative flex-1">
        {/* Glow behind the hero */}
        <div
          aria-hidden
          className="hero-glow pointer-events-none absolute inset-x-0 top-0 h-[640px]"
        />

        <div className="relative mx-auto w-full max-w-6xl px-4 sm:px-6">
          {/* ——— Hero: the form IS the page ——— */}
          <section className="mx-auto max-w-2xl pt-14 pb-10 text-center sm:pt-20">
            <h1 className="text-4xl font-extrabold leading-tight tracking-tight sm:text-6xl">
              Cook your coin.{" "}
              <span className="text-accent">Blast it off.</span>
            </h1>
            <p className="mx-auto mt-4 max-w-md text-base leading-relaxed text-zinc-400">
              Three fields, one signature, full supply in your wallet.
              No code. No custody. No rug.
            </p>

            <div id="create" className="mt-10 scroll-mt-24 text-left">
              <TokenCreator />
            </div>

            <p className="mt-4 text-xs text-zinc-600">
              Works with Phantom · Solflare · Backpack — shows up on Raydium,
              DexScreener and Jupiter
            </p>

            <dl className="mt-10 grid grid-cols-3 divide-x divide-white/10 border-t border-white/10 pt-6">
              {STATS.map(({ value, caption }) => (
                <div key={value} className="px-4">
                  <dt className="sr-only">{caption}</dt>
                  <dd className="font-mono text-lg font-bold text-accent sm:text-xl">
                    {value}
                  </dd>
                  <dd className="mt-1 text-xs leading-snug text-zinc-500">
                    {caption}
                  </dd>
                </div>
              ))}
            </dl>
          </section>

          <RecentLaunches />

          {/* ——— How it works ——— */}
          <section id="how" className="mx-auto mt-24 max-w-4xl scroll-mt-24">
            <Eyebrow>The process</Eyebrow>
            <h2 className="mt-3 text-2xl font-bold tracking-tight sm:text-3xl">
              How it works
            </h2>
            <ol className="mt-8 grid gap-4 sm:grid-cols-3">
              {STEPS.map(({ n, title, body }) => (
                <li
                  key={n}
                  className="rounded-xl border border-white/10 bg-white/[0.03] p-6 transition-colors hover:border-accent/30"
                >
                  <span className="font-mono text-sm font-bold text-accent">
                    {n}
                  </span>
                  <h3 className="mt-2 font-semibold">{title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">
                    {body}
                  </p>
                </li>
              ))}
            </ol>
          </section>

          {/* ——— Pricing ——— */}
          <section id="pricing" className="mx-auto mt-24 max-w-4xl scroll-mt-24">
            <div className="rounded-xl border border-accent/20 bg-accent/[0.04] p-8 sm:p-10">
              <Eyebrow>Pricing</Eyebrow>
              <h2 className="mt-3 text-2xl font-bold tracking-tight sm:text-3xl">
                Simple pricing. No surprises.
              </h2>
              <p className="mt-4 max-w-2xl text-sm leading-relaxed text-zinc-400">
                The base launch costs{" "}
                <strong className="font-mono text-accent">~0.02 SOL</strong> in
                network rent, paid straight to Solana from your wallet. Each
                authority revoke adds{" "}
                <strong className="font-mono text-accent">0.1 SOL</strong> —
                all three come to ~0.32 SOL total. Other creators charge 0.5 SOL
                base plus the same per-revoke fees. The full breakdown is on
                screen before you sign; nothing is added behind your back.
              </p>
            </div>
          </section>

          {/* ——— FAQ ——— */}
          <section id="faq" className="mx-auto mt-24 max-w-3xl scroll-mt-24">
            <Eyebrow>FAQ</Eyebrow>
            <h2 className="mt-3 text-2xl font-bold tracking-tight sm:text-3xl">
              Questions, answered
            </h2>
            <div className="mt-8 grid gap-2">
              {FAQS.map(([q, a]) => (
                <details
                  key={q}
                  className="group rounded-lg border border-white/10 bg-white/[0.03] px-5 transition-colors open:border-accent/30 open:bg-white/[0.05]"
                >
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 text-sm font-medium marker:hidden">
                    {q}
                    <span className="text-accent transition-transform group-open:rotate-45">
                      +
                    </span>
                  </summary>
                  <p className="pb-5 text-sm leading-relaxed text-zinc-400">
                    {a}
                  </p>
                </details>
              ))}
            </div>
          </section>

          {/* ——— Final CTA ——— */}
          <section className="my-24 text-center">
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
              Ready for liftoff?
            </h2>
            <p className="mx-auto mt-3 max-w-sm text-sm text-zinc-400">
              Your coin can be live on Solana before you finish your coffee.
            </p>
            <div className="mt-6">
              <a href="#create" className={primaryBtnCls}>
                Blast your coin
              </a>
            </div>
          </section>
        </div>
      </main>

      <footer className="border-t border-white/[0.07] py-8 text-center text-xs leading-relaxed text-zinc-600">
        <p className="mx-auto max-w-2xl px-4">
          CoinBlast is a token-creation tool, not financial advice. Creating a
          token does not give it value or a market. Trading crypto is risky —
          do your own research.
        </p>
      </footer>
    </>
  );
}
