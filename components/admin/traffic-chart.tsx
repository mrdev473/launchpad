"use client";

import { useState } from "react";

export interface ChartDay {
  key: string; // YYYY-MM-DD
  label: string; // e.g. "Dec 10"
  uniques: number;
  pageviews: number;
  launches: number;
}

type Range = 7 | 14 | 30;
type Metric = "uniques" | "pageviews";

/**
 * Interactive SVG traffic & launches chart for /admin.
 * Supports 7D / 14D / 30D range switching, Visitors vs Pageviews toggle,
 * launch overlay dots, and exact per-day hover inspection.
 */
export function TrafficChart({ days }: { days: ChartDay[] }) {
  const [range, setRange] = useState<Range>(14);
  const [metric, setMetric] = useState<Metric>("uniques");
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const slice = days.slice(-range);
  const values = slice.map((d) => (metric === "uniques" ? d.uniques : d.pageviews));
  const maxVal = Math.max(4, ...values);
  // Nice rounded ceiling for y-axis gridlines
  const niceMax =
    maxVal <= 10
      ? Math.ceil(maxVal / 2) * 2
      : maxVal <= 50
        ? Math.ceil(maxVal / 10) * 10
        : Math.ceil(maxVal / 25) * 25;

  const totalUniques = slice.reduce((s, d) => s + d.uniques, 0);
  const totalViews = slice.reduce((s, d) => s + d.pageviews, 0);
  const totalLaunches = slice.reduce((s, d) => s + d.launches, 0);

  const activeDay = hoveredIdx !== null ? slice[hoveredIdx] : null;

  const W = 720;
  const H = 200;
  const PAD_L = 36;
  const PAD_R = 12;
  const PAD_T = 16;
  const PAD_B = 26;
  const plotW = W - PAD_L - PAD_R;
  const plotH = H - PAD_T - PAD_B;
  const slotW = plotW / Math.max(1, slice.length);
  const barW = Math.max(6, Math.min(28, slotW * 0.56));

  const gridTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => ({
    val: Math.round(niceMax * f),
    y: PAD_T + plotH * (1 - f),
  }));

  const labelStep = range === 30 ? 5 : range === 14 ? 2 : 1;

  const segBtn = (active: boolean) =>
    `rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
      active
        ? "bg-[#222732] text-zinc-100"
        : "text-zinc-400 hover:text-zinc-200"
    }`;

  return (
    <section className="surface-card p-5 sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-sm font-semibold text-zinc-100">
            Traffic &amp; launches
          </h2>
          <p className="mt-0.5 text-xs text-zinc-500">
            {activeDay ? (
              <span className="font-mono text-zinc-300">
                {activeDay.label} ·{" "}
                <strong className="text-accent">
                  {activeDay.uniques} visitors
                </strong>{" "}
                · {activeDay.pageviews} views · {activeDay.launches}{" "}
                {activeDay.launches === 1 ? "launch" : "launches"}
              </span>
            ) : (
              <span>
                <strong className="font-mono text-zinc-200">
                  {totalUniques.toLocaleString("en-US")}
                </strong>{" "}
                visitors ·{" "}
                <strong className="font-mono text-zinc-200">
                  {totalViews.toLocaleString("en-US")}
                </strong>{" "}
                pageviews ·{" "}
                <strong className="font-mono text-accent">
                  {totalLaunches}
                </strong>{" "}
                launches in last {range}d
              </span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-white/[0.07] bg-[#0e1116] p-0.5">
            <button
              type="button"
              onClick={() => setMetric("uniques")}
              className={segBtn(metric === "uniques")}
            >
              Visitors
            </button>
            <button
              type="button"
              onClick={() => setMetric("pageviews")}
              className={segBtn(metric === "pageviews")}
            >
              Pageviews
            </button>
          </div>
          <div className="inline-flex rounded-lg border border-white/[0.07] bg-[#0e1116] p-0.5">
            {([7, 14, 30] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => {
                  setRange(r);
                  setHoveredIdx(null);
                }}
                className={segBtn(range === r)}
              >
                {r}D
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-5 w-full overflow-hidden">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="h-52 w-full select-none sm:h-60"
          role="img"
          aria-label={`Traffic chart over last ${range} days`}
          onMouseLeave={() => setHoveredIdx(null)}
        >
          {/* Horizontal gridlines */}
          {gridTicks.map((t) => (
            <g key={t.val}>
              <line
                x1={PAD_L}
                x2={W - PAD_R}
                y1={t.y}
                y2={t.y}
                stroke="rgba(255,255,255,0.06)"
                strokeDasharray={t.val === 0 ? undefined : "3 4"}
              />
              <text
                x={PAD_L - 8}
                y={t.y + 3}
                textAnchor="end"
                className="fill-zinc-600 font-mono text-[10px]"
              >
                {t.val}
              </text>
            </g>
          ))}

          {/* Bars + interactive hit zones */}
          {slice.map((day, idx) => {
            const val = metric === "uniques" ? day.uniques : day.pageviews;
            const barH = Math.max(val > 0 ? 3 : 0, (val / niceMax) * plotH);
            const cx = PAD_L + idx * slotW + slotW / 2;
            const x = cx - barW / 2;
            const y = PAD_T + plotH - barH;
            const isHovered = hoveredIdx === idx;

            return (
              <g
                key={day.key}
                onMouseEnter={() => setHoveredIdx(idx)}
                onClick={() => setHoveredIdx(isHovered ? null : idx)}
                className="cursor-pointer"
              >
                {/* Invisible hover column */}
                <rect
                  x={PAD_L + idx * slotW}
                  y={PAD_T}
                  width={slotW}
                  height={plotH}
                  fill={isHovered ? "rgba(255,255,255,0.03)" : "transparent"}
                />
                {/* Bar */}
                {barH > 0 && (
                  <rect
                    x={x}
                    y={y}
                    width={barW}
                    height={barH}
                    rx={3}
                    fill={
                      isHovered
                        ? "#00dc72"
                        : "rgba(0, 220, 114, 0.52)"
                    }
                  />
                )}
                {/* Launch indicator dot when >= 1 launch happened that day */}
                {day.launches > 0 && (
                  <circle
                    cx={cx}
                    cy={Math.max(PAD_T + 4, y - 7)}
                    r={3.5}
                    fill="#f4f4f5"
                    stroke="#0b0d11"
                    strokeWidth={1.5}
                  />
                )}
                {/* X-axis label */}
                {(idx % labelStep === 0 || idx === slice.length - 1) && (
                  <text
                    x={cx}
                    y={H - 6}
                    textAnchor="middle"
                    className={`font-mono text-[10px] ${
                      isHovered ? "fill-zinc-200" : "fill-zinc-600"
                    }`}
                  >
                    {day.key.slice(5)}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      <div className="mt-2 flex items-center justify-end gap-4 text-[11px] text-zinc-500">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2 rounded-sm bg-accent/70" />
          {metric === "uniques" ? "Unique visitors" : "Pageviews"}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-zinc-100" />
          Day with token launch
        </span>
      </div>
    </section>
  );
}
