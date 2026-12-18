import { and, eq, gte, isNull, lt, or, isNotNull } from "drizzle-orm";
import { buildIcs, type IcsEvent } from "@/lib/ics";
import { occurrences } from "@/modules/calendar/range";
import { db, schema as s } from "@/server/db";
import { verifyFeedToken } from "@/server/feed-token";

const DAY = 86_400_000;

/** Personal read-only calendar feed: my meetings, my task due dates, my leave and studio holidays. */
export async function GET(_req: Request, ctx: RouteContext<"/api/calendar/feed/[token]">) {
  const { token } = await ctx.params;
  const userId = verifyFeedToken(token.replace(/\.ics$/, ""));
  if (!userId) return new Response("Not found", { status: 404 });
  const [m] = await db.select({ workspaceId: s.membership.workspaceId }).from(s.membership).where(and(eq(s.membership.userId, userId), eq(s.membership.active, true)));
  if (!m) return new Response("Not found", { status: 404 });

  const now = Date.now();
  const from = new Date(now - 30 * DAY);
  const to = new Date(now + 120 * DAY);
  const app = process.env.BETTER_AUTH_URL ?? "http://localhost:3000";

  const [meetings, tasks, events] = await Promise.all([
    db
      .select({ m: s.meeting })
      .from(s.meetingAttendee)
      .innerJoin(s.meeting, eq(s.meeting.id, s.meetingAttendee.meetingId))
      .where(and(eq(s.meetingAttendee.userId, userId), lt(s.meeting.startsAt, to), or(gte(s.meeting.endsAt, from), isNotNull(s.meeting.recurrence)))),
    db
      .select({ id: s.task.id, title: s.task.title, number: s.task.number, dueAt: s.task.dueAt, projectId: s.task.projectId })
      .from(s.task)
      .where(and(eq(s.task.assigneeId, userId), isNull(s.task.deletedAt), isNull(s.task.completedAt), gte(s.task.dueAt, from), lt(s.task.dueAt, to))),
    db
      .select()
      .from(s.calendarEvent)
      .where(and(eq(s.calendarEvent.workspaceId, m.workspaceId), or(eq(s.calendarEvent.userId, userId), eq(s.calendarEvent.kind, "holiday")), lt(s.calendarEvent.startsAt, to), gte(s.calendarEvent.endsAt, from))),
  ]);

  const out: IcsEvent[] = [];
  for (const { m: mt } of meetings) {
    const len = mt.endsAt.getTime() - mt.startsAt.getTime();
    for (const st of occurrences(mt.startsAt, mt.endsAt, mt.recurrence, from, to))
      out.push({ uid: `${mt.id}-${st.getTime()}@karmathalo`, start: st, end: new Date(st.getTime() + len), title: mt.title, location: mt.location ?? mt.videoUrl, url: `${app}/calendar/meetings/${mt.id}`, description: mt.agenda });
  }
  for (const t of tasks)
    out.push({ uid: `task-${t.id}@karmathalo`, start: t.dueAt!, end: t.dueAt!, allDay: true, title: `Due: ${t.title} (T-${t.number})`, url: t.projectId ? `${app}/projects/${t.projectId}/board?task=${t.id}` : `${app}/my-work` });
  for (const e of events) out.push({ uid: `ev-${e.id}@karmathalo`, start: e.startsAt, end: e.endsAt, allDay: true, title: e.title });

  return new Response(buildIcs(out, { name: "Karma Thalo" }), {
    headers: { "Content-Type": "text/calendar; charset=utf-8", "Cache-Control": "private, max-age=300" },
  });
}
