// Calendar ranges and layers. Pure, shared by server and client.

export const VIEWS = ["day", "week", "month", "agenda", "team"] as const;
export type CalView = (typeof VIEWS)[number];

export const LAYERS = [
  { key: "meetings", label: "Meetings", dot: "bg-focus" },
  { key: "tasks", label: "Tasks and due dates", dot: "bg-accent" },
  { key: "leads", label: "Client leads", dot: "bg-marigold" },
  { key: "milestones", label: "Milestones", dot: "bg-success" },
  { key: "leave", label: "Leave and holidays", dot: "bg-muted" },
] as const;
export type LayerKey = (typeof LAYERS)[number]["key"];

/** Block style per kind (tokens only, so dark mode follows). */
export const KIND_STYLE: Record<CalKind, string> = {
  meeting: "border-l-4 border-l-focus bg-surface",
  booking: "border-l-4 border-l-focus bg-surface",
  task: "border-l-4 border-l-accent bg-tint",
  lead: "border-l-4 border-l-marigold bg-warning-bg text-warning",
  milestone: "border-l-4 border-l-success bg-success-bg text-success",
  leave: "border-l-4 border-l-muted bg-ground text-muted",
  holiday: "border-l-4 border-l-muted bg-ground text-muted",
};

export type CalKind = "meeting" | "booking" | "task" | "lead" | "milestone" | "leave" | "holiday";
export const KIND_LAYER: Record<CalKind, LayerKey> = {
  meeting: "meetings",
  booking: "meetings",
  task: "tasks",
  lead: "leads",
  milestone: "milestones",
  leave: "leave",
  holiday: "leave",
};

export type CalEvent = {
  key: string;
  id: string;
  kind: CalKind;
  title: string;
  start: Date;
  end: Date;
  allDay: boolean;
  href: string | null;
  userIds: string[];
  projectId: string | null;
  meta: string | null;
  done: boolean;
  /** Planned effort (tasks) or duration (meetings), for the team load view. */
  minutes: number;
  status?: string;
};

const DAY = 86_400_000;

export function startOfDay(d: Date) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

export function addDays(d: Date, n: number) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

/** Monday of the week containing `d`. */
export function startOfWeek(d: Date) {
  const x = startOfDay(d);
  return addDays(x, -((x.getDay() + 6) % 7));
}

export function sameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/** Parse ?date=YYYY-MM-DD as a local date; anything else means today. */
export function parseDay(s: string | undefined, today: Date) {
  const m = s?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return startOfDay(today);
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

export function dayParam(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Visible range [from, to) and its days, for a view anchored on `anchor`. */
export function rangeFor(view: CalView, anchor: Date) {
  let from: Date;
  let days: number;
  if (view === "day") {
    from = startOfDay(anchor);
    days = 1;
  } else if (view === "month") {
    const first = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
    from = startOfWeek(first);
    const last = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0);
    days = Math.round((addDays(startOfWeek(last), 7).getTime() - from.getTime()) / DAY);
  } else if (view === "agenda") {
    from = startOfDay(anchor);
    days = 14;
  } else {
    from = startOfWeek(anchor);
    days = view === "team" ? 5 : 7;
  }
  const list = Array.from({ length: days }, (_, i) => addDays(from, i));
  return { from, to: addDays(from, days), days: list };
}

/** Where ‹ and › go. */
export function stepAnchor(view: CalView, anchor: Date, dir: -1 | 1) {
  if (view === "day") return addDays(anchor, dir);
  if (view === "month") return new Date(anchor.getFullYear(), anchor.getMonth() + dir, 1);
  if (view === "agenda") return addDays(anchor, 14 * dir);
  return addDays(anchor, 7 * dir);
}

/** Expand a recurring meeting ("daily" | "weekdays" | "weekly") into occurrences inside [from, to). */
export function occurrences(start: Date, end: Date, recurrence: string | null, from: Date, to: Date) {
  const len = end.getTime() - start.getTime();
  if (!recurrence) return start < to && end > from ? [start] : [];
  const out: Date[] = [];
  const step = recurrence === "weekly" ? 7 : 1;
  let cur = new Date(start);
  // jump close to the range first
  if (cur < from) {
    const skip = Math.floor((from.getTime() - cur.getTime()) / (step * DAY));
    cur = addDays(cur, Math.max(0, skip - 1) * step);
  }
  for (let i = 0; cur < to && i < 400; i++, cur = addDays(cur, step)) {
    if (recurrence === "weekdays" && (cur.getDay() === 0 || cur.getDay() === 6)) continue;
    if (cur.getTime() + len > from.getTime() && cur >= start) out.push(new Date(cur));
  }
  return out;
}

export type PersonCapacity = { id: string; workingHours: { start: string; end: string; days: number[] } };

/** Capacity (minutes) of a person on a day, from their working hours. */
export function capacityMin(p: PersonCapacity, day: Date) {
  if (!p.workingHours.days.includes(day.getDay())) return 0;
  const [sh, sm] = p.workingHours.start.split(":").map(Number);
  const [eh, em] = p.workingHours.end.split(":").map(Number);
  return Math.max(0, (eh! * 60 + (em ?? 0)) - (sh! * 60 + (sm ?? 0)));
}

/** Per person × day: the events that touch them and planned minutes vs capacity. */
export function teamLoad(people: PersonCapacity[], days: Date[], events: CalEvent[]) {
  return people.map((p) => {
    const cells = days.map((d) => {
      const evs = events.filter((e) => e.userIds.includes(p.id) && (e.allDay ? sameDay(e.start, d) || (e.start <= d && e.end > d) : sameDay(e.start, d)));
      const onLeave = evs.some((e) => e.kind === "leave");
      const load = evs.filter((e) => (e.kind === "task" && !e.done) || e.kind === "meeting" || e.kind === "booking").reduce((n, e) => n + e.minutes, 0);
      const cap = onLeave ? 0 : capacityMin(p, d);
      return { day: d, events: evs, load, cap, over: load > cap && load > 0 };
    });
    const load = cells.reduce((n, c) => n + c.load, 0);
    const cap = cells.reduce((n, c) => n + c.cap, 0);
    return { id: p.id, cells, load, cap, pct: cap ? Math.round((load / cap) * 100) : load ? 999 : 0 };
  });
}
