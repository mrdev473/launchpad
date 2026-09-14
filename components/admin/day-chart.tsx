/**
 * Stacked bar chart of daily values, server-rendered SVG (no chart library).
 * `series` is ordered bottom → top; each bar's height is the stacked total.
 */
export function DayChart({
  days,
  series,
  format,
  height = 140,
}: {
  days: string[];
  series: { label: string; color: string; values: number[] }[];
  format: (v: number) => string;
  height?: number;
}) {
  const n = days.length;
  const totals = days.map((_, i) => series.reduce((s, x) => s + (x.values[i] ?? 0), 0));
  const max = Math.max(...totals, Number.EPSILON);
  const w = 100 / n;
  const allZero = totals.every((t) => t === 0);
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-zinc-500">
        {series.map((s) => (
          <span key={s.label} className="flex items-center gap-1.5">
            <span className="inline-block size-2 rounded-sm" style={{ background: s.color }} />
            {s.label}
          </span>
        ))}
        <span className="ml-auto font-mono">peak {format(max === Number.EPSILON ? 0 : max)}</span>
      </div>
      <div className="relative">
        <svg viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" className="block h-[140px] w-full" aria-hidden>
          <line x1="0" y1={height - 0.5} x2="100" y2={height - 0.5} stroke="rgba(255,255,255,0.08)" />
          {days.map((day, i) => {
            let y = height - 1;
            return (
              <g key={day}>
                {series.map((s) => {
                  const v = s.values[i] ?? 0;
                  const h = allZero ? 0 : (v / max) * (height - 8);
                  y -= h;
                  return <rect key={s.label} x={i * w + w * 0.15} y={y} width={w * 0.7} height={h} fill={s.color} rx="0.4" />;
                })}
                <title>
                  {day}: {format(totals[i])}
                </title>
              </g>
            );
          })}
        </svg>
        {allZero && <p className="absolute inset-0 grid place-items-center text-xs text-zinc-600">Nothing yet.</p>}
      </div>
      <div className="mt-1 flex justify-between font-mono text-[10px] text-zinc-600">
        <span>{days[0]?.slice(5)}</span>
        <span>{days[Math.floor(n / 2)]?.slice(5)}</span>
        <span>{days[n - 1]?.slice(5)}</span>
      </div>
    </div>
  );
}
