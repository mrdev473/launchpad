"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { useConnectWallet } from "@/components/mobile-wallet-button";
import { LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import { createCpmmPool, RAYDIUM_POOL_FEE_SOL } from "@/lib/pool";
import { formatRaw, parseAmount } from "@/lib/amount";
import { clearDraft, loadDraft, saveDraft } from "@/lib/draft";
import { explorerUrl } from "@/lib/network";
import { useNetwork } from "./solana-providers";
import { usePickerTokens } from "./use-picker-tokens";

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

const DRAFT_KEY = "coinblast:pool-draft:v1";

interface PoolDraft {
  mint: string;
  tokenAmount: string;
  solAmount: string;
}

interface PoolCreatorProps {
  onPoolCreated?: (info: { mint: string; poolId: string; txId: string }) => void;
  onOpenWithdraw?: (mint: string) => void;
}

export function PoolCreator({
  onPoolCreated,
  onOpenWithdraw,
}: PoolCreatorProps = {}) {
  const { connection } = useConnection();
  const { publicKey, sendTransaction, connected } = useWallet();
  const { setVisible: openWalletModal } = useConnectWallet();
  const { network } = useNetwork();
  const searchParams = useSearchParams();

  const launches = usePickerTokens();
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
    let cancelled = false;
    Promise.resolve().then(() => {
      if (cancelled) return;
      const draft = loadDraft<PoolDraft>(DRAFT_KEY);
      if (draft) {
        if (draft.mint && !searchParams.get("mint")) setMintInput(draft.mint);
        if (draft.tokenAmount) setTokenAmount(draft.tokenAmount);
        if (draft.solAmount) setSolAmount(draft.solAmount);
      }
      draftRestored.current = true;
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Persist the draft (debounced) so a refresh doesn't wipe the form.
  useEffect(() => {
    if (!draftRestored.current) return;
    if (phase.step === "done") {
      clearDraft(DRAFT_KEY);
      return;
    }
    // Never overwrite a stored draft with a pristine, untouched form.
    if (!mintInput && !tokenAmount && !solAmount) return;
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

  const [mintStatus, setMintStatus] = useState<
    "idle" | "loading" | "found" | "notfound" | "rpc-blocked"
  >("idle");

  // Mint decimals + balances.
  useEffect(() => {
    let cancelled = false;
    if (!mintValid || !publicKey) {
      Promise.resolve().then(() => {
        if (cancelled) return;
        setDecimals(null);
        setTokenBalance(null);
        setMintStatus("idle");
      });
      return () => {
        cancelled = true;
      };
    }
    (async () => {
      await Promise.resolve();
      if (cancelled) return;
      setDecimals(null);
      setTokenBalance(null);
      setMintStatus("loading");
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
        setMintStatus("found");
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
          setMintStatus(
            /403|failed to fetch|forbidden/i.test(String(e))
              ? "rpc-blocked"
              : "notfound"
          );
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [mintInput, mintValid, publicKey, connection]);

  useEffect(() => {
    let cancelled = false;
    if (!publicKey) {
      Promise.resolve().then(() => {
        if (!cancelled) setSolBalance(null);
      });
      return () => {
        cancelled = true;
      };
    }
    connection
      .getBalance(publicKey)
      .then((b) => {
        if (!cancelled) setSolBalance(b / LAMPORTS_PER_SOL);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [publicKey, connection]);

  const tokenRaw =
    decimals !== null ? parseAmount(tokenAmount, decimals) : null;
  const solRaw = parseAmount(solAmount, 9);

  const feeTotal = POOL_FEE_SOL;
  const costTotal = RAYDIUM_POOL_FEE_SOL + POOL_RENT_SOL + feeTotal;
  const cleanSolNum = Number(solAmount.replace(/,/g, "").trim());
  const cleanTokenNum = Number(tokenAmount.replace(/,/g, "").trim());
  const pairedSol =
    Number.isFinite(cleanSolNum) && cleanSolNum > 0 ? cleanSolNum : 0;

  const validationError = useMemo(() => {
    if (!mintValid) return "Pick or paste a token mint address";
    if (mintStatus === "loading") return "Checking token on-chain…";
    if (decimals === null)
      return mintStatus === "rpc-blocked"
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
      pairedSol > Math.max(0, solBalance - SOL_BUFFER)
    )
      return `Leave ~${SOL_BUFFER.toFixed(2)} SOL for fees & rent`;
    return null;
  }, [
    mintValid,
    mintStatus,
    decimals,
    tokenRaw,
    tokenBalance,
    solRaw,
    pairedSol,
    solBalance,
  ]);

  const price =
    tokenRaw &&
    solRaw &&
    tokenRaw > 0n &&
    Number.isFinite(cleanTokenNum) &&
    cleanTokenNum > 0 &&
    pairedSol > 0
      ? pairedSol / cleanTokenNum
      : null;

  const busy =
    phase.step === "building" ||
    phase.step === "signing" ||
    phase.step === "confirming";

  // Quick-amount helpers ("Half" / "90%" / "Max").
  const tokenBalanceRaw =
    decimals !== null && tokenBalance !== null
      ? parseAmount(tokenBalance, decimals)
      : null;
  const setTokenFraction = (num: bigint, den: bigint) => {
    if (decimals === null || !tokenBalanceRaw) return;
    setTokenAmount(formatRaw((tokenBalanceRaw * num) / den, decimals));
  };
  // Spendable SOL: wallet balance minus pool fees, rent and a small buffer.
  const usableSol =
    solBalance !== null ? Math.max(0, solBalance - SOL_BUFFER) : null;
  const setSolFraction = (f: number) => {
    if (!usableSol) return;
    setSolAmount(String(Math.floor(usableSol * f * 1e4) / 1e4));
  };

  const createPool = useCallback(async () => {
    if (
      !publicKey ||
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
        sendTransaction: async (tx) => {
          setPhase({ step: "signing" });
          const sig = await sendTransaction(tx, connection);
          setPhase({ step: "confirming" });
          return sig;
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
      // Pool is live: drop the draft immediately so a refresh can't restore
      // the form for an already-created pool.
      clearDraft(DRAFT_KEY);
      onPoolCreated?.({
        mint: mintInput.trim(),
        poolId: result.poolId,
        txId: result.txId,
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
    sendTransaction,
    validationError,
    decimals,
    tokenRaw,
    solRaw,
    connection,
    network,
    mintInput,
    onPoolCreated,
  ]);

  if (phase.step === "done") {
    return (
      <div className="surface-card p-6 text-center sm:p-8">
        <div className="mx-auto grid size-14 place-items-center rounded-xl border border-accent/30 bg-accent/15 text-xl font-bold text-accent">
          ✓
        </div>
        <h2 className="mt-4 text-2xl font-bold">
          Your pool is live{selectedLaunch ? ` — $${selectedLaunch.symbol}` : ""}!
        </h2>
        <p className="mt-1 text-sm text-zinc-400">
          Anyone can now trade your coin on Raydium.
        </p>
        <p className="mt-4 truncate rounded-lg border border-white/[0.08] bg-[#0e1116] px-4 py-3 font-mono text-xs text-zinc-300">
          {phase.poolId}
        </p>
        <div className="mt-4 flex flex-wrap justify-center gap-2.5 text-sm">
          <a
            className="btn-primary px-5 py-2.5 text-sm"
            href={`https://raydium.io/swap/?inputMint=sol&outputMint=${mintInput.trim()}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            Trade on Raydium ↗
          </a>
          <a
            className="btn-secondary px-4 py-2.5 text-sm"
            href={`https://dexscreener.com/solana/${phase.poolId}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            DexScreener ↗
          </a>
          <a
            className="btn-secondary px-4 py-2.5 text-sm"
            href={explorerUrl(`tx/${phase.txId}`, network)}
            target="_blank"
            rel="noopener noreferrer"
          >
            Transaction ↗
          </a>
          {onOpenWithdraw && (
            <button
              type="button"
              onClick={() => onOpenWithdraw(mintInput.trim())}
              className="btn-subtle px-4 py-2.5 text-sm"
            >
              Manage / Withdraw →
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="surface-card p-5 sm:p-6">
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
                  className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs transition-colors sm:text-sm ${
                    mintInput.trim() === l.mint
                      ? "border-accent/50 bg-accent/10 text-zinc-100"
                      : "border-white/[0.08] bg-[#181c23] text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {l.image ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={l.image}
                      alt=""
                      className="size-5 rounded-full object-cover"
                    />
                  ) : (
                    <span className="grid size-5 place-items-center rounded-full bg-white/10 text-[10px] font-bold text-zinc-300">
                      {l.symbol.slice(0, 1)}
                    </span>
                  )}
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
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="grid gap-1.5">
            <span className="flex items-baseline justify-between text-sm font-medium text-zinc-300">
              Tokens to deposit
              {tokenBalance !== null && (
                <span className="text-xs text-zinc-600">
                  balance:{" "}
                  <span className="font-mono">{tokenBalance}</span>
                </span>
              )}
            </span>
            <div className="relative">
              <input
                className={`${inputCls} pr-[8.25rem]`}
                inputMode="decimal"
                placeholder="800,000,000"
                value={tokenAmount}
                onChange={(e) => setTokenAmount(e.target.value)}
              />
              <span className="absolute inset-y-0 right-2 flex items-center gap-1">
                <AmountChip
                  disabled={!tokenBalanceRaw}
                  onClick={() => setTokenFraction(1n, 2n)}
                >
                  Half
                </AmountChip>
                <AmountChip
                  disabled={!tokenBalanceRaw}
                  onClick={() => setTokenFraction(9n, 10n)}
                >
                  90%
                </AmountChip>
                <AmountChip
                  disabled={!tokenBalanceRaw}
                  onClick={() => setTokenFraction(1n, 1n)}
                >
                  Max
                </AmountChip>
              </span>
            </div>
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
            <div className="relative">
              <input
                className={`${inputCls} pr-[5.75rem]`}
                inputMode="decimal"
                placeholder="1.0"
                value={solAmount}
                onChange={(e) => setSolAmount(e.target.value)}
              />
              <span className="absolute inset-y-0 right-2 flex items-center gap-1">
                <AmountChip
                  disabled={!usableSol}
                  onClick={() => setSolFraction(0.5)}
                >
                  Half
                </AmountChip>
                <AmountChip
                  disabled={!usableSol}
                  onClick={() => setSolFraction(1)}
                >
                  Max
                </AmountChip>
              </span>
            </div>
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
        <dl className="grid gap-1.5 rounded-xl border border-white/[0.07] bg-[#0e1116] p-4 text-sm">
          <div className="flex justify-between">
            <dt className="text-zinc-500">
              Your SOL in the pool{" "}
              <span className="text-zinc-600">(withdrawable)</span>
            </dt>
            <dd className="font-mono font-medium">
              {pairedSol.toLocaleString("en-US", { maximumFractionDigits: 9 })}{" "}
              SOL
            </dd>
          </div>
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
            <dt className="text-zinc-400">Total from your wallet</dt>
            <dd className="font-mono font-bold">
              ~
              {(pairedSol + costTotal).toLocaleString("en-US", {
                minimumFractionDigits: 2,
                maximumFractionDigits: 9,
              })}{" "}
              SOL
            </dd>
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
                  : (validationError ?? "Create pool 🚀")}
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

function AmountChip({
  onClick,
  disabled,
  children,
}: {
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="rounded-md border border-white/10 bg-[#232833] px-2 py-1 text-[11px] font-semibold text-zinc-300 transition-colors hover:border-accent/40 hover:text-accent disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-white/10 disabled:hover:text-zinc-300"
    >
      {children}
    </button>
  );
}

const inputCls = "field-input";
