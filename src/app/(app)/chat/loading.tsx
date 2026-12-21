// Switching channels keeps the sidebar and shows this in the message area.
export default function Loading() {
  return (
    <div role="status" aria-live="polite" className="flex min-h-0 flex-1 flex-col gap-3 p-4">
      <span className="sr-only">Loading messages…</span>
      {[0, 1, 2, 3, 4].map((i) => (
        <div key={i} className="flex gap-3">
          <div className="size-9 shrink-0 animate-pulse rounded-full bg-tint" />
          <div className="flex-1 space-y-2">
            <div className="h-3 w-32 animate-pulse rounded bg-tint" />
            <div className="h-3 animate-pulse rounded bg-tint" style={{ width: `${40 + ((i * 17) % 50)}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}
