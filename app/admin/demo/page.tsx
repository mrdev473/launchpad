import type { Metadata } from "next";
import { isAdmin } from "@/lib/admin-auth";
import { AdminLogin } from "@/components/admin/admin-login";
import { DemoSimDrawer } from "@/components/admin/demo-sim-drawer";
import { TokenCreator } from "@/components/token-creator";
import { MyCoins } from "@/components/my-coins";
import { RecentLaunchesStrip } from "@/components/recent-launches-strip";

export const metadata: Metadata = {
  title: "CoinBlast — Blast your Solana meme coin into orbit",
  robots: { index: false, follow: false },
};

const BASE_FEE_SOL = Number(process.env.NEXT_PUBLIC_FEE_SOL ?? 0);
const REVOKE_FEE_SOL = Number(process.env.NEXT_PUBLIC_REVOKE_FEE_SOL ?? 0.1);
const BASE_COST_SOL = +(0.02 + BASE_FEE_SOL).toFixed(2);
const FULL_REVOKED_SOL = +(BASE_COST_SOL + 3 * REVOKE_FEE_SOL).toFixed(2);

const STATS = [
  {
    value: `~${BASE_COST_SOL} SOL`,
    caption: `base launch (+${REVOKE_FEE_SOL} SOL/revoke)`,
  },
  { value: "< 60 sec", caption: "from first field to live token" },
  { value: "100%", caption: "supply straight to your wallet" },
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
    `The base launch costs ~${BASE_COST_SOL} SOL${
      BASE_FEE_SOL === 0 ? " (only Solana's network rent and fees)" : ""
    }. Each authority revoke you select adds ${REVOKE_FEE_SOL} SOL; with all three selected the total is ~${FULL_REVOKED_SOL} SOL. Other creators charge 0.5 SOL base plus the same per-revoke fees.`,
  ],
  [
    "Do you ever touch my token or funds?",
    "Never. The transaction is built in your browser and signed inside your own wallet. Your keys never leave your device, and 100% of the supply mints straight to you.",
  ],
  [
    "Why do some wallets show a security warning?",
    "Automated wallet scanners often flag newer Solana token-creation sites — especially platforms that include a Copy Coins inspiration feed — by default. CoinBlast uses zero custom smart contracts: every launch calls only Solana's official Token-2022 program (TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb) directly from your wallet. Always double-check the exact SOL amount and instructions in your wallet before approving.",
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
    "No. Fill out the form and approve one transaction in your wallet — that's all it takes.",
  ],
  [
    "How do people actually trade my coin?",
    "Creating the token is step one. To make it tradable you create a liquidity pool — and you can do that right here on the Liquidity page: pair your tokens with SOL in a Raydium pool, one signature, done. Until there's a pool, the coin exists but has no market.",
  ],
];

function Eyebrow({ children }: { children: React.ReactNode }) {
  return (
    <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-zinc-500">
      {children}
    </p>
  );
}

export default async function AdminDemoHomePage() {
  if (!(await isAdmin())) {
    return (
      <main className="flex-1 px-4">
        <AdminLogin />
      </main>
    );
  }

  return (
    <main className="relative flex-1">
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        <section className="mx-auto max-w-2xl pb-10 pt-6 text-center sm:pt-9">
          <h1 className="text-3xl font-bold leading-tight tracking-tight text-zinc-100 sm:text-[40px]">
            Launch Your{" "}
            <span className="text-accent">Solana Coin</span>
          </h1>
          <p className="mx-auto mt-2 max-w-lg text-sm text-zinc-400">
            Create your token in seconds. No coding required.
          </p>

          <div id="create" className="mt-5 scroll-mt-28 text-left sm:mt-6">
            <TokenCreator liquidityHrefBase="/admin/demo/liquidity" />
          </div>

          <p className="mt-4 text-xs text-zinc-500">
            Phantom · Solflare · Backpack — compatible with Raydium, DexScreener
            and Jupiter
          </p>

          <RecentLaunchesStrip />

          <dl className="mt-7 grid grid-cols-3 divide-x divide-white/[0.08] border-t border-white/[0.08] pt-6">
            {STATS.map(({ value, caption }) => (
              <div key={value} className="px-2 sm:px-4">
                <dt className="sr-only">{caption}</dt>
                <dd className="font-mono text-base font-bold tabular-nums text-zinc-100 sm:text-xl">
                  {value}
                </dd>
                <dd className="mt-1 text-[11px] leading-snug text-zinc-500 sm:text-xs">
                  {caption}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        <MyCoins liquidityHrefBase="/admin/demo/liquidity" />

        <section id="how" className="mx-auto mt-20 max-w-4xl scroll-mt-28">
          <Eyebrow>The process</Eyebrow>
          <h2 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
            How it works
          </h2>
          <ol className="mt-6 grid grid-cols-1 gap-3.5 sm:grid-cols-3">
            {STEPS.map(({ n, title, body }) => (
              <li
                key={n}
                className="rounded-xl border border-white/[0.07] bg-[#12151b] p-5 transition-colors hover:border-white/[0.14]"
              >
                <span className="font-mono text-xs font-semibold text-accent">
                  {n}
                </span>
                <h3 className="mt-2 font-semibold text-zinc-100">{title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">
                  {body}
                </p>
              </li>
            ))}
          </ol>
        </section>

        <section id="pricing" className="mx-auto mt-20 max-w-4xl scroll-mt-28">
          <div className="rounded-xl border border-white/[0.08] bg-[#12151b] p-6 sm:p-8">
            <Eyebrow>Pricing</Eyebrow>
            <h2 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
              Simple pricing. No surprises.
            </h2>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-zinc-400">
              The base launch costs{" "}
              <strong className="font-mono text-zinc-100">
                ~{BASE_COST_SOL} SOL
              </strong>
              {BASE_FEE_SOL === 0
                ? " in network rent, paid straight to Solana from your wallet."
                : "."}{" "}
              Each authority revoke adds{" "}
              <strong className="font-mono text-zinc-100">
                {REVOKE_FEE_SOL} SOL
              </strong>{" "}
              — all three come to{" "}
              <strong className="font-mono text-accent">
                ~{FULL_REVOKED_SOL} SOL
              </strong>{" "}
              total. Other creators charge 0.5 SOL base plus the same per-revoke
              fees. The full breakdown is shown on screen before you sign.
            </p>
          </div>
        </section>

        <section id="faq" className="mx-auto mt-20 max-w-3xl scroll-mt-28">
          <Eyebrow>FAQ</Eyebrow>
          <h2 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
            Questions, answered
          </h2>
          <div className="mt-6 grid gap-2">
            {FAQS.map(([q, a]) => (
              <details
                key={q}
                className="group rounded-xl border border-white/[0.07] bg-[#12151b] px-5 transition-colors open:border-white/[0.15]"
              >
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 text-sm font-medium text-zinc-200 marker:hidden">
                  {q}
                  <span className="font-mono text-zinc-500 transition-transform group-open:rotate-45 group-open:text-accent">
                    +
                  </span>
                </summary>
                <p className="pb-4 text-sm leading-relaxed text-zinc-400">
                  {a}
                </p>
              </details>
            ))}
          </div>
        </section>

        <section className="my-20 text-center">
          <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
            Ready to launch?
          </h2>
          <p className="mx-auto mt-2 max-w-sm text-sm text-zinc-400">
            Your coin can be live on Solana in under a minute.
          </p>
          <div className="mt-5">
            <a href="#create" className="btn-primary h-11 px-6 text-sm">
              Create your coin →
            </a>
          </div>
        </section>
      </div>

      <DemoSimDrawer />
    </main>
  );
}
