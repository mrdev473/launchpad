"use client";

import { useCallback, useEffect, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import {
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import { Buffer } from "buffer";
import {
  CREDITS_MEMO,
  CREDITS_PER_DEPOSIT,
  DEPOSIT_SOL,
  MEMO_PROGRAM_ID,
} from "@/lib/credits-config";
import { loadDraft, saveDraft, clearDraft } from "@/lib/draft";

export interface GeneratedCoin {
  name: string;
  symbol: string;
  description: string;
  /** Logo as a data URL, or null when image generation failed. */
  image: string | null;
}

const FEE_WALLET = process.env.NEXT_PUBLIC_FEE_WALLET;

/** A paid-but-unclaimed deposit survives refreshes here so the claim can be
 *  retried — the money already moved on-chain, the credits must not be lost.
 *  Display-only caching; the server balance is always authoritative. */
const PENDING_KEY = "coinblast:pending-deposit:v1";

interface PendingDeposit {
  wallet: string;
  signature: string;
}

type DepositPhase = "idle" | "signing" | "confirming" | "claiming";

/** One-line idea in, full coin identity out — gated behind wallet credits.
 *  Parent decides how to apply the result. */
export function CoinGenerator({
  onGenerated,
}: {
  onGenerated: (coin: GeneratedCoin) => void;
}) {
  const { connection } = useConnection();
  const { publicKey, sendTransaction } = useWallet();
  const { setVisible: openWalletModal } = useWalletModal();

  const [idea, setIdea] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [credits, setCredits] = useState<number | null>(null);
  const [depositPhase, setDepositPhase] = useState<DepositPhase>("idle");

  const claimDeposit = useCallback(
    async (wallet: string, signature: string): Promise<number | null> => {
      const res = await fetch("/api/credits", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ wallet, signature }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok) {
        clearDraft(PENDING_KEY);
        return typeof data?.credits === "number" ? data.credits : null;
      }
      // Already claimed: nothing left to retry — drop the pending marker.
      if (res.status === 409) clearDraft(PENDING_KEY);
      throw new Error(data?.error || "Could not verify the deposit");
    },
    []
  );

  // On connect: load the balance and finish any interrupted claim.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!publicKey) {
        if (!cancelled) setCredits(null);
        return;
      }
      const wallet = publicKey.toBase58();
      const pending = loadDraft<PendingDeposit>(PENDING_KEY);
      if (pending?.wallet === wallet) {
        try {
          const claimed = await claimDeposit(wallet, pending.signature);
          if (!cancelled && claimed !== null) {
            setCredits(claimed);
            return;
          }
        } catch {
          // Claim still failing (e.g. propagation) — fall through to the
          // balance fetch; the pending marker stays for the next attempt.
        }
      }
      try {
        const res = await fetch(`/api/credits?wallet=${wallet}`);
        const data = await res.json();
        if (!cancelled) setCredits(data.credits ?? 0);
      } catch {
        if (!cancelled) setCredits(0);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [publicKey, claimDeposit]);

  const buyCredits = async () => {
    if (!publicKey || !FEE_WALLET || depositPhase !== "idle") return;
    const wallet = publicKey.toBase58();
    setError(null);
    setDepositPhase("signing");
    try {
      const transaction = new Transaction().add(
        SystemProgram.transfer({
          fromPubkey: publicKey,
          toPubkey: new PublicKey(FEE_WALLET),
          lamports: Math.round(DEPOSIT_SOL * LAMPORTS_PER_SOL),
        }),
        new TransactionInstruction({
          keys: [],
          programId: new PublicKey(MEMO_PROGRAM_ID),
          data: Buffer.from(CREDITS_MEMO, "utf8"),
        })
      );
      const { blockhash, lastValidBlockHeight } =
        await connection.getLatestBlockhash();
      transaction.feePayer = publicKey;
      transaction.recentBlockhash = blockhash;

      // A transaction that would fail must never reach the wallet: Phantom
      // shows its malicious-dApp warning whenever its own simulation fails.
      const sim = await connection.simulateTransaction(transaction);
      if (sim.value.err) {
        throw new Error(
          `Simulation failed: ${JSON.stringify(sim.value.err)} — do you have ${DEPOSIT_SOL} SOL plus fees?`
        );
      }

      const signature = await sendTransaction(transaction, connection);
      // The payment is on its way — survive a refresh from here on.
      saveDraft(PENDING_KEY, { wallet, signature } satisfies PendingDeposit);

      setDepositPhase("confirming");
      const result = await connection.confirmTransaction(
        { signature, blockhash, lastValidBlockHeight },
        "confirmed"
      );
      if (result.value.err) {
        throw new Error(
          `Transaction failed: ${JSON.stringify(result.value.err)}`
        );
      }

      setDepositPhase("claiming");
      // The RPC can lag behind confirmation; keep trying before worrying
      // the user — the payment is already safe on-chain either way.
      let claimed: number | null = null;
      for (let attempt = 0; attempt < 4; attempt++) {
        if (attempt > 0) await new Promise((r) => setTimeout(r, 4000));
        try {
          claimed = await claimDeposit(wallet, signature);
          break;
        } catch (claimErr) {
          // A parallel retry (e.g. another tab) may have claimed it first:
          // that's success — the balance just lives on the server already.
          if (
            claimErr instanceof Error &&
            /already claimed/i.test(claimErr.message)
          ) {
            const res = await fetch(`/api/credits?wallet=${wallet}`);
            const data = await res.json().catch(() => null);
            claimed = typeof data?.credits === "number" ? data.credits : null;
            break;
          }
        }
      }
      if (claimed !== null) {
        setCredits(claimed);
      } else {
        throw new Error(
          "Your payment went through, but verifying it is taking longer than usual. Refresh the page and reconnect your wallet — your generations will be added automatically."
        );
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      setError(
        /reject|cancel|declin/i.test(message)
          ? "You declined the transaction in your wallet."
          : message
      );
    } finally {
      setDepositPhase("idle");
    }
  };

  const generate = async () => {
    const prompt = idea.trim();
    if (prompt.length < 3 || busy || !publicKey) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/generate-coin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt, wallet: publicKey.toBase58() }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        if (res.status === 402) setCredits(0);
        throw new Error(data?.error || "Generation failed — try again");
      }
      if (typeof data.credits === "number") setCredits(data.credits);
      onGenerated(data as GeneratedCoin);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Generation failed — try again"
      );
    } finally {
      setBusy(false);
    }
  };

  // No fee wallet configured → deposits have nowhere to go; hide the feature.
  if (!FEE_WALLET) return null;

  const depositLabel =
    depositPhase === "signing"
      ? "Confirm in your wallet…"
      : depositPhase === "confirming"
        ? "Confirming payment…"
        : depositPhase === "claiming"
          ? "Adding your generations…"
          : `Get ${CREDITS_PER_DEPOSIT} generations for ${DEPOSIT_SOL} SOL`;

  return (
    <div className="rounded-xl border border-accent/20 bg-accent/[0.05] p-4">
      <div className="flex items-center justify-between gap-3">
        <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-accent">
          ✦ AI coin generator
        </p>
        {publicKey && credits !== null && credits > 0 && (
          <p className="font-mono text-[10px] text-zinc-500">
            {credits} left ·{" "}
            <button
              type="button"
              onClick={buyCredits}
              disabled={depositPhase !== "idle"}
              className="text-accent underline-offset-2 hover:underline disabled:opacity-50"
            >
              top up
            </button>
          </p>
        )}
      </div>

      {!publicKey ? (
        <div className="mt-2.5">
          <button
            type="button"
            onClick={() => openWalletModal(true)}
            className="btn-secondary w-full px-4 py-2.5 text-sm"
          >
            Connect your wallet to use the generator
          </button>
          <p className="mt-2 text-xs text-zinc-600">
            {CREDITS_PER_DEPOSIT} AI-generated coins — name, ticker, lore and
            logo — for {DEPOSIT_SOL} SOL.
          </p>
        </div>
      ) : credits === null ? (
        <p className="mt-2.5 text-xs text-zinc-500">Checking your balance…</p>
      ) : credits === 0 ? (
        <div className="mt-2.5">
          <button
            type="button"
            onClick={buyCredits}
            disabled={depositPhase !== "idle"}
            className="btn-primary w-full px-4 py-2.5 text-sm disabled:cursor-not-allowed disabled:opacity-60"
          >
            {depositLabel}
          </button>
          <p className="mt-2 text-xs text-zinc-600">
            One payment, {CREDITS_PER_DEPOSIT} full generations — name, ticker,
            lore and logo. Tied to your wallet, no account needed.
          </p>
        </div>
      ) : (
        <>
          <div className="mt-2.5 flex gap-2">
            <input
              className="field-input flex-1 text-sm"
              placeholder="a corgi that trades futures…"
              maxLength={200}
              value={idea}
              disabled={busy}
              onChange={(e) => setIdea(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  generate();
                }
              }}
            />
            <button
              type="button"
              onClick={generate}
              disabled={busy || idea.trim().length < 3}
              className="btn-primary shrink-0 px-4 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy ? "Cooking…" : "Generate"}
            </button>
          </div>
          {busy && (
            <p className="mt-2 text-xs text-zinc-500">
              Naming your coin and drawing the logo — takes a few seconds…
            </p>
          )}
          {!busy && !error && (
            <p className="mt-2 text-xs text-zinc-600">
              Type an idea and get a name, ticker, lore and logo — everything
              stays editable.
            </p>
          )}
        </>
      )}

      {error && <p className="mt-2 text-xs text-danger">{error}</p>}
    </div>
  );
}
