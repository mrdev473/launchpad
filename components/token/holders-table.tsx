import type { Holder } from "@/lib/token-data";
import { fmtNum, fmtUsd, shortAddr } from "@/lib/format";
import { explorerUrl, type Network } from "@/lib/network";

export function HoldersTable({
  holders,
  creator,
  priceUsd,
  symbol,
  network,
}: {
  holders: Holder[];
  creator: string;
  priceUsd: number;
  symbol: string;
  network: Network;
}) {
  return (
    <div className="rounded-2xl border border-white/[0.08] bg-white/[0.02]">
      <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3">
        <h2 className="text-sm font-semibold">Top holders</h2>
        <span className="font-mono text-xs text-zinc-500">{holders.length} shown</span>
      </div>
      {holders.length === 0 ? (
        <p className="px-4 py-6 text-sm text-zinc-600">No holders yet.</p>
      ) : (
        <table className="w-full text-sm">
          <thead className="text-left font-mono text-[10px] uppercase tracking-[0.15em] text-zinc-500">
            <tr>
              <th className="px-4 py-2 font-medium">#</th>
              <th className="px-2 py-2 font-medium">Holder</th>
              <th className="px-2 py-2 text-right font-medium">Amount</th>
              <th className="px-4 py-2 text-right font-medium">Value</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {holders.map((h, i) => (
              <tr key={h.tokenAccount}>
                <td className="px-4 py-2.5 font-mono text-xs text-zinc-600">{i + 1}</td>
                <td className="px-2 py-2.5">
                  <a
                    href={explorerUrl(`account/${h.owner}`, network)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-mono text-xs text-zinc-300 hover:text-accent"
                  >
                    {shortAddr(h.owner)}
                  </a>
                  {h.owner === creator && (
                    <span className="ml-2 rounded bg-accent/15 px-1.5 py-px text-[9px] font-bold uppercase tracking-wider text-accent">creator</span>
                  )}
                </td>
                <td className="px-2 py-2.5 text-right">
                  <div className="font-mono text-xs text-zinc-200">{fmtNum(h.amount)} {symbol}</div>
                  <div className="text-[10px] text-zinc-500">{h.pctOfSupply.toFixed(2)}%</div>
                </td>
                <td className="px-4 py-2.5 text-right font-mono text-xs text-zinc-300">{fmtUsd(h.amount * priceUsd, { compact: true })}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
