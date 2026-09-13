/** Tiny inline SVG sparkline; green when the last point ≥ first. */
export function Sparkline({ points, width = 96, height = 28, className = "" }: { points: number[]; width?: number; height?: number; className?: string }) {
  // No line at all when there is nothing to show: a flat dashed line reads as broken.
  if (points.length < 2) return null;
  const min = Math.min(...points);
  const max = Math.max(...points);
  if (max === min) return null;
  const span = max - min;
  const up = points[points.length - 1] >= points[0];
  const color = up ? "#00d18c" : "#ff5f56";
  const d = points
    .map((p, i) => {
      const x = (i / (points.length - 1)) * (width - 2) + 1;
      const y = height - 2 - ((p - min) / span) * (height - 4);
      return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className={className} aria-hidden>
      <path d={d} fill="none" stroke={color} strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}
