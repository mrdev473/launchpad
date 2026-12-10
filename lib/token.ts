import {
  ComputeBudgetProgram,
  Connection,
  PublicKey,
  SystemProgram,
  Transaction,
  LAMPORTS_PER_SOL,
} from "@solana/web3.js";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  AuthorityType,
  ExtensionType,
  LENGTH_SIZE,
  TOKEN_2022_PROGRAM_ID,
  TYPE_SIZE,
  createAssociatedTokenAccountInstruction,
  createInitializeMetadataPointerInstruction,
  createInitializeMintInstruction,
  createMintToCheckedInstruction,
  createSetAuthorityInstruction,
  getAssociatedTokenAddressSync,
  getMintLen,
} from "@solana/spl-token";
import {
  createInitializeInstruction,
  createUpdateAuthorityInstruction,
  createUpdateFieldInstruction,
  pack,
  type TokenMetadata,
} from "@solana/spl-token-metadata";
import { priorityFee } from "./priority-fee";

export interface CreateTokenParams {
  /** Wallet that pays fees, receives the supply, and holds authorities. */
  payer: PublicKey;
  name: string;
  symbol: string;
  /** URI of the off-chain metadata JSON (image, description, socials). */
  uri: string;
  decimals: number;
  /** Human-readable supply, e.g. 1_000_000_000 for one billion tokens. */
  supply: bigint;
  /** Permanently give up the ability to mint more tokens. */
  revokeMintAuthority: boolean;
  /** Never allow freezing holder accounts (freeze authority is never set). */
  revokeFreezeAuthority: boolean;
  /** Make the on-chain metadata immutable (revoke the update authority). */
  revokeUpdateAuthority: boolean;
  /** Extra on-chain metadata fields, e.g. description / website / twitter. */
  additionalMetadata?: [string, string][];
  /** Optional platform fee, paid in the same transaction. */
  fee?: { recipient: PublicKey; sol: number };
}

export interface CreateTokenResult {
  /** 100% unsigned transaction — only the payer wallet signs (no extra keypair). */
  transaction: Transaction;
  mint: PublicKey;
  tokenAccount: PublicKey;
}

/**
 * Reserve ~270 bytes under Solana's 1,232-byte packet limit so wallets like
 * Phantom can inject Lighthouse security guard instructions before signing.
 */
const TX_SIZE_LIMIT = 960;

/**
 * Generates a unique <=32-byte ASCII seed for SystemProgram.createAccountWithSeed.
 * Works identically in browser and Node 20+.
 */
function randomMintSeed(): string {
  const bytes = new Uint8Array(11);
  globalThis.crypto.getRandomValues(bytes);
  let hex = "";
  for (const b of bytes) hex += b.toString(16).padStart(2, "0");
  return `cb${hex}`; // 24 ASCII bytes (<= 32-byte Solana seed limit)
}

/**
 * Builds a single, 100% unsigned transaction that creates a Token-2022 mint
 * via `SystemProgram.createAccountWithSeed` (so the user's wallet is the sole
 * signer — no partialSign needed, full Phantom Lighthouse compatibility),
 * mints the full supply to the payer, and optionally revokes authorities.
 */
export async function buildCreateTokenTransaction(
  connection: Connection,
  params: CreateTokenParams
): Promise<CreateTokenResult> {
  // Keep a fixed seed across size-trimming attempts so the derived mint stays
  // stable within one build call.
  const seed = randomMintSeed();

  let current = params;
  for (let attempt = 0; attempt < 8; attempt++) {
    const result = await buildOnce(connection, current, seed);
    const overflow =
      measureSize(result.transaction, params.payer) - TX_SIZE_LIMIT;
    if (overflow <= 0) return result;
    const meta = current.additionalMetadata ?? [];
    if (meta.length === 0) return result;
    const idx = meta.findIndex(([k]) => k === "description");
    if (idx >= 0 && meta[idx][1]) {
      const desc = meta[idx][1];
      const keep = Math.max(0, desc.length - overflow - 4);
      const trimmed = keep > 0 ? `${desc.slice(0, keep).trimEnd()}…` : "";
      const next = [...meta];
      if (trimmed) next[idx] = ["description", trimmed];
      else next.splice(idx, 1);
      current = { ...current, additionalMetadata: next };
    } else {
      // Description is already gone; drop optional on-chain social entries one
      // by one (they remain in the off-chain metadata JSON).
      current = { ...current, additionalMetadata: meta.slice(0, -1) };
    }
  }
  return buildOnce(connection, current, seed);
}

/** Serialized size with the single payer signature. */
function measureSize(tx: Transaction, payer: PublicKey): number {
  const { feePayer, recentBlockhash } = tx;
  tx.feePayer = feePayer ?? payer;
  tx.recentBlockhash = recentBlockhash ?? "11111111111111111111111111111111";
  try {
    // 1 byte signature count + 1 × 64-byte payer signature + the message.
    return 1 + 64 + tx.serializeMessage().length;
  } finally {
    tx.feePayer = feePayer;
    tx.recentBlockhash = recentBlockhash;
  }
}

async function buildOnce(
  connection: Connection,
  params: CreateTokenParams,
  seed: string
): Promise<CreateTokenResult> {
  const {
    payer,
    name,
    symbol,
    uri,
    decimals,
    supply,
    revokeMintAuthority,
    revokeFreezeAuthority,
    revokeUpdateAuthority,
    additionalMetadata = [],
    fee,
  } = params;

  // Deterministic mint address derived from (payer, seed, TOKEN_2022_PROGRAM_ID):
  // payer is the ONLY signer required for createAccountWithSeed.
  const mint = await PublicKey.createWithSeed(
    payer,
    seed,
    TOKEN_2022_PROGRAM_ID
  );

  const metadata: TokenMetadata = {
    mint,
    name,
    symbol,
    uri,
    additionalMetadata,
  };

  const mintLen = getMintLen([ExtensionType.MetadataPointer]);
  let accountLen = mintLen + TYPE_SIZE + LENGTH_SIZE + pack(metadata).length;
  // Token-2022 pads any extended account that would be exactly 355 bytes
  // (legacy Multisig::LEN) by 2 bytes to keep account types unambiguous, so
  // rent must be funded for the padded size or the transaction fails.
  if (accountLen === 355) accountLen += 2;
  const lamports =
    await connection.getMinimumBalanceForRentExemption(accountLen);

  const tokenAccount = getAssociatedTokenAddressSync(
    mint,
    payer,
    false,
    TOKEN_2022_PROGRAM_ID,
    ASSOCIATED_TOKEN_PROGRAM_ID
  );

  const tx = new Transaction();

  // Priority fee + generous 200k CU ceiling so wallets like Phantom have plenty
  // of compute headroom to append Lighthouse guard instructions (~45k CU used
  // by the launch itself).
  const budget = await priorityFee(connection, 200_000);
  tx.add(
    ComputeBudgetProgram.setComputeUnitLimit({ units: budget.units }),
    ComputeBudgetProgram.setComputeUnitPrice({
      microLamports: budget.microLamports,
    })
  );

  tx.add(
    SystemProgram.createAccountWithSeed({
      fromPubkey: payer,
      basePubkey: payer,
      seed,
      newAccountPubkey: mint,
      space: mintLen,
      lamports,
      programId: TOKEN_2022_PROGRAM_ID,
    }),
    // The metadata pointer points at the mint itself: metadata lives on-chain
    // inside the mint account, no external metadata program involved.
    createInitializeMetadataPointerInstruction(
      mint,
      payer,
      mint,
      TOKEN_2022_PROGRAM_ID
    ),
    createInitializeMintInstruction(
      mint,
      decimals,
      payer,
      revokeFreezeAuthority ? null : payer,
      TOKEN_2022_PROGRAM_ID
    ),
    createInitializeInstruction({
      programId: TOKEN_2022_PROGRAM_ID,
      mint,
      metadata: mint,
      name,
      symbol,
      uri,
      mintAuthority: payer,
      updateAuthority: payer,
    })
  );

  for (const [field, value] of additionalMetadata) {
    tx.add(
      createUpdateFieldInstruction({
        programId: TOKEN_2022_PROGRAM_ID,
        metadata: mint,
        updateAuthority: payer,
        field,
        value,
      })
    );
  }

  // Must come after every UpdateField — those instructions need the authority.
  if (revokeUpdateAuthority) {
    tx.add(
      createUpdateAuthorityInstruction({
        programId: TOKEN_2022_PROGRAM_ID,
        metadata: mint,
        oldAuthority: payer,
        newAuthority: null,
      })
    );
  }

  tx.add(
    createAssociatedTokenAccountInstruction(
      payer,
      tokenAccount,
      payer,
      mint,
      TOKEN_2022_PROGRAM_ID,
      ASSOCIATED_TOKEN_PROGRAM_ID
    ),
    createMintToCheckedInstruction(
      mint,
      tokenAccount,
      payer,
      supply * 10n ** BigInt(decimals),
      decimals,
      [],
      TOKEN_2022_PROGRAM_ID
    )
  );

  if (revokeMintAuthority) {
    tx.add(
      createSetAuthorityInstruction(
        mint,
        payer,
        AuthorityType.MintTokens,
        null,
        [],
        TOKEN_2022_PROGRAM_ID
      )
    );
  }

  if (fee && fee.sol > 0) {
    tx.add(
      SystemProgram.transfer({
        fromPubkey: payer,
        toPubkey: fee.recipient,
        lamports: Math.round(fee.sol * LAMPORTS_PER_SOL),
      })
    );
  }

  return { transaction: tx, mint, tokenAccount };
}
