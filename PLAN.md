# CoinBlast → Bonding-Curve Launchpad — Implementation Plan

Status: **reviewed 2026-09-13, decisions recorded in §11, execution starts with P0-T2.**
Model: StonkFun (stonkfun.xyz) minus the platform token. Target: pump.fun-style launchpad where every
buy and sell — on the curve and after graduation — earns CoinBlast a fee. **No native token, ever;
revenue is trading fees only.**

Task IDs are `P<phase>-T<n>` so you can say "implement P1-T4" and I know exactly what to build.
`ASSUMPTION:` marks things inferred about the codebase or business that you should confirm.
`DECISION:` marks a product choice; resolved ones carry the answer.

---

## TL;DR

| | |
|---|---|
| **Program** | **Raydium LaunchLab** for SOL launches (Phase 1). **Meteora DBC** behind the same provider interface for custom quote assets (Phase 2). Reasons in §2. |
| **Fees** | Trader pays **1.00%** per curve trade: 0.25% Raydium protocol (additive, fixed by Raydium) + **0.50% CoinBlast + 0.25% creator** (both config values, changeable later). After graduation we hold the locked-LP "Fee Key" NFT and keep earning the CPMM LP fee share forever. |
| **Non-custodial** | All txs built in the browser and signed in the user's wallet. Two capped server keypairs (claimer, NFT-harvest) only sign fee claims and sweep to a hardware treasury every run. |
| **Infra** | Helius Developer ($49) + Neon Postgres (free → ~$20) + Vercel Pro ($20) + Pinata (existing). **~$70–80/month for Phase 1.** |
| **Indexing** | Helius enhanced webhook on our pool addresses → Postgres `trades` → self-computed OHLCV. Raydium's free `launch-history-v1` API as backfill/reconciliation. |
| **Effort** | P0: 2 days · P1: ~32 · P2: ~12 (or ~4 if LaunchLab's USDC config is usable, see P2-T0) · P3: ~4 · P4: stub · P5: ~14. **≈ 64–68 dev-days**, solo + Claude Code. |
| **Execution rules** | Blob→Postgres migration first, isolated PR. Then Phase 1 task by task on **devnet only**; tests after every task; stop and report after every task. No mainnet keys or mainnet RPC anywhere in Phase 1 — anything mainnet gets a `*_MAINNET` env var and a `TODO(mainnet)`. Phase 1 ends with a mainnet checklist for you. |

---

## Phase 0 — Repo audit

### 0.1 Current stack (verified from the repo)

| Layer | What's there | Reusable for the launchpad? |
|---|---|---|
| Framework | Next.js **16.3.0** (App Router, React 19.2, Tailwind v4, TypeScript strict). `node_modules/next/dist/docs` must be consulted before writing code (AGENTS.md). | Yes, unchanged. |
| Hosting | Vercel (project `launchpad`, prod on coinblast.fun). No `vercel.json` / `vercel.ts`, **no cron jobs configured**. Upgrading to **Vercel Pro** before Phase 1 devnet completes (decided). | Yes. |
| Wallet | `@solana/wallet-adapter-react` 0.15 + `-react-ui`, empty wallet list (Wallet Standard auto-detect), `autoConnect`. `SolanaProviders` gives `useNetwork()`; network is a build-time env (`NEXT_PUBLIC_NETWORK`), no user toggle. | Yes. Devnet work runs with `NEXT_PUBLIC_NETWORK=devnet`. |
| Solana libs | `@solana/web3.js` 1.98 (legacy), `@solana/spl-token` 0.4.15, `@solana/spl-token-metadata`, `bn.js`, **`@raydium-io/raydium-sdk-v2` 0.2.60-alpha** — already bundles the full LaunchLab module (`raydium.launchpad.createPlatformConfig / createLaunchpad / buyToken / sellToken / claimPlatformFee / claimCreatorFee / claimVaultPlatformFee / createVesting …`, verified in `node_modules`). | Yes; bump to 0.2.69-alpha (post 2026-08-17 program upgrade: CPMM-only migration, `creatorScale` must be 0, vault-based platform fee claims). |
| RPC | `NEXT_PUBLIC_RPC_MAINNET` (Helius key, origin-restricted, shipped to browser) + optional `RPC_MAINNET_SERVER`; `lib/server-rpc.ts` sends the site Origin header for server calls. Upgrading to **Helius Developer** (decided). | Yes. Devnet keys only during Phase 1. |
| Storage / "DB" | **No database.** Five JSON documents in Vercel Blob (`launches.json`, `credits.json`, `reports.json`, `stats.json`, `presence.json`), each read-modify-written whole per request. Uploads: Pinata IPFS (preferred) → Vercel Blob → local disk. | **No.** Becomes Postgres in P0-T2. Upload path reused as-is. |
| Auth | Admin only: HMAC cookie from `ADMIN_PASSWORD` (`lib/admin-auth.ts`). **No user auth.** | Add wallet-signature auth (SIWS) for creator claims, API keys, rewards. |
| AI | Vercel AI Gateway via `ai` v6 (coin generator, "current meta"). | Untouched. |
| Tx building | `lib/token.ts` (Token-2022 mint + metadata), `lib/pool.ts` (Raydium CPMM create/withdraw; V0 tx; pre-simulate; wallet signs-and-broadcasts per Phantom guidance). | Pattern reused: simulate → wallet `sendTransaction` → confirm. `lib/token.ts` is **not** used by the curve path (LaunchLab mints its own token). |
| UI | `components/token-creator.tsx` (994-line 3-step wizard), `site-header.tsx`, coin page `app/coin/[mint]` + OG image, explore/launches/copy/liquidity pages, admin dashboard, feedback widget, pageview stats. | Wizard steps 1–2 reused; step 3 gets "Launch on curve / Simple mint". Coin page becomes the trading page. |
| Tests | None (two headless devnet scripts in `scripts/`). ESLint only. | Add Vitest; headless devnet scripts become the dry-run harness. |
| Env | 20 optional env vars (`.env.example`). | Keep; add server-only secrets (Appendix A). |

Git history: 27 commits, 2026-08-09 → 2026-08-15. Live since mid-August.

### 0.2 Technical debt that blocks launchpad work

1. **Blob JSON stores are not a database** — read-modify-write already races; webhook-fed trades would lose data. → P0-T2.
2. **In-memory rate limiter** (`generate-coin` route, module-level `Map`) is per-instance. → Upstash/Postgres limiter with the public API (Phase 5).
3. **No background job runner.** → P0-T3 (`vercel.ts` crons, Vercel Pro).
4. **No user auth.** → P1-T14 (SIWS).
5. **Raydium SDK 9 alpha versions behind**, predates the 2026-08-17 upgrade. → P0-T1.
6. **`token-creator.tsx` monolith** (form + tx flow + success screen). → P1-T5 split.
7. **Coin page only knows registry rows**, no on-chain state. → replaced in P1-T6.
8. No error monitoring / structured logging. → `job_runs` table + Vercel logs; Sentry optional.
9. Browser Helius key doubles as server fallback. → dedicated `RPC_*_SERVER` keys (devnet now, mainnet at launch).

### 0.3 Phase 0 tasks

- **P0-T1 — Bump `@raydium-io/raydium-sdk-v2` to 0.2.69-alpha.** Re-run `scripts/create-pool-devnet.ts` to confirm `lib/pool.ts` still works. 0.5 day.
- **P0-T2 — Blob → Postgres migration (isolated PR, first).** Neon via Vercel Marketplace + Drizzle ORM + `drizzle-kit` migrations. Tables `tokens` (kind = `mint` for existing rows), `credits`, `reports` (schema §7). Rewrite `lib/launches.ts`, `lib/credits.ts`, `lib/reports.ts` against Postgres with the same exported function signatures so routes/components don't change. One-off `scripts/migrate-blob-to-postgres.ts` (reads the Blob JSONs, inserts, idempotent). `stats.json`/`presence.json` stay on Blob (best-effort analytics). Local dev: Neon dev branch (`DATABASE_URL`), no local-disk fallback needed anymore. Run lint + the devnet scripts after. 1 day.
- **P0-T3 — `vercel.ts` (`@vercel/config`) with crons (empty for now), `maxDuration` for job routes, `CRON_SECRET` helper. 0.25 day.
- **P0-T4 — Vitest + first tests** (`lib/simulation-error.ts`, migration script shape). `npm test`. 0.25 day.
- **P0-T5 — Env plumbing**: `RPC_DEVNET_SERVER`, `DATABASE_URL`; `.env.example` documents every new var. 0.1 day.

Total: **~2 dev-days.**

---

## 1. Research summary (basis for the plan; verified 2026-09-13)

### Raydium LaunchLab
- Program `LanMV9sAd7wArD4vJFi2qDdfnVhFxYSUg6eADduJ3uj` (devnet `DRay6fNdQ5J82H7xV6uq2aV3mNrUZ1J4PgSKsWgptcm6`). Devnet is first-class with mirrored REST endpoints.
- **`PlatformConfig`** (one per admin wallet): `feeRate` (÷1e6, max 5%), `creatorFeeRate` (max 0.5%), `platformClaimFeeWallet`, `platformLockNftWallet`, `platformScale/creatorScale/burnScale` (LP split at graduation, sum 1e6; `creatorScale` must be 0 since 2026-08-17), `cpConfigId` (CPMM fee tier of the graduated pool), `platformCpCreator`, `transferFeeExtensionAuth`, vesting wallet/scale, optional curve rules, name/web/img. Updatable via `updatePlatformConfig` (affects all existing pools).
- **Curve fee** = `tradeFeeRate` (Raydium, flat 0.25%) + `feeRate` (platform) + `creatorFeeRate` + optional `shareFeeRate` (referral ≤1%), on amount-in, both directions. StonkFun: 0.25% + 1% with 0.5% to creators; we chose 0.25% + 0.50% + 0.25% = 1.00% total.
- **Graduation**: CPMM-only; triggered by **Raydium's crank wallet** (nothing to run). Locked-LP **Fee Key NFT** to `platformLockNftWallet`; we harvest CPMM LP fees forever (`raydium.cpmm.harvestLockLp`).
- **Curve params**: constant product; `supply`, `totalSellA` (≥20%), `totalFundRaisingB` (≥30 SOL), migrate reserve ≥20%, vesting ≤30%. Marginal price at graduation = CPMM opening price.
- **Quote tokens**: one `GlobalConfig` per quote mint, created by Raydium admin. Live: SOL, USDC (RAY reported). "Any quote token" announced 2026-09-07 via partnership — mechanism unresolved. **Decided: we do not depend on Raydium BD; custom quotes go to Meteora DBC.**
- **SDK**: unsigned txs + `execute()`; `Raydium.load({ owner: PublicKey, signAllTransactions })`; `Raydium.load`/`createPlatformConfig` hit `api-v3(-devnet).raydium.io`; trades/claims RPC-only.
- **Hosted APIs (free)**: `launch-mint-v1(-devnet).raydium.io` (pools/configs), `launch-history-v1(-devnet).raydium.io` (trade history + 1m/5m/15m klines). Anchor `event_cpi` events (`PoolCreateEvent`, trade event; IDL at `raydium-io/raydium-idl`).
- Indexed by GeckoTerminal, Birdeye, Moralis, DexScreener, Jupiter routing.

### Meteora DBC (Phase 2 provider)
- Program `dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN` (reported same on devnet; verify). SDK `@meteora-ag/dynamic-bonding-curve-sdk` 1.5.12, RPC-only, unsigned txs.
- **Fees**: base 0.25%–99%; protocol takes a flat 20% of the fee; remaining 80% split partner/creator by `creatorTradingFeePercentage`. To match our 1.00% total: base fee 1.00% → protocol 0.20%, and 0.80% split platform/creator (e.g. `creatorTradingFeePercentage = 31` ≈ 0.55% / 0.25%). Slightly better for us than LaunchLab at this fee level.
- **Graduation**: DAMM v2; **permissionless** migrate (Meteora runs a keeper; we run a backup). Partner/creator get permanent-locked DAMM v2 positions with claimable fees; optional one-time migration fee; graduated-pool fee 0.1–10%.
- **Quote tokens**: **any classic SPL mint permissionlessly** (USDC, USDT, …). Token-2022 only with zero transfer fee and metadata-only extensions.
- **No hosted API** → self-index from 27 Anchor events (`EvtSwap`, `EvtCurveComplete`, …).

### pump.fun — no third-party fee share; eliminated.

### StonkFun (model) — runs on LaunchLab; 1.25% curve fee (0.25/0.5/0.5); public no-key API (300 req/min, prepare/submit non-custodial flow). Its token/buyback/flywheel features are **out of scope** for us.

### Infra (prices verified)
Helius Developer $49 (10M credits, 50 rps, webhooks 1 credit/event, address-list based ≤100k addresses — fine, we know our pools). Neon free 0.5 GB / Launch ≈ $0.106/CU-h. Upstash Redis free 500k cmd. Vercel Pro $20 (100 crons, 1-min granularity, 800 s max function). Jupiter Price API v3 free 1 rps. GeckoTerminal free 30/min (LaunchLab + DBC supported). Birdeye Lite $39 (fallback). TradingView **Lightweight Charts** Apache-2.0.

---

## 2. Program choice

| Criterion | Raydium LaunchLab | Meteora DBC |
|---|---|---|
| Platform fee | Ours 0–5% on top of flat 0.25% protocol. | Ours 0.25–99%; protocol takes 20% of it. At a 1.00% total DBC leaves 0.80% vs LaunchLab's 0.75% for platform+creator. |
| Post-graduation revenue | Fee Key NFT: share of CPMM LP fees forever; Raydium CPMM = where memecoin liquidity/bots live. | DAMM v2 locked position: configurable pool fee (0.1–10%) + optional one-time migration cut. More configurable. |
| Creator share | `creatorFeeRate` ≤0.5% on curve, self-claimed. | Any % of the 80%, self-claimed, pre- and post-grad. |
| Custom quotes | Admin-gated per asset (SOL/USDC live). | Any SPL mint, permissionless. |
| SDK | Good, already installed, same SDK as `lib/pool.ts`. | Very good, RPC-only, scaffold available. |
| Data | Events **plus free hosted trades/klines**. | Events only; self-index from day one. |
| Graduation ops | Raydium crank. | Permissionless; run a backup keeper. |
| Ecosystem | letsbonk.fun, StonkFun, Raydium UI. | Jupiter Studio, Believe (reported). |

**Decision: LaunchLab for Phase 1 (SOL quote), DBC for Phase 2 (custom quotes), both behind `lib/curve/provider.ts`.** The interface (`createPoolTx`, `buyTx`, `sellTx`, `quote`, `readPool`, `claimCreatorFeeTx`, `parseEvents`) is designed in Phase 1 with DBC in mind so Phase 2 is additive.

---

## Phase 1 — Bonding-curve launch + on-site trading (revenue phase)

> **Revisions 2026-09-13 (after the first mainnet tests):**
> 1. **Devnet phase dropped by decision**: built and tested directly on mainnet with real SOL, UI gated to the founder's wallet (`NEXT_PUBLIC_LAUNCHPAD_ALLOWLIST`).
> 2. **Launch is server-side (StonkFun pattern).** Phantom blocks the LaunchLab create+first-buy transaction from our domain ("this dApp could be malicious", its simulation fails) but accepts a plain transfer. So: `POST /api/launch/prepare` → the user signs ONE payment (rent 0.015 SOL + first buy) to the **launcher wallet** → `POST /api/launch/submit` verifies it on-chain, the launcher creates the pool as on-chain creator, executes the first buy, forwards the tokens, registers the token; failures before creation are refunded (`launches` table). Consequence: the 0.25% creator fee accrues to the launcher's creator vault → creator payouts become a job (P5-T1), like StonkFun's "paid in batches". See `docs/phantom-signing.md`.
> 3. **No on-site buy/sell widget (P1-T7 dropped).** Like StonkFun, token pages show chart, stats and holders with a **"Swap on Jupiter"** button (Raydium launchpad link while on the curve). Our fee is earned wherever the trade happens because it lives in the on-chain PlatformConfig.
> 4. Curve tokens are classic SPL (Raydium default path), not Token-2022.

Ship criteria (devnet): a user launches a token on our curve in one signature, anyone buys/sells it on the site, platform fees land in the claimer wallet and sweep to the treasury unattended, creators can claim their share, graduation is detected and LP fees harvested. Quote = SOL only.

**Devnet-only rules for this phase:** `NEXT_PUBLIC_NETWORK=devnet`, `RPC_DEVNET_SERVER` (Helius devnet), LaunchLab devnet program `DRay6…`, Helius devnet webhooks, devnet keypairs generated by scripts and stored only in `.env.local`/Vercel preview env. Every mainnet counterpart is an unset env var named `*_MAINNET` with a `TODO(mainnet)` comment.

### 1.1 Program configuration (once per network, by script)

| Parameter | Value | Notes |
|---|---|---|
| `feeRate` | **5,000 (0.50%)** from `LAUNCHLAB_PLATFORM_FEE_BPS=50` | DECIDED. On-chain in `PlatformConfig`; the env var drives the create/update scripts and the UI fee breakdown. Changing it = edit env + run `update-platform` script (affects all pools; announce). |
| `creatorFeeRate` | **2,500 (0.25%)** from `LAUNCHLAB_CREATOR_FEE_BPS=25` | DECIDED. Max allowed 50 bps. Creators self-claim (P1-T15). |
| Trader-facing total | 0.25% Raydium (additive, not configurable by us) + 0.50% + 0.25% = **1.00%** | Shown in the widget as three lines. |
| `platformClaimFeeWallet` | **Claimer hot keypair** (server) | Signs claims; sweeps to treasury every run (P1-T12). |
| `platformLockNftWallet` | **NFT-harvest hot keypair** (server) | Holds Fee Key NFTs only; harvests pay out to the treasury directly. |
| `platformScale / creatorScale / burnScale` | 1,000,000 / 0 / 0 | LP is permanently locked either way; burning only burns our fee rights. DECISION-4 stays open but defaults to 100% to us. |
| `cpConfigId` | CPMM 0.25% tier (index 0) | From `api-v3(-devnet).raydium.io/main/cpmm-config`. DECISION-5 default. |
| Supply / decimals | 1,000,000,000 / 6 | pump.fun convention. |
| `totalSellA` | 793,100,000 (79.31%) | Remainder seeds the CPMM pool. |
| `totalFundRaisingB` | **85 SOL** | DECIDED. Graduation mcap ≈ 107 SOL. Devnet e2e drives a pool to 85 SOL with airdropped SOL (faucet-limited → the e2e script uses many airdrops or a local validator with the program cloned). |
| Curve type | Constant product | Virtual reserves derived by the SDK from supply/`totalSellA`/`totalFundRaisingB`. |
| Vesting | Off by default (UI toggle later) | |
| Token program | Token-2022 (`InitializeWithToken2022`), no transfer fee | Fall back to classic SPL if devnet shows indexing quirks. |
| `name/web/img` | "CoinBlast", https://coinblast.fun, logo | |

### 1.2 Tasks (in execution order)

- **P1-T1 — Platform config scripts** `scripts/launchlab/{create-platform,update-platform,show-platform}.ts` using `raydium.launchpad.createPlatformConfig/updatePlatformConfig`, reading fee bps and wallets from env. Devnet run outputs `LAUNCHLAB_PLATFORM_ID_DEVNET`. Vitest on param validation (scales sum, fee caps, bps→÷1e6 conversion). 1 day.
- **P1-T2 — Curve math** `lib/curve/math.ts`: `quoteBuy`, `quoteSell` (with slippage), `priceFromReserves`, `marketCap`, `progress`, fee breakdown (protocol/platform/creator) wrapping the SDK `Curve` helpers. Vitest against a devnet pool's numbers. 1 day.
- **P1-T3 — Provider interface + LaunchLab implementation** `lib/curve/provider.ts`, `lib/curve/launchlab.ts` (lazy `Raydium.load({ owner: publicKey, signAllTransactions })`), `lib/send.ts` (simulate → wallet send → confirm, extracted from `lib/pool.ts`). Unsigned `VersionedTransaction` everywhere. 2 days.
- **P1-T4 — Launch flow on the curve.** `createLaunchpad` with optional creator first-buy in the same signature. Metadata/logo via existing `/api/upload`. Then POST `/api/tokens` which verifies the pool on-chain (`getRpcPoolInfo`, platform id must be ours) before inserting `tokens` (`kind='curve'`, `provider='launchlab'`) and registering the pool on the Helius webhook (P1-T9). 2 days.
- **P1-T5 — Split the wizard and reroute pages.** `components/create/{create-form,launch-step,curve-launch-flow,mint-launch-flow,success-card}.tsx`. Step 3 = **"Launch on curve" (default)** / "Simple mint". Curve option hides supply/decimals/revoke toggles; shows first-buy amount, fee breakdown, graduation target. Wizard moves to **`/create`**; the simple mint tool lives at **`/mint`** (same component, mint-only); `/` becomes the feed in P1-T8 (until then `/` keeps the wizard). Header nav updated. 2.5 days.
- **P1-T6 — Token page `/coin/[mint]` → trading page.** Server-rendered shell + client island polling `/api/tokens/[mint]/state` every 3 s. Header (logo, name, ticker, creator, socials, age, share), **chart** (Lightweight Charts; `/api/tokens/[mint]/candles?tf=`), **progress bar** (raised / 85 SOL), **buy/sell widget** (P1-T7), **recent trades** (`/api/tokens/[mint]/trades`), **holders** (top 20, RPC cached 60 s, curve/creator labels), description, graduated state. OG image gets price/mcap. 4 days.
- **P1-T7 — Buy/sell widget.** Buy/Sell tabs, quick amounts, slippage (default 5%, localStorage), live quote from `lib/curve/math.ts`, three-line fee breakdown (0.25% Raydium / 0.50% CoinBlast / 0.25% creator = 1.00%), balance, priority fee (Helius estimate). `buyTx/sellTx` + `sendWithWallet`; errors via `lib/simulation-error.ts` (+ slippage-exceeded, curve-completed). Post-graduation: Jupiter swap link (own CPMM widget is P5-T6). 2 days.
- **P1-T8 — Home page → discovery feed.** `/` = feed; sort tabs **Market cap / Newest / 24h volume** + Graduated filter; cards (logo, name/ticker, mcap USD, 24h change, progress, age, creator); search + **Ctrl-K** palette (`cmdk`, `/api/search?q=` with trigram index); cursor pagination; polling 5 s. "Launch a coin" card at the top linking to `/create`. `/launches` redirects to `/?sort=newest`; Explore/Copy/Liquidity stay. 3 days.
- **P1-T8b — Home & token page redesign** (StonkFun-grade, own brand): see `docs/redesign-plan.md`. ~5 dev-days, after P1-T12.

- **P1-T9 — Indexing pipeline.** Helius **enhanced webhook** (devnet) with `accountAddresses` = our pools, managed by `lib/indexer/helius-webhook.ts`; `/api/webhooks/helius` checks the auth header, writes raw `webhook_events`, parses LaunchLab Anchor events (`lib/indexer/launchlab-parser.ts`, vendored IDL, discriminator = sha256("event:Name")[..8]) → idempotent `trades` insert + `tokens` live-state update in one DB transaction; also `PoolCreateEvent`, creator-fee-claim and migrate instructions. No RPC calls in the handler. **Reconcile cron** (10 min) pulls `launch-history-v1-devnet` for recently active pools. Parser Vitest with recorded devnet fixtures. 4 days.
- **P1-T10 — OHLCV.** `candles` upsert of the 1m bucket on each trade; 5m/15m/1h/4h/1d rollups by the per-minute cron; USD via `sol_price_usd` (Jupiter Price v3, 60 s). Backfill from Raydium klines for pre-webhook pools. 1.5 days.
- **P1-T11 — Stats rollups.** `price_*`, `market_cap_usd`, `volume_24h_usd`, `trades_24h`, `holders` (cached 5 min), `last_trade_at`; per-minute cron. 1 day.
- **P1-T12 — Platform fee claim + sweep job.** Cron 15 min → `/api/jobs/claim-fees`: claimer keypair from `CLAIMER_SECRET_KEY_DEVNET`; pools with unclaimed fees; `claimMultipleVaultPlatformFee` (fallback per-pool `claimPlatformFee`); skip < 0.01 SOL; insert `fee_claims` (`source='curve_platform'`). **Sweep every run**: transfer everything above a 0.05 SOL tx-fee reserve to `TREASURY_WALLET_DEVNET` → `treasury_transfers`. Hot wallet therefore never holds more than one 15-minute window of fees. Advisory lock, `JOBS_PAUSED`, `job_runs`. 2 days.
- **P1-T13 — Graduation handling.** Detect via webhook (migrate ix) or 5-min poll of pools > 90%. Set `status='graduated'`, `cpmm_pool_id`, `fee_key_nft`. Token page flips (DexScreener iframe for the chart until P5-T6). **Harvest job** daily: `raydium.cpmm.harvestLockLp` signed by the NFT-harvest keypair, recipient = treasury → `fee_claims` (`source='cpmm_lp'`). 1.5 days.
- **P1-T14 — Wallet auth (SIWS).** `/api/auth/{nonce,verify}`, `tweetnacl` signature check, HttpOnly JWT cookie 7 d, `users`/`sessions`. 1 day.
- **P1-T15 — Creator earnings panel + claim** (moved from Phase 5). On the token page, the SIWS-authenticated creator sees unclaimed creator fees (`getRpcPoolInfo`) and lifetime claimed (from indexed claim events); "Claim" builds `claimCreatorFee` signed in *their* wallet — non-custodial, no job. `/me` page lists my launches with earnings. 1.5 days.
- **P1-T16 — Admin dashboard extensions.** Tiles: platform fees claimed (24 h/7 d/lifetime), swept, unclaimed, LP fees harvested, creator fees paid (indexed), launches/graduations/trades per day, webhook lag, job runs/failures. 1 day.
- **P1-T17 — Devnet end-to-end** `scripts/launchlab/e2e-devnet.ts`: create platform → launch with first buy → 20 random buys/sells from 3 keypairs → DB trades == on-chain → candles present → claim job → claimer delta == Σ platform fees and sweep landed in treasury → creator claim → drive curve to 85 SOL → confirm migration (assert `status ∈ {migrating, graduated}` if the devnet crank lags) → harvest. `npm run e2e:devnet`. 1.5 days.
- **Status 2026-09-14:** The site is **CoinFast at coinfast.fun** (coinblast.fun redirects). Robinhood Chain is chain #2 inside the same app: chain switch in the wizard (`components/launch/launch-wizard.tsx`), wagmi injected wallet (`components/evm-providers.tsx`, `components/connect-button.tsx`), EVM coin page (`components/token/evm-token-page.tsx`), `tokens.chain` (migration 0007), 24 launches imported from the old Robinhood app, crons `evm-index` (every minute) and `evm-market` (DexScreener, every 2 min). Browser Solana RPC goes through `/api/rpc`. Open: Robinhood launch fee decision (0.03 ETH today), paired assets (Meteora DBC), email/X login, fee sharing + marketing rewards, v4 fee hook for Robinhood revenue. The old Robinhood Vercel project `web` is idle (no domain) and can be deleted once `/liquidity` position management is no longer needed (Uniswap's app covers it).
- **Status 2026-09-13 (end of day):** P0, P1-T1…T8, T8b (redesign + launch rail), T11, T12, T13 (harvest job `lib/jobs/harvest-lp.ts`, every 6 h at :30: Fee Key NFTs in the harvest wallet → Raydium position API for the claimable amount → `collect_cp_fees` → SOL and coin split creator `GRADUATED_CREATOR_SHARE_BPS` (default 3333) / treasury; the claim job tops the harvest wallet up from claims) and T15 (as a payout job) are live on mainnet. Founder decision the same day: **no terms checkbox and no geo-block** (both reverted; `/terms` stays footer-only). Still open in Phase 1: T9/T10 (own indexer; Raydium's API is used instead for now), T14 (wallet auth, not needed yet), T16 (admin jobs panel exists; more tiles later), T17 (headless e2e exists for launch; harvest untested until the first coin graduates), and flipping `NEXT_PUBLIC_LAUNCHPAD_ALLOWLIST` to empty to open the launchpad to everyone.

- **P1-T18 — Mainnet readiness checklist** (deliverable to you, no mainnet action): wallets/addresses to provide, env vars to set, Vercel/Helius tier confirmation, ToS/geoblock review sign-off (§10), soft-launch steps (platform config, one house token, first claim, flip the flag). 0.5 day.

**Phase 1 total: ~32 dev-days.** Critical path: P0 → T1 → T3 → T4/T5 → T9 → T6/T7 → T12 → T17.

### 1.3 Real-time strategy
Polling (feed 5 s, token page 3 s) behind CDN `s-maxage=2`. Move the token page to SSE (Neon LISTEN/NOTIFY, Fluid Compute streaming) when concurrency justifies it — P5-T7.

---

## Phase 2 — Custom quote tokens (Meteora DBC provider)

Scope: **SOL (LaunchLab) + USDC**, other **non-security** assets later by decision. **Tokenized stocks / pre-IPO tokens / any tokenized securities are out of scope permanently.**

- **P2-T0 — Cheap-path check (0.25 day).** Read LaunchLab's config list (`launch-mint-v1.raydium.io` / `getRpcPoolsInfo`) to see if a **USDC `GlobalConfig` is live on mainnet and devnet**. If yes, USDC launches need only a second `LAUNCHLAB_CONFIG_ID_USDC` and the multi-quote UI/pricing work (P2-T1, T2, T4, T5) — ~4 days total, no BD, no second program. The DBC provider (P2-T3, T6, T7) is then built only when a non-USDC asset is decided. DECISION-19: which path.
- **P2-T1 — Multi-quote data model.** `quote_assets` (mint, symbol, decimals, token_program, category, provider, config id, logo, enabled, paused, launch_preset), `tokens.quote_mint`; quote-denominated + USD columns; migration (existing = WSOL). 1 day.
- **P2-T2 — Quote pricing job.** 60 s USD prices for enabled quote assets (Jupiter Price v3, Birdeye fallback) → `quote_prices` history; historical USD volume uses the price at trade time. 0.5 day.
- **P2-T3 — DBC provider** `lib/curve/dbc.ts` implementing the interface with `@meteora-ag/dynamic-bonding-curve-sdk`: partner config via `scripts/dbc/create-config.ts` (`buildCurveWithMarketCap`, base fee 1.00% / `creatorTradingFeePercentage` ≈ 31 so the creator gets 0.25% of the trade, `collectFeeMode` quote, DAMM v2, migrated pool fee 0.25%, `feeClaimer` = claimer keypair, `leftoverReceiver` = treasury, `tokenType` per asset), `createPoolWithFirstBuy`, `swap`/`swapQuote`, `claimPartnerTradingFee`, `claimCreatorTradingFee`, `migrateToDammV2`. Devnet first. 3 days.
- **P2-T4 — Launch flow + trading UI per quote.** Quote selector in `/create` (grouped, with balances, "get USDC on Jupiter" link); per-quote raise presets; amounts/fees/chart in quote with USD toggle; ATA handling for the quote program. 2 days.
- **P2-T5 — Home page filter tabs** (All / SOL / USDC / …) + quote in search. 0.5 day.
- **P2-T6 — DBC indexing.** Webhook parser for DBC events (`EvtSwap*`, `EvtCurveComplete`, claim events, migration) → same `trades`/`tokens` tables; **migration keeper** cron (5 min) calling `migrateToDammV2` for completed curves as backup to Meteora's keeper; DAMM v2 position fee harvest in the daily harvest job; reconcile via GeckoTerminal (no Raydium API for DBC). 3 days.
- **P2-T7 — Fee accounting in USD + claim job per provider/quote** (`fee_claims.amount_usd`, ATAs per quote, sweep of non-SOL assets to treasury as-is; DECISION-8: auto-swap to SOL/USDC or hold). 1 day.
- **P2-T8 — Devnet e2e with USDC** (devnet USDC faucet) on the chosen provider. 1 day.

**Phase 2 total: ~12 dev-days on DBC, ~4 on the LaunchLab-USDC path.**

---

## Phase 3 — Public revenue transparency (`/revenue`, no token)

- **P3-T1 — Revenue APIs.** `/api/revenue/summary` (lifetime + 24 h/7 d/30 d: platform fees claimed, LP fees harvested, creator fees paid out, swept to treasury, by quote and in USD) and `/api/revenue/history` (daily series + cumulative); CDN 60 s. 1 day.
- **P3-T2 — `/revenue` page.** Tiles (total platform revenue, creator payouts, LP fee revenue, launches, graduations), daily bars + cumulative lines (Lightweight Charts), tables: recent platform claims (sig links), recent creator claims, treasury sweeps; methodology text ("fees are claimed on-chain from each pool; every row links to its transaction"). 1.5 days.
- **P3-T3 — Ledger integrity.** `ledger` view over `fee_claims` + `treasury_transfers`; nightly audit job compares on-chain balances of claimer/harvest/treasury with the ledger and flags drift > 0.01 SOL in admin. 1 day.
- **P3-T4 — Header/nav**: Revenue link, Telegram + X links. 0.25 day.

**Phase 3 total: ~4 dev-days.**

---

## Phase 4 — Flywheel (optional, token-free, **not planned now**)

Stub for later. If built: a fixed share of *retained* platform revenue periodically buys and burns the top-N platform-launched tokens by market cap (graduated only, market-cap-weighted, 1 h TWAP, min age/holders/organic-volume thresholds, wash-trade heuristics, per-token cap, manual exclusions), with a public `/flywheel` page (rankings, burn history, rules). Needs the third capped hot keypair (buyback) and a lawyer's view (§10 item 4). Prior estimate ~8 dev-days. No tasks defined.

---

## Phase 5 — Growth surface

- **P5-T1 — Post-graduation creator share (optional, DECISION-20).** On-chain creator fees stop at graduation (LP fee rights are ours via the Fee Key). If creators should keep earning, a monthly payout job forwards X% of harvested LP fees per token from the treasury-funded payout wallet (custodial step; disclose). 1.5 days if wanted.
- **P5-T2 — Rewards / points page.** `points_events` (launch, graduation, volume, referrals via LaunchLab `shareFeeRate` referral accounts ≤1% — on-chain, self-claimed), leaderboard, "your points". Payout currency (SOL rebates from retained revenue?) and legality = DECISION-21; until then points are display-only. 2 days.
- **P5-T3 — Public read API** `/api/v1/*` (tokens, search, detail, trades, candles, revenue) with API keys (`api_keys`, SHA-256 hashed, per-key limits via Upstash `@upstash/ratelimit`: 300/min keyed, 60/min anonymous), `/developers` page with OpenAPI. 2.5 days.
- **P5-T4 — Trade-building API** `/api/v1/tx/{launch,buy,sell,claim-creator-fee}` returning base64 unsigned txs (same builders as the UI, server-side `Raydium.load` with `owner: PublicKey`); never signs. 1.5 days.
- **P5-T5 — Telegram bot** (`grammy` webhook): new launches, graduations, big buys; `/token <mint>`; fed from an `outbox` table drained per minute. **X bot** via API v2 — $200/mo Basic tier, DECISION-17. 1.5 days (+0.5 for X).
- **P5-T6 — Own post-graduation trading.** Index CPMM/DAMM v2 swaps for graduated tokens (webhook on the pool address), chart continues, buy/sell via `raydium.cpmm.swap` (or Jupiter with `platformFeeBps` — DECISION-18). 3 days.
- **P5-T7 — Real-time push (SSE)** when polling load justifies it. 1.5 days.
- **P5-T8 — Comments on token pages** (SIWS-gated, report/hide). Optional. 2 days.

**Phase 5 total: ~14 dev-days** (core: T2–T6).

---

## 6. Background jobs (Vercel crons in `vercel.ts`; each route checks `CRON_SECRET`, takes an advisory lock, writes `job_runs`, honours `JOBS_PAUSED`)

| Job | Route | Schedule | Phase |
|---|---|---|---|
| SOL/quote prices | `/api/jobs/prices` | every 1 min | 1 (2) |
| Stats + candle rollups | `/api/jobs/rollups` | every 1 min | 1 |
| Reconcile trades | `/api/jobs/reconcile` | every 10 min | 1 |
| Graduation poll | `/api/jobs/graduations` | every 5 min | 1 |
| Claim platform fees + sweep | `/api/jobs/claim-fees` | every 15 min | 1 |
| Harvest LP fees → treasury | `/api/jobs/harvest-lp-fees` | daily 03:00 UTC | 1 |
| Webhook address sync | `/api/jobs/webhook-sync` | hourly | 1 |
| Data retention | `/api/jobs/retention` | daily | 1 |
| DBC migration keeper | `/api/jobs/dbc-migrate` | every 5 min | 2 |
| Ledger audit | `/api/jobs/ledger-audit` | daily | 3 |
| Outbox → TG/X | `/api/jobs/notify` | every 1 min | 5 |
| Creator payouts (post-grad) | `/api/jobs/creator-payouts` | monthly | 5 (optional) |

---

## 7. Data model (Postgres, Drizzle)

```
quote_assets      mint PK, symbol, name, decimals, token_program, category, provider, config_id,
                  logo_url, price_source, launch_preset jsonb, enabled, paused, created_at
tokens            mint PK, kind ('curve'|'mint'), provider ('launchlab'|'dbc'|null), pool_id,
                  platform_id, config_id, quote_mint, creator, name, symbol, uri, image, description,
                  website, twitter, telegram, decimals, supply, network,
                  status ('live'|'migrating'|'graduated'|'delisted'), created_at, created_sig,
                  graduated_at, dex_pool_id, fee_key_nft,
                  virtual_a, virtual_b, real_a, real_b, price_quote, price_usd, market_cap_usd,
                  raised_quote, progress_bps, volume_24h_usd, trades_24h, holders, last_trade_at,
                  creator_fees_claimed, flagged, flag_reason
trades            id PK, signature, ix_index, mint FK, pool_id, trader, side, amount_in, amount_out,
                  quote_amount, base_amount, price_quote, price_usd, protocol_fee, platform_fee,
                  creator_fee, share_fee, slot, block_time, source
                  UNIQUE(signature, ix_index); INDEX(mint, block_time DESC); INDEX(trader)
candles           mint, timeframe, bucket_start, open, high, low, close, volume_quote, volume_usd,
                  trade_count   PK(mint, timeframe, bucket_start)
quote_prices      mint, ts, price_usd   PK(mint, ts)
fee_claims        id, source ('curve_platform'|'cpmm_lp'|'dbc_partner'|'damm_lp'|'creator'),
                  mint, pool_id, quote_mint, amount, amount_usd, signature, slot, claimed_at, wallet
treasury_transfers id, from_wallet, to_wallet, mint, amount, signature, ts, purpose
users             wallet PK, first_seen, last_seen, handle, referral_code, referred_by
sessions          id, wallet, expires_at
api_keys          id, wallet, key_hash, label, rate_limit, created_at, revoked_at, last_used   (P5)
points_events     id, wallet, kind, amount, ref, ts                                          (P5)
credits           wallet PK, credits, deposits text[]          -- from credits.json (P0-T2)
reports           id, category, message, email, wallet, created_at, status   -- from reports.json (P0-T2)
job_runs          id, job, started_at, finished_at, ok, error, stats jsonb
outbox            id, kind, payload jsonb, created_at, sent_at                                (P5)
webhook_events    id, provider, received_at, signature, processed, error   -- 7-day audit trail
```

---

## 8. Security

- **Keys.** Server keypairs, one job each, balance-capped: (1) **claimer** (`platformClaimFeeWallet` / DBC `feeClaimer`) — signs claims, sweeps to treasury every run, holds ≤ one 15-min window + 0.05 SOL reserve; (2) **NFT-harvest** (`platformLockNftWallet`) — Fee Key NFTs only, harvests pay the treasury directly; (3) buyback — only if Phase 4 is ever built. **Treasury = hardware wallet**, address provided by you before mainnet, never on a server. Secrets as Vercel sensitive env vars, separate devnet/mainnet names; claim wallet rotatable via `updatePlatformConfig`.
- **Non-custodial invariants.** No route receives a private key; tx routes return unsigned txs; UI simulates before the wallet prompt; wallet broadcasts itself.
- **Malicious tokens.** Curve tokens are program-minted (no mint/freeze authority, fixed supply, LP locked) → structurally rug-resistant; residual risks are social. Mitigations: AI Gateway image moderation on upload, impersonation check against Jupiter's strict list (warning badge), "creator holds X% / creator sold" badges, report → admin `flagged` (hidden from feed, warning on page, never blocks on-chain trading).
- **Front-running.** Slippage default 5% (warn > 20%), priority-fee estimate, "minimum received" shown; creator first-buy in the launch tx.
- **RPC limits.** Dedicated server keys; holder scans cached 5 min; webhook handler does no RPC.
- **Webhooks.** Auth header secret, signature uniqueness, drop events for unknown pools.
- **Money-moving jobs.** Advisory locks, per-run caps, `JOBS_PAUSED`, alert on failure/drift (TG or email).
- **Public API.** Hashed keys, per-key + per-IP limits, no signing.
- **Geo.** Block **sanctioned countries only** (OFAC list via `x-vercel-ip-country` in `proxy.ts`; no US block — decided) with a plain "not available in your region" page; log nothing personal.

---

## 9. Effort & monthly cost (after scope cuts)

| Phase | Dev-days | Calendar (~4 productive days/week) |
|---|---|---|
| 0 Foundations (Postgres PR first) | 2 | 0.5 wk |
| 1 Curve launch + trading (devnet) | 32 | 8 wk |
| 2 Custom quotes | 12 (DBC) / 4 (LaunchLab USDC) | 3 wk / 1 wk |
| 3 `/revenue` | 4 | 1 wk |
| 4 Flywheel | 0 (stub) | — |
| 5 Growth surface | 14 | 3.5 wk |
| **Total** | **≈ 64–68** | **≈ 4 months** |

Add +20% on Phase 1 for alpha-SDK surprises.

| Cost item | Phase 1 | Steady state |
|---|---|---|
| Vercel Pro | $20 | $20 (+ modest usage) |
| Helius Developer | $49 | $49 (Business $499 only past ~10M credits/mo) |
| Neon Postgres | $0 | ~$20–40 |
| Upstash Redis | $0 | $0–10 (Phase 5) |
| Pinata | existing | existing |
| Jupiter Price / GeckoTerminal / Birdeye | $0 | $0–39 |
| AI Gateway moderation | ~$1–5 | ~$5–20 |
| Telegram | $0 | $0 |
| X API (optional) | — | $200 |
| **Total** | **≈ $70–80/mo** | **≈ $100–160/mo** (+$200 with X bot) |

On-chain: platform config ~0.01 SOL once; claims/harvests/sweeps a few thousand lamports each; dust thresholds keep it negligible.

---

## 10. Legal / compliance questions for a lawyer (not conclusions)

Structure: **US LLC operating entity, founder resident in Spain, EU users served, no US geo-block.** Timing decided: light review of Terms of Service + geo-blocking before Phase 1 mainnet; full review only if Phase 4 is ever revisited.

1. **US exposure through the LLC.** *Aguilar v. Baton Corp. (pump.fun)*, S.D.N.Y. 1:25-cv-00880 — unregistered-securities and (since Jan 2026) RICO claims against a fee-earning bonding-curve platform proceed as of an Aug-31-2026 order. The SEC staff's Feb-2025 meme-coin statement (not securities, with a dissent) does not cover fraud. Questions: does a non-custodial front-end earning per-trade fees look like an exchange/broker or an unregistered offering facilitator; does serving US users without a block change the answer; state money-transmitter rules given we never custody.
2. **MiCA (EU users served).** Is a non-custodial smart-contract front-end "operating a trading platform for crypto-assets" (a CASP service needing authorisation; transitional periods ended 2026-07-01 in most member states)? Do offeror/white-paper duties attach to tokens users create through us? Which entity would need authorisation and where.
3. **Spain (CNMV).** CNMV is the MiCA competent authority for crypto-asset services in Spain and enforces crypto advertising rules (Circular 1/2022): "Blast your coin", copy-a-coin, AI generation and referral rewards are promotional. Does the founder's residence pull the activity into Spanish jurisdiction even with a US entity?
4. **Flywheel (only if Phase 4 is built).** Platform buying/burning tokens listed on its own venue with fee revenue: manipulation, disclosure, endorsement, tax.
5. **Geo-blocking scope.** Decided: sanctioned countries only. Lawyer to confirm the list (OFAC comprehensive sanctions + EU restrictive measures) and whether IP-based blocking without wallet screening is adequate.
6. **Terms of Service & risk disclosure.** Must be accepted before first trade (currently a footer line). Non-custodial disclaimer, no-advice, token-not-endorsed, creator responsibilities, prohibited content, fee disclosure incl. creator share, dispute/arbitration and governing law for a US LLC with EU users (consumer-law limits on arbitration in the EU).
7. **Creator fee sharing & referrals** may make creators/referrers "promoters" receiving compensation: disclosure rules (FTC, ESMA/MiCA marketing communications, CNMV).
8. **AML/KYC.** Non-custodial platforms have avoided KYC so far; a CASP or broker characterisation would change that. Fee revenue in crypto: US tax reporting for the LLC, Spanish personal tax for the founder.
9. **Data & privacy (GDPR).** Wallet + country + trade history is personal data when linkable; retention (`webhook_events` 7 d, stats 90 d), privacy policy, US-entity data transfers.
10. **IP / impersonation.** "Copy Coins" and user-created tokens named after brands/people, now *tradable on our site*; takedown process.
11. **Third-party terms.** Raydium/Meteora platform integration terms, Helius/Pinata ToS.
12. **Tokenized securities** are out of scope; if ever reconsidered, the tokenized-stock questions from the first draft apply (SEC Jan-2026 staff statement, ESMA Sept-2026 risk report).

---

## 11. Decisions record (2026-09-13) and remaining questions

Decided:
- Fee (corrected 2026-09-13): trader pays **1.00%** total = 0.25% Raydium protocol (additive, fixed) + **0.50% platform + 0.25% creator**. Creator share on from day one. Both our parts are config-driven (`LAUNCHLAB_PLATFORM_FEE_BPS=50`, `LAUNCHLAB_CREATOR_FEE_BPS=25`); Raydium's 0.25% is charged on top of whatever those are set to.
- Wallets: capped hot keypairs (claimer, NFT-harvest; buyback only if Phase 4), hardware treasury, sweep every claim run, treasury address provided before mainnet.
- Graduation at 85 SOL. `/` = feed, `/create` = wizard, `/mint` = simple mint tool.
- Vercel Pro + Helius Developer before Phase 1 devnet completes.
- Phase 2 on Meteora DBC behind the provider interface; SOL + USDC first; **no tokenized securities**; no Raydium BD dependency.
- Legal: light ToS + geoblock review before Phase 1 mainnet; sanctioned countries only; no US block.
- Phase 3 = `/revenue` without a token; Phase 4 = optional token-free stub; no native token.
- Execution: Postgres migration PR first; then Phase 1 task by task on devnet; tests after each task; report after each task; mainnet checklist at the end; no mainnet keys/RPC in Phase 1.

Still open (none block Phase 1 devnet):
- DECISION-4/5: LP fee-rights split (100% ours vs. a "burned" share) and CPMM fee tier (0.25% default).
- DECISION-8: hold non-SOL quote fees or auto-swap (Phase 2).
- DECISION-17/18/20/21: X bot spend; own swap widget vs. Jupiter referral; post-graduation creator share; rewards payout currency (Phase 5).
- DECISION-19: Phase 2 via LaunchLab's existing USDC config (if live) or straight to DBC.
- Before mainnet: treasury address, mainnet Helius key, sanctioned-country list sign-off, ToS text.

---

## Appendix A — Env vars

```
DATABASE_URL                                   Neon (dev branch locally)
NEXT_PUBLIC_LAUNCHPAD_ENABLED                  feature flag for the curve path
LAUNCHLAB_PLATFORM_FEE_BPS=50                  platform share (0.50%)
LAUNCHLAB_CREATOR_FEE_BPS=25                   creator share (0.25%)
                                               # Raydium adds its own 0.25% protocol fee on top of these two → 1.00% total
LAUNCHLAB_GRADUATION_SOL=85
LAUNCHLAB_PLATFORM_ID_DEVNET / LAUNCHLAB_PLATFORM_ID_MAINNET      (mainnet: TODO(mainnet), unset)
LAUNCHLAB_CONFIG_ID_SOL_DEVNET / _MAINNET
CLAIMER_SECRET_KEY_DEVNET / _MAINNET           base58, = platformClaimFeeWallet
HARVEST_SECRET_KEY_DEVNET / _MAINNET           base58, = platformLockNftWallet
TREASURY_WALLET_DEVNET / _MAINNET              cold pubkey (mainnet provided by you)
CLAIMER_RESERVE_SOL=0.05, JOBS_PAUSED
RPC_DEVNET_SERVER / RPC_MAINNET_SERVER
HELIUS_API_KEY_DEVNET / _MAINNET, HELIUS_WEBHOOK_ID_DEVNET / _MAINNET, HELIUS_WEBHOOK_SECRET
CRON_SECRET, SESSION_SECRET
DBC_CONFIG_KEY_USDC_DEVNET / _MAINNET          (Phase 2)
UPSTASH_REDIS_REST_URL/TOKEN, TELEGRAM_BOT_TOKEN, TELEGRAM_CHANNEL_ID, X_API_*   (Phase 5)
```

## Appendix B — Files touched / created in Phase 1

```
lib/db/{schema,client}.ts, drizzle/                            P0-T2
lib/curve/{provider,launchlab,math,params}.ts                  P1-T2/3
lib/send.ts                                                    extracted from lib/pool.ts
lib/indexer/{helius-webhook,launchlab-parser,candles,rollups}.ts
lib/auth/siws.ts, lib/jobs/{lock,run}.ts
app/api/webhooks/helius/route.ts, app/api/jobs/*/route.ts
app/api/tokens/route.ts, app/api/tokens/[mint]/{state,trades,candles,holders}/route.ts
app/api/search/route.ts, app/api/auth/*
app/page.tsx → feed · app/create/page.tsx · app/mint/page.tsx · app/me/page.tsx
app/coin/[mint]/page.tsx → trading page (+ components/trade/*)
components/create/{create-form,launch-step,curve-launch-flow,mint-launch-flow,success-card}.tsx
components/feed/*, components/search/command-palette.tsx
scripts/launchlab/{create-platform,update-platform,show-platform,e2e-devnet}.ts
scripts/migrate-blob-to-postgres.ts, vercel.ts, vitest.config.ts
```
