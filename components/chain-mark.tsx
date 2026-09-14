/** Tiny chain logos: Solana (three bars) and Robinhood (feather). */
export function ChainMark({ chain, className = "size-4" }: { chain: string; className?: string }) {
  if (chain === "robinhood") {
    return (
      <svg viewBox="0 0 24 24" className={className} aria-hidden>
        <path fill="#00e57a" d="M19.6 3.2c-3.9-.9-8.3.7-11 3.7-2.1 2.3-3 5.4-2.6 8.5.1.6.3 1.2.5 1.8-1.3 1.6-2.3 3.3-2.9 5.1l1.9.7c.5-1.5 1.3-2.9 2.3-4.2 3.4 1.9 7.8 1 10.2-2.2 2.1-2.8 2.7-6.6 1.5-9.9 1-.9 1.8-2 2.3-3.2-.7-.1-1.5-.2-2.2-.3Zm-2.5 11.9c-1.6 2.1-4.4 2.9-6.8 2 .9-1 1.9-1.9 3-2.7l-1.1-1.6c-1.4 1-2.7 2.2-3.8 3.5-.2-2.1.5-4.2 1.9-5.8 1.9-2.1 4.9-3.3 7.7-3.1.8 2.6.3 5.6-.9 7.7Z" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <path fill="currentColor" d="M5.2 15.6a.8.8 0 0 1 .56-.23h14.7a.4.4 0 0 1 .28.68l-2.9 2.9a.8.8 0 0 1-.57.23H2.6a.4.4 0 0 1-.28-.68l2.9-2.9Zm0-10.86a.8.8 0 0 1 .56-.24h14.7a.4.4 0 0 1 .28.68l-2.9 2.9a.8.8 0 0 1-.57.24H2.6a.4.4 0 0 1-.28-.68l2.9-2.9Zm12.07 5.4a.8.8 0 0 0-.57-.24H2a.4.4 0 0 0-.28.68l2.9 2.9a.8.8 0 0 0 .57.24h14.7a.4.4 0 0 0 .28-.68l-2.9-2.9Z" />
    </svg>
  );
}
