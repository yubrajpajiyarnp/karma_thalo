// Pure report maths (tested in reports.test.ts).
const DAY = 86_400_000;
const WEEK = 7 * DAY;

/** Week starts (Monday 00:00 UTC) for the last `weeks` weeks, oldest first, ending with the current week. */
export function weekStarts(now: Date, weeks: number) {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const monday = d.getTime() - ((d.getUTCDay() + 6) % 7) * DAY;
  return Array.from({ length: weeks }, (_, i) => new Date(monday - (weeks - 1 - i) * WEEK));
}

/** Index of the week bucket a date falls in, or -1 outside the range. */
export function weekIndex(starts: Date[], d: Date) {
  if (!starts.length) return -1;
  const i = Math.floor((d.getTime() - starts[0]!.getTime()) / WEEK);
  return i >= 0 && i < starts.length ? i : -1;
}

/** Count dates per week bucket. */
export function perWeek(starts: Date[], dates: (Date | null | undefined)[]) {
  const out = starts.map(() => 0);
  for (const d of dates) {
    if (!d) continue;
    const i = weekIndex(starts, d);
    if (i >= 0) out[i]!++;
  }
  return out;
}

export function median(xs: number[]) {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

/** Open tasks at the end of each week: created on or before, and not completed by then. */
export function burndown(starts: Date[], tasks: { createdAt: Date; completedAt: Date | null }[]) {
  return starts.map((s) => {
    const end = s.getTime() + WEEK;
    return tasks.filter((t) => t.createdAt.getTime() < end && (!t.completedAt || t.completedAt.getTime() >= end)).length;
  });
}

/** Share of finished tasks that were finished on or before their due date (null if none had one). */
export function onTimeRate(tasks: { dueAt: Date | null; completedAt: Date | null }[]) {
  const due = tasks.filter((t) => t.dueAt && t.completedAt);
  if (!due.length) return null;
  // A task due "on" a day counts as on time until the end of that day.
  return Math.round((due.filter((t) => t.completedAt!.getTime() <= t.dueAt!.getTime() + DAY).length / due.length) * 100);
}
