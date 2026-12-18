// Booking-link availability. Pure: given hosts, their busy times and the link rules, list open slots.

export type Host = { id: string; timezone: string; workingHours: { start: string; end: string; days: number[] } };
export type Interval = { start: Date; end: Date };
export type LinkRules = { durationMin: number; bufferMin: number; minNoticeHours: number; daysAhead: number; mode: string };
export type Slot = { start: Date; end: Date; hostIds: string[] };

const STEP_MIN = 15;
/** Slots start on the host's local :00 / :30, whatever their UTC offset (Nepal is +5:45). */
const ALIGN_MIN = 30;
const WEEKDAY: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
const fmtCache = new Map<string, Intl.DateTimeFormat>();

/** Weekday (0 = Sunday) and minutes past midnight of `d` in `timezone`. */
export function localClock(d: Date, timezone: string) {
  let f = fmtCache.get(timezone);
  if (!f) {
    try {
      f = new Intl.DateTimeFormat("en-US", { timeZone: timezone, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    } catch {
      f = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    }
    fmtCache.set(timezone, f);
  }
  const parts = f.formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "0";
  return { weekday: WEEKDAY[get("weekday")] ?? 0, minutes: Number(get("hour")) * 60 + Number(get("minute")) };
}

const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};

/** Is the whole [start, start+duration) inside the host's working hours, on a working day? */
export function withinWorkingHours(host: Host, start: Date, durationMin: number) {
  const { weekday, minutes } = localClock(start, host.timezone);
  if (!host.workingHours.days.includes(weekday)) return false;
  return minutes >= toMin(host.workingHours.start) && minutes + durationMin <= toMin(host.workingHours.end);
}

export function overlaps(a: Interval, b: Interval) {
  return a.start < b.end && b.start < a.end;
}

export function computeSlots(rules: LinkRules, hosts: Host[], busy: Map<string, Interval[]>, now: Date): Slot[] {
  if (!hosts.length) return [];
  const step = STEP_MIN * 60_000;
  const earliest = now.getTime() + rules.minNoticeHours * 3_600_000;
  const first = Math.ceil(earliest / step) * step;
  const last = now.getTime() + rules.daysAhead * 86_400_000;
  const dur = rules.durationMin * 60_000;
  const buf = rules.bufferMin * 60_000;
  const out: Slot[] = [];
  for (let t = first; t + dur <= last; t += step) {
    const start = new Date(t);
    const end = new Date(t + dur);
    const padded = { start: new Date(t - buf), end: new Date(t + dur + buf) };
    const free = hosts.filter(
      (h) => localClock(start, h.timezone).minutes % ALIGN_MIN === 0 && withinWorkingHours(h, start, rules.durationMin) && !(busy.get(h.id) ?? []).some((b) => overlaps(padded, b)),
    );
    if (rules.mode === "everyone" ? free.length === hosts.length : free.length > 0) out.push({ start, end, hostIds: free.map((h) => h.id) });
  }
  return out;
}

/** Round-robin: the free host with the fewest recent bookings (ties: first listed). */
export function pickHost(freeHostIds: string[], bookingCounts: Map<string, number>) {
  return [...freeHostIds].sort((a, b) => (bookingCounts.get(a) ?? 0) - (bookingCounts.get(b) ?? 0))[0] ?? null;
}
