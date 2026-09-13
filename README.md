# CoinBlast (coinblast.fun) — Solana meme coin creator

A non-custodial website for creating tokens on Solana. Users connect their own
wallet (Phantom, Solflare, Backpack, …), fill in name / ticker / logo / supply,
and sign **one transaction** that:

1. Creates a Token-2022 mint with on-chain metadata (name, symbol, metadata URI
   — no separate Metaplex program involved)
2. Mints the full supply to the creator's wallet
3. Revokes the mint authority and never sets a freeze authority (both optional
   toggles, on by default — this is what makes rug-check screeners mark a coin
   as safe)
4. Optionally transfers a platform fee to your wallet

The site never holds keys or funds; users pay their own network rent
(~0.02 SOL).

## Run locally

```bash
npm install
npm run dev
```

Open http://localhost:3000, switch to **Devnet** in the header, connect a
wallet, and use the built-in airdrop link for free test SOL.

## Environment variables

See `.env.example`. Everything is optional for devnet testing. For a real
mainnet deployment you want:

- `NEXT_PUBLIC_RPC_MAINNET` — a dedicated RPC (free tier at
  [helius.dev](https://helius.dev) or [quicknode.com](https://quicknode.com));
  the public endpoint rate-limits hard.
- `PINATA_JWT` — free API key (JWT) from [pinata.cloud](https://pinata.cloud);
  pins logos & metadata permanently to IPFS, which is the production-grade
  choice for token metadata. Optional `PINATA_GATEWAY` for a dedicated
  gateway domain. Falls back to Vercel Blob, then local disk.
- `DATABASE_URL` / `DATABASE_URL_UNPOOLED` — Postgres (Neon via the Vercel
  Marketplace, `vercel integration add neon`). Holds the launch registry, AI
  credits and bug reports. Required. Locally: `vercel env pull .env.local`.
- `BLOB_READ_WRITE_TOKEN` — fallback upload storage, created automatically
  when you add a **Blob store** to the Vercel project (Storage tab). Also
  still holds the best-effort visitor stats.
- `NEXT_PUBLIC_FEE_WALLET` + `NEXT_PUBLIC_FEE_SOL` — set these to charge a
  service fee (e.g. `0.05`) inside the creation transaction. Empty = free.

## Testing without a browser wallet

`scripts/create-token-devnet.ts` runs the exact transaction the site builds,
headlessly, and verifies the resulting mint on-chain (metadata, supply,
revoked authorities):

```bash
# against devnet (needs faucet SOL; the script airdrops automatically)
npx tsx scripts/create-token-devnet.ts

# against a local validator (no faucet limits)
solana-test-validator --reset --quiet &
NEXT_PUBLIC_RPC_DEVNET=http://127.0.0.1:8899 npx tsx scripts/create-token-devnet.ts
```

## Liquidity pools (Raydium)

The `/liquidity` page creates a Raydium **CPMM** pool (token/SOL) so a coin
becomes tradable — one signature, non-custodial, Token-2022 compatible, no
OpenBook market needed. Costs: 0.15 SOL Raydium protocol fee + ~0.02 SOL rent
+ the configurable service fee (`NEXT_PUBLIC_POOL_FEE_SOL`, default 0.1).
`scripts/create-pool-devnet.ts` verifies the full flow headlessly (works
against a local validator with the CPMM program cloned from devnet:
`solana-test-validator --reset --url https://api.devnet.solana.com \
  --clone-upgradeable-program DRaycpLY18LhpbydsBWbVJtxpNv9oXPgjRSfpF2bWpYb \
  --clone 3oE58BKVt8KuYkGxx8zBojugnymWmBiyafWgMrnb6eYy \
  --clone 5MxLgy9oPdTC3YgkiePHqr3EoCRD9uLVYRQS2ANAs7wy`).

> **Important:** the public Solana mainnet RPC (`api.mainnet-beta.solana.com`)
> returns 403 to browser requests. The site does not work on mainnet without
> your own `NEXT_PUBLIC_RPC_MAINNET` endpoint (free key at helius.dev).

## Database

Neon project `neon-sky-canvas` (Vercel Marketplace, Neon ID `muddy-tree-90081897`),
two branches:

| Neon branch   | Used by                                             | Vercel env vars                       |
|---------------|-----------------------------------------------------|---------------------------------------|
| `main`        | **Production** and **Preview** deployments          | set by the Neon integration           |
| `development` | local `npm run dev`, devnet work, Phase 1 launchpad | Vercel **Development** env (manual)   |

`vercel env pull .env.local` therefore gives you the `development` branch.

Note: `DATABASE_URL` and `DATABASE_URL_UNPOOLED` are **plain Vercel env vars
now, no longer integration-managed** (the Marketplace integration cannot map
environments to branches, so they were re-created by hand on 2026-09-13).
Consequences: "Rotate secrets" in the Vercel Neon store will *not* update them,
and if either branch is recreated, update the vars with
`vercel env add DATABASE_URL <production|preview|development>`. Never point
local work at `main`: it holds production data.

Schema lives in `lib/db/schema.ts` (Drizzle). Change it, then:

```bash
npm run db:generate   # writes a new SQL migration into drizzle/
npm run db:migrate    # applies pending migrations (uses the unpooled URL)
```

`scripts/migrate-blob-to-postgres.ts` (`npm run db:migrate-blob`) copied the
pre-September-2026 Blob JSON documents into Postgres; it is idempotent and only
needed once.

## Tests

```bash
npm test   # Vitest, tests/**
```

## Deploy

```bash
npx vercel deploy        # preview
npx vercel deploy --prod # production
```

Then add a Blob store in the Vercel dashboard (Storage → Create → Blob) and
set the env vars above.

## Architecture notes

- `lib/token.ts` — builds the single creation transaction (Token-2022 +
  metadata extension). Includes handling for the 355-byte Multisig-length
  padding edge case in rent calculation.
- `app/api/upload/route.ts` — logo/metadata uploads: Pinata, then Vercel
  Blob, then local disk (served by `app/uploads/[name]/route.ts`).
- `lib/db/` — Postgres client (node-postgres pool, lazily created so builds
  never need a database) and Drizzle schema. `lib/launches.ts`,
  `lib/credits.ts` and `lib/reports.ts` are the data-access modules.
- `components/token-creator.tsx` — form, live preview, creation flow, success
  screen.
- Liquidity pools are deliberately out of scope; the success screen links to
  Raydium's pool creation for that.
