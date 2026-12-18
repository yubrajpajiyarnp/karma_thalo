"use client";
import { useState } from "react";

const dayFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

type SeriesProps = {
  /** Week starts as ISO strings. */
  weeks: string[];
  values: (number | null)[];
  /** Accessible name, e.g. "Tasks finished per week". */
  label: string;
  unit: string;
  /** Named so the chart can stay a client component: "int", "decimal" (one place). */
  format?: "int" | "decimal";
  height?: number;
  variant?: "bar" | "line";
  /** Fixed top of the scale, so small multiples share one axis. */
  max?: number;
};

/**
 * Single-series weekly chart: thin bars (or a 2px line) in the chart token, recessive axis,
 * hover / focus tooltip per week and a table view. One series, so no legend.
 */
export function WeekChart({ weeks, values, label, unit, format: kind = "int", height = 140, variant = "bar", max: fixedMax }: SeriesProps) {
  const [hover, setHover] = useState<number | null>(null);
  const format = (v: number) => (kind === "decimal" ? String(Math.round(v * 10) / 10) : String(Math.round(v)));
  const max = fixedMax ?? Math.max(1, ...values.map((v) => v ?? 0));
  const n = values.length;
  const every = n > 12 ? 4 : n > 6 ? 2 : 1;
  const tip = hover !== null ? `${dayFmt.format(new Date(weeks[hover]!))}: ${values[hover] === null ? "no data" : `${format(values[hover]!)} ${unit}`}` : null;
  const pts = values.map((v, i) => [((i + 0.5) / n) * 100, v === null ? null : 100 - (v / max) * 100] as const);
  return (
    <figure className="flex flex-col gap-1">
      <div className="flex items-start gap-2">
        <span className="w-8 shrink-0 text-right font-mono text-[10px] text-muted">{format(max)}</span>
        <div className="relative flex-1" style={{ height }} role="group" aria-label={`${label}. Highest ${format(max)} ${unit}.`} onMouseLeave={() => setHover(null)}>
          <div className="absolute inset-x-0 top-0 border-t border-dashed border-line" aria-hidden />
          <div className="absolute inset-x-0 bottom-0 border-t border-line" aria-hidden />
          {variant === "line" && (
            <svg className="absolute inset-0 size-full overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
              <polyline
                fill="none"
                stroke="var(--chart)"
                strokeWidth={2}
                vectorEffect="non-scaling-stroke"
                strokeLinejoin="round"
                strokeLinecap="round"
                points={pts.filter(([, y]) => y !== null).map(([x, y]) => `${x},${y}`).join(" ")}
              />
            </svg>
          )}
          <div className="absolute inset-0 flex items-end">
            {values.map((v, i) => (
              <div
                key={weeks[i]}
                tabIndex={0}
                role="img"
                aria-label={`${dayFmt.format(new Date(weeks[i]!))}: ${v ?? "no data"} ${unit}`}
                className="relative flex h-full flex-1 items-end justify-center outline-none"
                onMouseEnter={() => setHover(i)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(null)}
              >
                {hover === i && <span className="absolute inset-y-0 w-px bg-line" aria-hidden />}
                {variant === "bar" && v !== null && v > 0 && (
                  <span className="relative w-[60%] max-w-6 rounded-t bg-chart" style={{ height: `${(v / max) * 100}%` }} aria-hidden />
                )}
                {variant === "line" && v !== null && (
                  <span
                    className={`absolute size-2 -translate-y-1/2 rounded-full border-2 border-surface bg-chart ${hover === i ? "scale-150" : ""}`}
                    style={{ top: `${100 - (v / max) * 100}%` }}
                    aria-hidden
                  />
                )}
              </div>
            ))}
          </div>
          {tip && (
            <span
              className="pointer-events-none absolute -top-7 z-10 -translate-x-1/2 rounded-md border-2 border-outline bg-surface px-2 py-0.5 text-xs font-semibold whitespace-nowrap shadow-hard-sm"
              style={{ left: `${((hover! + 0.5) / n) * 100}%` }}
            >
              {tip}
            </span>
          )}
        </div>
      </div>
      <div className="ml-10 flex" aria-hidden>
        {weeks.map((w, i) => (
          <span key={w} className="flex-1 text-center font-mono text-[10px] text-muted">
            {i % every === 0 ? dayFmt.format(new Date(w)) : ""}
          </span>
        ))}
      </div>
      <details className="ml-10 text-xs">
        <summary className="cursor-pointer text-muted hover:text-text">Show as table</summary>
        <table className="mt-1 w-full text-left">
          <thead>
            <tr className="text-muted">
              <th className="font-semibold">Week of</th>
              <th className="text-right font-semibold">{unit}</th>
            </tr>
          </thead>
          <tbody>
            {weeks.map((w, i) => (
              <tr key={w} className="border-t border-line">
                <td>{dayFmt.format(new Date(w))}</td>
                <td className="text-right font-mono">{values[i] === null ? "—" : format(values[i]!)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

