# Phantom signing rules (read before touching any transaction flow)

Phantom blocks a request with **"This dApp could be malicious. Do not proceed
unless you are certain it is safe."** whenever *its own* simulation of the
transaction fails or is inconclusive. Source:
https://docs.phantom.com/developer-powertools/domain-and-transaction-warnings

We hit this twice (Aug 2026 mint flow, Sep 2026 curve launch). The rules that
keep it away, all implemented in `lib/send.ts`:

1. **Pre-simulate every transaction** with `sigVerify: false`
   (`replaceRecentBlockhash: true` for V0) before it reaches the wallet. A tx
   that would fail on-chain must never be shown to Phantom.
2. **One signer → let the wallet sign *and* broadcast** (`wallet.sendTransaction`
   / `signAndSendTransaction`). Signing with `signTransaction` and broadcasting
   from the dApp is itself a malicious-dApp signal.
3. **Two or more signers (e.g. a new mint keypair) → the wallet signs FIRST**
   via `signTransaction`, the other keypairs `partialSign` afterwards, then the
   dApp broadcasts. Never pre-sign with the keypair before Phantom sees it
   (`sendTransaction(tx, conn, { signers })` does exactly that — avoid it for
   Phantom).
4. **Multi-signer transactions are LEGACY transactions** with `feePayer` and a
   fresh `recentBlockhash` set explicitly before signing. That is the shape
   Phantom has always accepted from us; a V0 launch tx with an unsigned
   second signer was blocked (2026-09-13).
5. Keep the platform fee inside the main transaction (Raydium `txTipConfig`),
   never as a separate transfer tx.
6. Stay well under the 1232-byte limit; split or use lookup tables otherwise.

If the warning persists after all of the above, use Phantom's domain review
form (linked from the page above) — it can also be a domain-reputation issue.
