// Pure time helpers for background jobs (tested in schedule.test.ts).

/** Local hour and weekday (0 = Sunday) for a time zone. */
export function localParts(d: Date, tz: string) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", hourCycle: "h23", weekday: "short" }).formatToParts(d);
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  const wd = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(parts.find((p) => p.type === "weekday")?.value ?? "Sun");
  return { hour, weekday: wd };
}

/** Is a digest due for this person right now? 8am local; weekly on Mondays; at most once per ~day. */
export function digestDue(o: { digest: string; tz: string; lastDigestAt: Date | null; dndUntil: Date | null }, now: Date) {
  if (o.digest === "off") return false;
  if (o.dndUntil && o.dndUntil > now) return false;
  const { hour, weekday } = localParts(now, o.tz || "UTC");
  if (hour !== 8) return false;
  if (o.digest === "weekly" && weekday !== 1) return false;
  return !o.lastDigestAt || now.getTime() - o.lastDigestAt.getTime() > 20 * 3_600_000;
}

/** The zone's offset from UTC at instant `d`, in ms (Kathmandu → +20 700 000). */
export function zoneOffset(d: Date, tz: string) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: tz, year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric", hourCycle: "h23" })
      .formatToParts(d)
      .map((x) => [x.type, Number(x.value)]),
  );
  const asUtc = Date.UTC(p.year!, p.month! - 1, p.day!, p.hour!, p.minute!, p.second!);
  return asUtc - Math.floor(d.getTime() / 1000) * 1000;
}

/** The last millisecond of `d`'s calendar day in `tz`, as a UTC instant. */
export function endOfLocalDay(d: Date, tz: string) {
  const off = zoneOffset(d, tz);
  const local = new Date(d.getTime() + off);
  const nextMidnight = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + 1);
  return new Date(nextMidnight - zoneOffset(new Date(nextMidnight - off), tz) - 1);
}
