// Shown the moment someone clicks a link, while the next page loads on the server.
export default function Loading() {
  return (
    <div role="status" aria-live="polite" className="flex max-w-5xl flex-col gap-6">
      <span className="sr-only">Loading…</span>
      <div className="h-9 w-64 animate-pulse rounded-lg bg-tint" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-28 animate-pulse rounded-2xl border-2 border-line bg-surface" />
        ))}
      </div>
      <div className="h-64 animate-pulse rounded-2xl border-2 border-line bg-surface" />
    </div>
  );
}
