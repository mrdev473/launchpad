"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import { createCpmmPool, RAYDIUM_POOL_FEE_SOL } from "@/lib/pool";
import { clearDraft, loadDraft, saveDraft } from "@/lib/draft";
import { explorerUrl } from "@/lib/network";
import { useNetwork } from "./solana-providers";
import type { Launch } from "@/app/api/launches/route";

const FEE_WALLET = process.env.NEXT_PUBLIC_FEE_WALLET;
/** Our service fee for pool creation, on top of Raydium's 0.15 SOL. */
const POOL_FEE_SOL = Number(process.env.NEXT_PUBLIC_POOL_FEE_SOL ?? 0.1);
/** Rough rent for the pool's on-chain accounts. */
const POOL_RENT_SOL = 0.02;
/** SOL the user should keep aside for fees + rent when pairing. */
const SOL_BUFFER = RAYDIUM_POOL_FEE_SOL + POOL_FEE_SOL + POOL_RENT_SOL + 0.01;

type Phase =
  | { step: "idle" }
  | { step: "building" }
  | { step: "signing" }
  | { step: "confirming" }
  | { step: "done"; poolId: string; txId: string }
  | { step: "error"; message: string };

const DRAFT_KEY = "launchpad:pool-draft:v1";

interface PoolDraft {
  mint: string;
  tokenAmount: string;
  solAmount: string;
}

/** Parse a human amount ("1,000,000.5") into raw units without float loss. */
function parseAmount(ui: string, decimals: number): bigint | null {
  const clean = ui.replace(/,/g, "").trim();
  if (!/^\d*\.?\d*$/.test(clean) || clean === "" || clean === ".") return null;
  const [whole, frac = ""] = clean.split(".");
  const fracPadded = frac.slice(0, decimals).padEnd(decimals, "0");
  try {
    return BigInt(whole || "0") * 10n ** BigInt(decimals) + BigInt(fracPadded);
  } catch {
    return null;
  }
}

export function PoolCreator() {
  const { connection } = useConnection();
  const { publicKey, signAllTransactions, connected } = useWallet();
  const { setVisible: openWalletModal } = useWalletModal();
  const { network } = useNetwork();
  const searchParams = useSearchParams();

  const [launches, setLaunches] = useState<Launch[]>([]);
  const [mintInput, setMintInput] = useState(searchParams.get("mint") ?? "");
  const [decimals, setDecimals] = useState<number | null>(null);
  const [tokenBalance, setTokenBalance] = useState<string | null>(null);
  const [solBalance, setSolBalance] = useState<number | null>(null);
  const [tokenAmount, setTokenAmount] = useState("");
  const [solAmount, setSolAmount] = useState("");
  const [phase, setPhase] = useState<Phase>({ step: "idle" });

  const draftRestored = useRef(false);

  // Restore any saved draft once on mount. An explicit ?mint= in the URL
  // (e.g. arriving from the launch success screen) wins over the draft.
  useEffect(() => {
    const draft = loadDraft<PoolDraft>(DRAFT_KEY);
    if (draft) {
      if (draft.mint && !searchParams.get("mint")) setMintInput(draft.mint);
      if (draft.tokenAmount) setTokenAmount(draft.tokenAmount);
      if (draft.solAmount) setSolAmount(draft.solAmount);
    }
    draftRestored.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Persist the draft (debounced) so a refresh doesn't wipe the form.
  useEffect(() => {
    if (!draftRestored.current) return;
    if (phase.step === "done") {
      clearDraft(DRAFT_KEY);
      return;
    }
    const t = setTimeout(() => {
      saveDraft(DRAFT_KEY, {
        mint: mintInput,
        tokenAmount,
        solAmount,
      } satisfies PoolDraft);
    }, 300);
    return () => clearTimeout(t);
  }, [mintInput, tokenAmount, solAmount, phase.step]);

  const mintValid = useMemo(() => {
    try {
      new PublicKey(mintInput.trim());
      return true;
    } catch {
      return false;
    }
  }, [mintInput]);

  const selectedLaunch = launches.find((l) => l.mint === mintInput.trim());

  // Personal launches for the token picker.
  useEffect(() => {
    if (!publicKey) {
      setLaunches([]);
      return;
    }
    fetch(`/api/launches?creator=${publicKey.toBase58()}`)
      .then((r) => r.json())
      .then((d) => setLaunches(d.launches ?? []))
      .catch(() => {});
  }, [publicKey]);

  const [rpcBlocked, setRpcBlocked] = useState(false);

  // Mint decimals + balances.
  useEffect(() => {
    setDecimals(null);
    setTokenBalance(null);
    setRpcBlocked(false);
    if (!mintValid || !publicKey) return;
    let cancelled = false;
    (async () => {
      try {
        const { getMint, getAssociatedTokenAddressSync, TOKEN_2022_PROGRAM_ID } =
          await import("@solana/spl-token");
        const mintKey = new PublicKey(mintInput.trim());
        const mintInfo = await getMint(
          connection,
          mintKey,
          "confirmed",
          TOKEN_2022_PROGRAM_ID
        );
        if (cancelled) return;
        setDecimals(mintInfo.decimals);
        const ata = getAssociatedTokenAddressSync(
          mintKey,
          publicKey,
          false,
          TOKEN_2022_PROGRAM_ID
        );
        const bal = await connection
          .getTokenAccountBalance(ata, "confirmed")
          .catch(() => null);
        if (!cancelled) setTokenBalance(bal?.value.uiAmountString ?? "0");
      } catch (e) {
        if (!cancelled) {
          setDecimals(null);
          // The public mainnet RPC 403s browser requests — surface that
          // instead of pretending the token doesn't exist.
          setRpcBlocked(/403|failed to fetch|forbidden/i.test(String(e)));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [mintInput, mintValid, publicKey, connection]);

  useEffect(() => {
    if (!publicKey) {
      setSolBalance(null);
      return;
    }
    connection
      .getBalance(publicKey)
      .then((b) => setSolBalance(b / LAMPORTS_PER_SOL))
      .catch(() => {});
  }, [publicKey, connection]);

  const tokenRaw =
    decimals !== null ? parseAmount(tokenAmount, decimals) : null;
  const solRaw = parseAmount(solAmount, 9);

  const feeTotal = FEE_WALLET ? POOL_FEE_SOL : POOL_FEE_SOL; // displayed either way
  const costTotal = RAYDIUM_POOL_FEE_SOL + POOL_RENT_SOL + feeTotal;

  const validationError = useMemo(() => {
    if (!mintValid) return "Pick or paste a token mint address";
    if (decimals === null)
      return rpcBlocked
        ? "RPC unavailable — the site needs its own RPC key (see README)"
        : "Token not found (is it a Token-2022 mint?)";
    if (!tokenRaw || tokenRaw <= 0n) return "Enter a token amount";
    if (
      tokenBalance !== null &&
      parseAmount(tokenBalance, decimals) !== null &&
      tokenRaw > parseAmount(tokenBalance, decimals)!
    )
      return "Token amount exceeds your balance";
    if (!solRaw || solRaw <= 0n) return "Enter the SOL to pair";
    if (
      solBalance !== null &&
      Number(solAmount) > Math.max(0, solBalance - SOL_BUFFER)
    )
      return `Leave ~${SOL_BUFFER.toFixed(2)} SOL for fees & rent`;
    return null;
  }, [
    mintValid,
    decimals,
    tokenRaw,
    tokenBalance,
    solRaw,
    solAmount,
    solBalance,
    rpcBlocked,
  ]);

  const price =
    tokenRaw && solRaw && tokenRaw > 0n && Number(tokenAmount) > 0
      ? Number(solAmount) / Number(tokenAmount.replace(/,/g, ""))
      : null;

  const busy =
    phase.step === "building" ||
    phase.step === "signing" ||
    phase.step === "confirming";

  const createPool = useCallback(async () => {
    if (
      !publicKey ||
      !signAllTransactions ||
      validationError ||
      decimals === null ||
      !tokenRaw ||
      !solRaw
    )
      return;
    try {
      setPhase({ step: "building" });
      const result = await createCpmmPool({
        connection,
        owner: publicKey,
        signAllTransactions: async (txs) => {
          setPhase({ step: "signing" });
          const signed = await signAllTransactions(txs);
          setPhase({ step: "confirming" });
          return signed;
        },
        network,
        mint: mintInput.trim(),
        mintDecimals: decimals,
        tokenAmount: tokenRaw,
        solAmount: solRaw,
        fee:
          FEE_WALLET && POOL_FEE_SOL > 0
            ? { recipient: new PublicKey(FEE_WALLET), sol: POOL_FEE_SOL }
            : undefined,
      });
      setPhase({ step: "done", poolId: result.poolId, txId: result.txId });
      const confetti = (await import("canvas-confetti")).default;
      confetti({ particleCount: 160, spread: 75, origin: { y: 0.6 } });
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      setPhase({
        step: "error",
        message: /reject|cancel|declin/i.test(message)
          ? "You declined the transaction in your wallet."
          : message,
      });
    }
  }, [
    publicKey,
    signAllTransactions,
    validationError,
    decimals,
    tokenRaw,
    solRaw,
    connection,
    network,
    mintInput,
  ]);

  if (phase.step === "done") {
    return (
      <div className="rounded-2xl border border-accent/20 bg-gradient-to-b from-[#0d110e] to-[#090b0a] p-8 text-center shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_24px_60px_-24px_rgba(0,0,0,0.9)]">
        <div className="mx-auto grid size-16 place-items-center rounded-full bg-accent/15 text-3xl ring-1 ring-accent/40">
          💧
        </div>
        <h2 className="mt-4 text-2xl font-bold">
          Your pool is live{selectedLaunch ? ` — $${selectedLaunch.symbol}` : ""}!
        </h2>
        <p className="mt-1 text-sm text-zinc-400">
          Anyone can now trade your coin on Raydium.
        </p>
        <p className="mt-4 truncate rounded-lg border border-white/10 bg-black/40 px-4 py-3 font-mono text-xs text-zinc-300">
          {phase.poolId}
        </p>
        <div className="mt-4 flex flex-wrap justify-center gap-3 text-sm">
          <a
            className="btn-primary px-5 py-2 text-sm"
            href={`https://raydium.io/swap/?inputMint=sol&outputMint=${mintInput.trim()}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            Trade on Raydium ↗
          </a>
          <a
            className="btn-secondary px-5 py-2 text-sm"
            href={`https://dexscreener.com/solana/${phase.poolId}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            DexScreener ↗
          </a>
          <a
            className="btn-secondary px-5 py-2 text-sm"
            href={explorerUrl(`tx/${phase.txId}`, network)}
            target="_blank"
            rel="noopener noreferrer"
          >
            Transaction ↗
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-white/[0.08] bg-gradient-to-b from-[#0d110e] to-[#090b0a] p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_24px_60px_-24px_rgba(0,0,0,0.9)] sm:p-6">
      <div className="grid gap-5">
        {/* Token picker */}
        <div className="grid gap-2">
          <span className="text-sm font-medium text-zinc-300">
            Which coin gets the pool?
          </span>
          {launches.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {launches.map((l) => (
                <button
                  key={l.mint}
                  type="button"
                  onClick={() => setMintInput(l.mint)}
                  className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm transition-colors ${
                    mintInput.trim() === l.mint
                      ? "border-accent/60 bg-accent/10 text-zinc-100"
                      : "border-white/10 bg-white/[0.03] text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={l.image}
                    alt=""
                    className="size-5 rounded-full object-cover"
                  />
                  <span className="font-mono font-bold">${l.symbol}</span>
                </button>
              ))}
            </div>
          )}
          <input
            className={inputCls + " font-mono"}
            placeholder={
              launches.length
                ? "…or paste a mint address"
                : "Paste your token's mint address"
            }
            value={mintInput}
            onChange={(e) => setMintInput(e.target.value)}
          />
          {mintValid && decimals !== null && (
            <p className="text-xs text-zinc-500">
              Token found · {decimals} decimals · your balance:{" "}
              <span className="font-mono text-zinc-300">
                {tokenBalance ?? "0"}
              </span>
            </p>
          )}
        </div>

        {/* Amounts */}
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="grid gap-1.5">
            <span className="flex items-baseline justify-between text-sm font-medium text-zinc-300">
              Tokens to deposit
              {tokenBalance && (
                <button
                  type="button"
                  onClick={() => setTokenAmount(tokenBalance)}
                  className="text-xs text-accent hover:brightness-110"
                >
                  Max
                </button>
              )}
            </span>
            <input
              className={inputCls}
              inputMode="decimal"
              placeholder="800,000,000"
              value={tokenAmount}
              onChange={(e) => setTokenAmount(e.target.value)}
            />
          </label>
          <label className="grid gap-1.5">
            <span className="flex items-baseline justify-between text-sm font-medium text-zinc-300">
              SOL to pair
              {solBalance !== null && (
                <span className="text-xs text-zinc-600">
                  balance:{" "}
                  <span className="font-mono">{solBalance.toFixed(3)}</span>
                </span>
              )}
            </span>
            <input
              className={inputCls}
              inputMode="decimal"
              placeholder="1.0"
              value={solAmount}
              onChange={(e) => setSolAmount(e.target.value)}
            />
          </label>
        </div>

        {price !== null && price > 0 && (
          <p className="rounded-lg border border-white/10 bg-white/[0.02] px-4 py-2.5 text-xs text-zinc-400">
            Launch price: 1 token ≈{" "}
            <span className="font-mono text-zinc-200">
              {price.toExponential(2)}
            </span>{" "}
            SOL — this ratio sets where trading starts.
          </p>
        )}

        {/* Cost breakdown */}
        <dl className="grid gap-1.5 rounded-lg border border-white/10 bg-white/[0.02] p-4 text-sm">
          <div className="flex justify-between">
            <dt className="text-zinc-500">Raydium pool fee</dt>
            <dd className="font-mono font-medium">{RAYDIUM_POOL_FEE_SOL} SOL</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-zinc-500">Network rent &amp; fees</dt>
            <dd className="font-mono font-medium">~{POOL_RENT_SOL} SOL</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-zinc-500">Service fee</dt>
            <dd className="font-mono font-medium text-pos">
              {POOL_FEE_SOL} SOL
            </dd>
          </div>
          <div className="mt-1 flex justify-between border-t border-white/10 pt-2">
            <dt className="text-zinc-400">Total (plus your paired SOL)</dt>
            <dd className="font-mono font-bold">~{costTotal.toFixed(2)} SOL</dd>
          </div>
        </dl>

        {phase.step === "error" && (
          <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
            {phase.message}
          </p>
        )}

        {connected ? (
          <button
            type="button"
            disabled={!!validationError || busy}
            onClick={createPool}
            className="btn-primary h-11 text-sm"
          >
            {phase.step === "building"
              ? "Building pool transaction…"
              : phase.step === "signing"
                ? "Approve in your wallet…"
                : phase.step === "confirming"
                  ? "Confirming on Solana…"
                  : (validationError ?? "Create pool 💧")}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => openWalletModal(true)}
            className="btn-primary h-11 text-sm"
          >
            Connect wallet
          </button>
        )}

        <p className="text-center text-xs text-zinc-600">
          You receive LP tokens representing your share of the pool. Signed in
          your own wallet — we never touch your funds.
        </p>
      </div>
    </div>
  );
}

const inputCls = "field-input";
