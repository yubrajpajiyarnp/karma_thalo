import "server-only";
import { and, eq, gte, isNotNull, lte, or } from "drizzle-orm";
import { autoPresence, type Presence } from "@/lib/presence";
import { occurrences } from "@/modules/calendar/range";
import { db, schema as s } from "./db";
import { defineJob } from "./jobs";

/** Each minute: people in a meeting show "In a meeting", people on leave show "On leave" (DECISIONS #28). */
export async function syncPresence(now = new Date()) {
  const dayAgo = new Date(now.getTime() - 86_400_000);
  const [meetings, leave, members] = await Promise.all([
    db
      .select({ id: s.meeting.id, startsAt: s.meeting.startsAt, endsAt: s.meeting.endsAt, recurrence: s.meeting.recurrence, userId: s.meetingAttendee.userId })
      .from(s.meeting)
      .innerJoin(s.meetingAttendee, eq(s.meetingAttendee.meetingId, s.meeting.id))
      .where(or(and(lte(s.meeting.startsAt, now), gte(s.meeting.endsAt, now)), and(isNotNull(s.meeting.recurrence), lte(s.meeting.startsAt, now)))),
    db
      .select({ userId: s.calendarEvent.userId, workspaceId: s.calendarEvent.workspaceId })
      .from(s.calendarEvent)
      .where(and(eq(s.calendarEvent.kind, "leave"), lte(s.calendarEvent.startsAt, now), gte(s.calendarEvent.endsAt, now))),
    db
      .select({ id: s.membership.id, userId: s.membership.userId, workspaceId: s.membership.workspaceId, presence: s.membership.presence, auto: s.membership.presenceAuto })
      .from(s.membership)
      .where(eq(s.membership.active, true)),
  ]);
  const meetingNow = new Set<string>();
  for (const m of meetings) {
    const len = m.endsAt.getTime() - m.startsAt.getTime();
    const live = m.recurrence ? occurrences(m.startsAt, m.endsAt, m.recurrence, dayAgo, now).some((d) => d <= now && d.getTime() + len >= now.getTime()) : true;
    if (live) meetingNow.add(m.userId);
  }
  const leaveNow = new Set(leave.map((l) => `${l.workspaceId}:${l.userId}`));
  let changed = 0;
  for (const m of members) {
    const next = autoPresence({ current: m.presence as Presence, auto: m.auto, inMeeting: meetingNow.has(m.userId), onLeave: leaveNow.has(`${m.workspaceId}:${m.userId}`) });
    if (!next) continue;
    await db.update(s.membership).set({ presence: next.presence, presenceAuto: next.auto }).where(eq(s.membership.id, m.id));
    changed++;
  }
  return changed;
}

defineJob({ name: "presence", everyMs: 60_000, lockId: 73105, run: async () => void (await syncPresence()) });
