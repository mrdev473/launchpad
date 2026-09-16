import type { HotWallet } from "@/lib/admin-data";
import type { JobRun } from "@/lib/revenue";
import { explorerUrl } from "@/lib/network";
import { timeAgo } from "@/lib/time-ago";
import { Card, ExtLink, Pill, SectionLabel } from "@/components/admin/ui";
import { telegramConfigured } from "@/lib/alerts/telegram";

export interface Services {
  blob: boolean;
  pinata: boolean;
  ai: boolean;
  feeWallet: boolean;
  database: boolean;
  telegram: boolean;
}

/** Reads service wiring from the environment; cheap, no network. */
export function readServices(): Services {
  return {
    blob: !!process.env.BLOB_READ_WRITE_TOKEN,
    pinata: !!process.env.PINATA_JWT,
    ai: !!process.env.AI_GATEWAY_API_KEY || !!process.env.VERCEL || !!process.env.VERCEL_OIDC_TOKEN,
    feeWallet: !!process.env.NEXT_PUBLIC_FEE_WALLET,
    database: !!process.env.DATABASE_URL,
    telegram: telegramConfigured(),
  };
}

export function networkName(): string {
  return process.env.NEXT_PUBLIC_NETWORK === "devnet" ? "devnet" : "mainnet";
}

const JOB_LABEL: Record<string, string> = {
  "claim-fees": "Claim platform fees",
  "creator-payouts": "Pay creators",
  "harvest-lp": "Harvest graduated pools",
  "evm-index": "Robinhood: index coins",
  "evm-market": "Robinhood: refresh prices",
  alerts: "Alerts check",
};

/** How many problems the health card would show; drives the overview tile. */
export function countProblems(runs: JobRun[], wallets: HotWallet[], services: Services): number {
  return runs.filter((r) => r.ok === false).length + wallets.filter((w) => w.sol < w.low).length + Object.values(services).filter((ok) => !ok).length;
}

/** Jobs, hot wallets and services at a glance. Red means act now. */
export function HealthCard({ runs, wallets, services }: { runs: JobRun[]; wallets: HotWallet[]; services: Services }) {
  const svc: [string, boolean][] = [
    ["Database", services.database],
    ["Blob storage", services.blob],
    ["Pinata IPFS", services.pinata],
    ["AI Gateway", services.ai],
    ["Fee wallet", services.feeWallet],
    ["Telegram alerts", services.telegram],
  ];
  return (
    <Card title="Health">
      <div className="grid grid-cols-1 gap-5 text-xs md:grid-cols-3">
        <div>
          <SectionLabel>Jobs</SectionLabel>
          {runs.length === 0 ? (
            <p className="text-zinc-600">No runs recorded yet.</p>
          ) : (
            <ul className="space-y-1.5">
              {runs.map((r) => (
                <li key={r.job} className="flex items-center justify-between gap-2" title={r.error ?? r.stats ?? ""}>
                  <span className="truncate text-zinc-300">{JOB_LABEL[r.job] ?? r.job}</span>
                  <span className="flex shrink-0 items-center gap-2">
                    <Pill tone={r.ok === false ? "bad" : r.ok ? "good" : "warn"}>{r.ok === null ? "running" : r.ok ? "ok" : "failed"}</Pill>
                    <span className="w-14 text-right text-zinc-600">{timeAgo(r.at)}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div>
          <SectionLabel>Hot wallets</SectionLabel>
          {wallets.length === 0 ? (
            <p className="text-zinc-600">No job wallets configured here.</p>
          ) : (
            <ul className="space-y-1.5">
              {wallets.map((w) => {
                const low = w.sol < w.low;
                return (
                  <li key={w.address} className="flex items-center justify-between gap-2">
                    <ExtLink href={explorerUrl(`account/${w.address}`, "mainnet-beta")} className="!font-sans text-zinc-300" >
                      {w.name}
                    </ExtLink>
                    <span className={`font-mono tabular-nums ${low ? "font-semibold text-red-300" : "text-zinc-200"}`}>
                      {w.sol.toFixed(3)} SOL{low ? ` · send ${w.low}` : ""}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        <div>
          <SectionLabel>Services</SectionLabel>
          <ul className="space-y-1.5">
            {svc.map(([name, ok]) => (
              <li key={name} className="flex items-center justify-between gap-2">
                <span className="text-zinc-300">{name}</span>
                <Pill tone={ok ? "good" : "bad"}>{ok ? "ok" : "missing"}</Pill>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Card>
  );
}
