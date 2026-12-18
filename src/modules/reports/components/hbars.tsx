/** Horizontal bars with the value written beside each bar (identity by label, never colour). Server component. */
export function HBars({ rows, unit, format = (v) => String(v) }: { rows: { label: string; sub?: string; value: number }[]; unit: string; format?: (v: number) => string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="flex flex-col gap-2">
      {rows.map((r) => (
        <li key={r.label + (r.sub ?? "")} className="grid grid-cols-[minmax(0,10rem)_1fr_auto] items-center gap-3 text-sm" title={`${r.label}: ${format(r.value)} ${unit}`}>
          <span className="truncate">
            {r.label}
            {r.sub && <span className="block truncate text-xs text-muted">{r.sub}</span>}
          </span>
          <span className="h-3 rounded-r bg-tint">
            <span className="block h-full rounded-r bg-chart" style={{ width: `${(r.value / max) * 100}%` }} />
          </span>
          <span className="w-16 text-right font-mono text-xs">{format(r.value)}</span>
        </li>
      ))}
    </ul>
  );
}
