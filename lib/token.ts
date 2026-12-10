import {
  ComputeBudgetProgram,
  Connection,
  Keypair,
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
  transaction: Transaction;
  mintKeypair: Keypair;
  mint: PublicKey;
  tokenAccount: PublicKey;
}

/**
 * Builds a single transaction that creates a Token-2022 mint with on-chain
 * metadata, mints the full supply to the payer, and optionally revokes the
 * mint authority. The caller signs with the payer wallet plus mintKeypair.
 */
export async function buildCreateTokenTransaction(
  connection: Connection,
  params: CreateTokenParams
): Promise<CreateTokenResult> {
  // Solana caps a transaction at 1232 bytes, and the on-chain metadata copy
  // of a long description can exceed it. The full description always lives
  // in the off-chain metadata JSON (what wallets and DexScreener read), so
  // shorten only the on-chain copy until the transaction fits.
  let current = params;
  for (let attempt = 0; attempt < 8; attempt++) {
    const result = await buildOnce(connection, current);
    const overflow = measureSize(result.transaction, params.payer) - TX_SIZE_LIMIT;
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
  return buildOnce(connection, current);
}

const TX_SIZE_LIMIT = 1232;

/** Serialized size with both signatures (payer + mint keypair). */
function measureSize(tx: Transaction, payer: PublicKey): number {
  const { feePayer, recentBlockhash } = tx;
  tx.feePayer = feePayer ?? payer;
  tx.recentBlockhash = recentBlockhash ?? "11111111111111111111111111111111";
  try {
    // 1 byte signature count + 2 × 64-byte signatures + the message.
    return 1 + 2 * 64 + tx.serializeMessage().length;
  } finally {
    tx.feePayer = feePayer;
    tx.recentBlockhash = recentBlockhash;
  }
}

async function buildOnce(
  connection: Connection,
  params: CreateTokenParams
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

  const mintKeypair = Keypair.generate();
  const mint = mintKeypair.publicKey;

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
  const lamports = await connection.getMinimumBalanceForRentExemption(accountLen);

  const tokenAccount = getAssociatedTokenAddressSync(
    mint,
    payer,
    false,
    TOKEN_2022_PROGRAM_ID,
    ASSOCIATED_TOKEN_PROGRAM_ID
  );

  const tx = new Transaction();

  // Priority fee so the launch lands even when Solana is congested.
  // ~45k CU used by a full launch (metadata + all revokes + fee).
  const budget = await priorityFee(connection, 100_000);
  tx.add(
    ComputeBudgetProgram.setComputeUnitLimit({ units: budget.units }),
    ComputeBudgetProgram.setComputeUnitPrice({
      microLamports: budget.microLamports,
    })
  );

  tx.add(
    SystemProgram.createAccount({
      fromPubkey: payer,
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

  return { transaction: tx, mintKeypair, mint, tokenAccount };
}
