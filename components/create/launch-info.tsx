/** How it works / pricing / FAQ for the create page (moved from the old home). */

const STATS = [
  { value: "0.03 SOL", caption: "network rent — no launch fee" },
  { value: "60 sec", caption: "from first field to trading" },
  { value: "0.25%", caption: "of every trade goes to the creator" },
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
    body: "Approve one payment in your wallet. CoinBlast creates the coin, your first buy and the bonding curve for you.",
  },
  {
    n: "03",
    title: "It's trading",
    body: "Your coin is live on the curve within a minute — chart, holders and a Swap button on its own page.",
  },
];

const FAQS: [string, string][] = [
  [
    "How much does it cost?",
    "A bonding-curve launch costs 0.03 SOL of Solana network rent plus whatever you choose as your first buy — CoinBlast charges no launch fee. Every trade on your coin pays a 1.00% fee: 0.25% to Raydium, 0.50% to CoinBlast and 0.25% to you as the creator. The classic mint tool costs ~0.02 SOL rent plus 0.1 SOL per authority revoke.",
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
    "A curve launch is tradable the second it goes live: buys and sells run against the bonding curve on Raydium and Jupiter, and your coin page on CoinBlast shows the chart, holders and a Swap button. At 85 SOL raised the liquidity moves into a locked Raydium pool automatically. Coins made with the classic mint tool need a pool first (Liquidity page).",
  ],
];


function Eyebrow({ children }: { children: React.ReactNode }) {
  return (
    <p className="font-mono text-xs uppercase tracking-[0.2em] text-zinc-500">
      {children}
    </p>
  );
}

export function LaunchStats() {
  return (
    <dl className="mt-10 grid grid-cols-3 divide-x divide-white/10 border-t border-white/10 pt-6">
      {STATS.map(({ value, caption }) => (
        <div key={value} className="px-4">
          <dt className="sr-only">{caption}</dt>
          <dd className="font-mono text-lg font-bold text-accent sm:text-xl">{value}</dd>
          <dd className="mt-1 text-xs leading-snug text-zinc-500">{caption}</dd>
        </div>
      ))}
    </dl>
  );
}

export function LaunchInfo() {
  return (
    <>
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
                Launching on the curve costs{" "}
                <strong className="font-mono text-accent">0.03 SOL</strong> of
                Solana network rent and nothing else — add a first buy if you
                want to be the first holder. Every trade on your coin pays a{" "}
                <strong className="font-mono text-accent">1.00%</strong> fee:
                0.25% to Raydium, 0.50% to CoinBlast and 0.25% straight to you.
                The full breakdown is on screen before you approve; nothing is
                added behind your back.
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

              </>
  );
}
