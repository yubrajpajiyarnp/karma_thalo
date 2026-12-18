import "server-only";
import { and, eq, gte, inArray, isNotNull, lt, or } from "drizzle-orm";
import { db, schema as s } from "@/server/db";
import { occurrences } from "../range";
import type { Interval } from "../slots";

/** Hosts and their busy intervals in a window: meetings they attend plus leave. */
export async function hostAvailability(workspaceId: string, hostIds: string[], from: Date, to: Date) {
  const hosts = await db
    .select({ id: s.user.id, timezone: s.user.timezone, workingHours: s.user.workingHours })
    .from(s.user)
    .innerJoin(s.membership, and(eq(s.membership.userId, s.user.id), eq(s.membership.workspaceId, workspaceId), eq(s.membership.active, true)))
    .where(inArray(s.user.id, hostIds.length ? hostIds : ["-"]));
  const busy = new Map<string, Interval[]>();
  if (!hosts.length) return { hosts, busy };
  const ids = hosts.map((h) => h.id);
  const [meetings, leave] = await Promise.all([
    db
      .select({ userId: s.meetingAttendee.userId, start: s.meeting.startsAt, end: s.meeting.endsAt, recurrence: s.meeting.recurrence })
      .from(s.meetingAttendee)
      .innerJoin(s.meeting, eq(s.meeting.id, s.meetingAttendee.meetingId))
      .where(and(inArray(s.meetingAttendee.userId, ids), lt(s.meeting.startsAt, to), or(gte(s.meeting.endsAt, from), isNotNull(s.meeting.recurrence)))),
    db
      .select({ userId: s.calendarEvent.userId, start: s.calendarEvent.startsAt, end: s.calendarEvent.endsAt })
      .from(s.calendarEvent)
      .where(and(eq(s.calendarEvent.workspaceId, workspaceId), eq(s.calendarEvent.kind, "leave"), inArray(s.calendarEvent.userId, ids), lt(s.calendarEvent.startsAt, to), gte(s.calendarEvent.endsAt, from))),
  ]);
  // Recurring meetings (stand-ups) block every occurrence, not just the first.
  const meetingBlocks = meetings.flatMap((m) => {
    const len = m.end.getTime() - m.start.getTime();
    return occurrences(m.start, m.end, m.recurrence, from, to).map((start) => ({ userId: m.userId, start, end: new Date(start.getTime() + len) }));
  });
  for (const b of [...meetingBlocks, ...leave]) {
    if (!b.userId) continue;
    busy.set(b.userId, [...(busy.get(b.userId) ?? []), { start: b.start, end: b.end }]);
  }
  return { hosts, busy };
}

