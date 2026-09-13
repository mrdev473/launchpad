import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Terms & risks — CoinBlast",
  description: "What CoinBlast is, what it is not, the fees, and the risks of launching and trading meme coins.",
};

const UPDATED = "13 September 2026";

export default function TermsPage() {
  return (
    <main className="relative flex-1">
      <div className="mx-auto w-full max-w-3xl px-4 pb-24 pt-12 sm:px-6">
        <p className="font-mono text-xs uppercase tracking-[0.2em] text-zinc-500">Last updated {UPDATED}</p>
        <h1 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">Terms of use &amp; risk notice</h1>
        <p className="mt-4 text-sm leading-relaxed text-zinc-400">
          Plain-language terms. By using coinblast.fun (&quot;CoinBlast&quot;, &quot;we&quot;) you agree to them. If you don&apos;t agree, please don&apos;t use the site.
        </p>

        <Section title="1. What CoinBlast is">
          CoinBlast is a software tool for creating tokens on the Solana blockchain and viewing public on-chain data about them. Tokens launched through the &quot;bonding curve&quot; option are created on Raydium&apos;s LaunchLab program; trading happens on public Solana venues (Raydium, Jupiter and others), not on CoinBlast. The &quot;simple mint&quot; option creates a plain token with the full supply in your wallet.
        </Section>
        <Section title="2. What CoinBlast is not">
          We are not a broker, exchange, investment adviser, custodian or bank. Nothing on this site is financial, investment, legal or tax advice. A token appearing on CoinBlast is not an endorsement, and we do not vet, verify or guarantee any token, its creator, its price or its liquidity.
        </Section>
        <Section title="3. Your wallet, your keys">
          You interact with the blockchain from your own wallet and approve every transaction yourself. We never hold your private keys. For bonding-curve launches you send a single payment to our launcher wallet, which creates the token and forwards any first-buy tokens to you within seconds; if creation fails, the payment is refunded automatically minus network fees.
        </Section>
        <Section title="4. Fees">
          Bonding-curve launch: Solana network rent (currently 0.03 SOL) plus your optional first buy; CoinBlast charges no launch fee. Every trade of a bonding-curve token pays a fee set in the on-chain program: 0.25% to Raydium, 0.50% to CoinBlast and 0.25% to the token&apos;s creator. Creator fees are paid out by CoinBlast in batches, typically several times a day. Simple mint: network rent plus 0.1 SOL per optional authority revoke. Fees may change; the current numbers are always shown before you approve.
        </Section>
        <Section title="5. Risks — please read">
          Meme coins are extremely risky. Most go to zero. Prices are driven by other traders, including automated bots, and can move violently within seconds. Bonding-curve tokens have no guaranteed liquidity until graduation, and graduation is not guaranteed. Blockchain transactions are irreversible; we cannot recover funds sent to the wrong address, lost keys, or losses from trading. Only use money you can afford to lose entirely.
        </Section>
        <Section title="6. Your responsibilities">
          You are responsible for complying with the laws of your country, including tax, securities and sanctions rules. You must not use CoinBlast if you are located in a jurisdiction where it is blocked or where its use is unlawful, and you must not launch tokens that infringe others&apos; rights, impersonate people or organisations, or promote illegal activity. We may hide or de-list such tokens from the site; we cannot remove them from the blockchain.
        </Section>
        <Section title="7. Availability and liability">
          The site is provided &quot;as is&quot;. Blockchains, wallets and data providers we rely on can fail or change. To the fullest extent permitted by law, CoinBlast and its operators are not liable for any loss arising from your use of the site or of any token.
        </Section>
        <Section title="8. Privacy">
          We store the wallet addresses, token metadata and on-chain activity needed to run the site, plus anonymised visit statistics. We don&apos;t sell personal data. Content you upload (logos, descriptions) is public and stored permanently on IPFS.
        </Section>
        <Section title="9. Changes and contact">
          We may update these terms; the date above changes when we do. Questions or takedown requests: use the &quot;Bug / question&quot; button on the site.
        </Section>
        <p className="mt-10 text-xs text-zinc-600">These terms are a plain-language summary written by the operator and have not yet been reviewed by a lawyer.</p>
      </div>
    </main>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="mt-2 text-sm leading-relaxed text-zinc-400">{children}</p>
    </section>
  );
}
