"use client";

import { useState } from "react";
import { dayLabel, niceMax, type DayCount } from "@/lib/dashboard";

const H = 160; // plot height
const PAD_TOP = 18; // room for the peak label
const PAD_BOTTOM = 22; // x-axis labels
const PAD_LEFT = 28; // y-axis labels
const SLOT = 26; // width per day
const BAR = 18; // ≤ 24px column, the rest is air
const R = 4; // rounded data-end

/** Column with a 4px rounded top and a square base. */
function columnPath(x: number, y: number, w: number, h: number) {
  const r = Math.min(R, h, w / 2);
  return `M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z`;
}

/**
 * One series, so no legend box: the card title names it.
 * Hover (or keyboard focus) on a day shows a tooltip; a table view sits under the chart.
 */
export function DailyBarChart({ data, today, unit = "recaps" }: { data: DayCount[]; today: string; unit?: string }) {
  const [active, setActive] = useState<number | null>(null);
  const max = niceMax(Math.max(0, ...data.map((d) => d.count)));
  const width = PAD_LEFT + data.length * SLOT;
  const height = PAD_TOP + H + PAD_BOTTOM;
  const y = (v: number) => PAD_TOP + H - (v / max) * H;
  const ticks = [0, max / 2, max];

  const peak = data.reduce((best, d, i) => (d.count > (best === -1 ? 0 : data[best].count) ? i : best), -1);
  const total = data.reduce((sum, d) => sum + d.count, 0);

  const hovered = active === null ? null : data[active];

  return (
    <div>
      <div className="relative">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-auto w-full"
          role="img"
          aria-label={`${unit} per day this month, ${total} in total`}
          onMouseLeave={() => setActive(null)}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD_LEFT} x2={width} y1={y(t)} y2={y(t)} stroke="var(--color-line)" strokeWidth={1} />
              <text x={PAD_LEFT - 6} y={y(t)} dy="0.32em" textAnchor="end" className="fill-ink-muted text-[10px]">
                {t}
              </text>
            </g>
          ))}

          {data.map((d, i) => {
            const x = PAD_LEFT + i * SLOT + (SLOT - BAR) / 2;
            const h = (d.count / max) * H;
            const future = d.date > today;
            const day = Number(d.date.slice(8));
            return (
              <g key={d.date}>
                {d.count > 0 && (
                  <path
                    d={columnPath(x, y(d.count), BAR, h)}
                    fill="var(--color-brand)"
                    opacity={active === null || active === i ? 1 : 0.45}
                  />
                )}
                {(day === 1 || day % 5 === 0 || d.date === today) && (
                  <text
                    x={x + BAR / 2}
                    y={PAD_TOP + H + 14}
                    textAnchor="middle"
                    className={`text-[10px] ${d.date === today ? "fill-ink font-semibold" : "fill-ink-muted"}`}
                  >
                    {day}
                  </text>
                )}
                {i === peak && d.count > 0 && (
                  <text x={x + BAR / 2} y={y(d.count) - 5} textAnchor="middle" className="fill-ink text-[10px] font-medium">
                    {d.count}
                  </text>
                )}
                {/* Hit target: the whole slot, taller than the mark. */}
                {!future && (
                  <rect
                    x={PAD_LEFT + i * SLOT}
                    y={PAD_TOP}
                    width={SLOT}
                    height={H}
                    fill="transparent"
                    tabIndex={0}
                    aria-label={`${dayLabel(d.date)}: ${d.count} ${unit}`}
                    onMouseEnter={() => setActive(i)}
                    onFocus={() => setActive(i)}
                    onBlur={() => setActive(null)}
                    className="outline-none"
                  />
                )}
              </g>
            );
          })}
        </svg>

        {hovered && active !== null && (
          <div
            role="status"
            className="pointer-events-none absolute top-0 -translate-x-1/2 rounded-lg border border-line bg-white px-2.5 py-1.5 text-xs shadow-sm"
            style={{ left: `${((PAD_LEFT + active * SLOT + SLOT / 2) / width) * 100}%` }}
          >
            <p className="text-ink-muted">{dayLabel(hovered.date)}</p>
            <p className="font-semibold">
              {hovered.count} {hovered.count === 1 ? unit.replace(/s$/, "") : unit}
            </p>
          </div>
        )}
      </div>

      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-ink-muted hover:text-ink">Show as table</summary>
        <table className="mt-2 w-full max-w-xs text-left">
          <thead>
            <tr className="text-ink-muted">
              <th className="py-1 font-normal">Day</th>
              <th className="py-1 text-right font-normal">{unit[0].toUpperCase() + unit.slice(1)}</th>
            </tr>
          </thead>
          <tbody>
            {data
              .filter((d) => d.date <= today)
              .map((d) => (
                <tr key={d.date} className="border-t border-line">
                  <td className="py-1">{dayLabel(d.date)}</td>
                  <td className="py-1 text-right tabular-nums">{d.count}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
