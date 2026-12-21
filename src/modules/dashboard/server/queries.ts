import { totalsByCurrency } from "@/lib/currency";
import { endOfLocalDay } from "@/lib/schedule";
import "server-only";
import { and, asc, eq, gte, inArray, isNotNull, isNull, lte, ne, or, sql } from "drizzle-orm";
import { occurrences } from "@/modules/calendar/range";
import { db, schema as s } from "@/server/db";
import { can } from "@/server/rbac/can";
import type { CurrentMember } from "@/server/session";

const STATE_RANK = { critical: 0, at_risk: 1, on_hold: 2, on_track: 3, done: 4 } as const;

export type RunningProject = Awaited<ReturnType<typeof getDashboard>>["running"][number];

/** Everything the home dashboard shows, scoped to what `me` may see. */
export async function getDashboard(me: CurrentMember, now = new Date()) {
  const ws = me.workspaceId;
  const seesAll = can(me, "project:view_all");
  const seesValue = can(me, "project:view_value");
  const myProjectIds = [...(me.projectIds ?? [])];

  // Projects in scope (managers: all; members: their own). Empty list => no project rows.
  const projectScope = seesAll ? undefined : myProjectIds.length ? inArray(s.project.id, myProjectIds) : sql`false`;

  const projects = await db
    .select({
      id: s.project.id,
      name: s.project.name,
      clientName: s.client.name,
      leadName: s.user.name,
      leadImage: s.user.image,
      valueCents: s.project.valueCents,
      currency: s.project.currency,
      state: s.project.state,
      dueDate: s.project.dueDate,
      completedAt: s.project.completedAt,
      completionOverride: s.project.completionOverride,
    })
    .from(s.project)
    .leftJoin(s.client, eq(s.client.id, s.project.clientId))
    .leftJoin(s.user, eq(s.user.id, s.project.leadId))
    .where(and(eq(s.project.workspaceId, ws), isNull(s.project.deletedAt), projectScope));

  const ids = projects.map((p) => p.id);

  const [taskCounts, stages] = ids.length
    ? await Promise.all([
        db
          .select({
            projectId: s.task.projectId,
            total: sql<number>`count(*)::int`,
            done: sql<number>`count(*) filter (where ${s.status.isDone})::int`,
          })
          .from(s.task)
          .innerJoin(s.status, eq(s.status.id, s.task.statusId))
          .where(and(eq(s.task.workspaceId, ws), inArray(s.task.projectId, ids), isNull(s.task.deletedAt)))
          .groupBy(s.task.projectId),
        db
          .select({
            projectId: s.projectStage.projectId,
            name: s.projectStage.name,
            order: s.projectStage.order,
            status: s.projectStage.status,
            note: s.projectStage.note,
            ownerName: s.user.name,
            ownerImage: s.user.image,
          })
          .from(s.projectStage)
          .leftJoin(s.user, eq(s.user.id, s.projectStage.ownerId))
          .where(and(eq(s.projectStage.workspaceId, ws), inArray(s.projectStage.projectId, ids)))
          .orderBy(asc(s.projectStage.order)),
      ])
    : [[], []];

  const running = projects
    .filter((p) => p.state !== "done")
    .map((p) => {
      const tc = taskCounts.find((t) => t.projectId === p.id);
      const completion = p.completionOverride ?? (tc && tc.total ? Math.round((tc.done / tc.total) * 100) : 0);
      const ps = stages.filter((st) => st.projectId === p.id);
      const idx = ps.findIndex((st) => st.status !== "done");
      const current = idx >= 0 ? ps[idx] : ps.at(-1);
      const daysLate = p.dueDate && p.dueDate < now ? Math.ceil((now.getTime() - p.dueDate.getTime()) / 86_400_000) : 0;
      return {
        ...p,
        valueCents: seesValue ? p.valueCents : null,
        completion,
        daysLate,
        step: current
          ? {
              name: current.name,
              number: (idx >= 0 ? idx : ps.length - 1) + 1,
              total: ps.length,
              ownerName: current.ownerName,
              ownerImage: current.ownerImage,
              note: current.note,
              blocked: current.status === "blocked",
            }
          : null,
      };
    })
    .sort((a, b) => STATE_RANK[a.state] - STATE_RANK[b.state] || (a.dueDate?.getTime() ?? Infinity) - (b.dueDate?.getTime() ?? Infinity));

  // Critical bugs (open) within scope.
  const criticalBugs = await db
    .select({
      id: s.bug.id,
      number: s.bug.number,
      title: s.bug.title,
      assigneeName: s.user.name,
      fixBy: s.bug.fixBy,
      projectId: s.bug.projectId,
    })
    .from(s.bug)
    .leftJoin(s.user, eq(s.user.id, s.bug.assigneeId))
    .where(
      and(
        eq(s.bug.workspaceId, ws),
        eq(s.bug.severity, "critical"),
        inArray(s.bug.status, ["open", "in_progress"]),
        seesAll
          ? undefined
          : myProjectIds.length
            ? or(inArray(s.bug.projectId, myProjectIds), isNull(s.bug.projectId))
            : isNull(s.bug.projectId),
      ),
    );

  const openIncidents = await db
    .select({ id: s.incident.id, title: s.incident.title, severity: s.incident.severity })
    .from(s.incident)
    .where(and(eq(s.incident.workspaceId, ws), ne(s.incident.status, "resolved")));

  const criticalProjects = running.filter((p) => p.state === "critical");

  const startOfYear = new Date(Date.UTC(now.getUTCFullYear(), 0, 1));
  const totals = totalsByCurrency(running, me.currency);
  const portfolio = {
    total: projects.length,
    completedThisYear: projects.filter((p) => p.completedAt && p.completedAt >= startOfYear).length,
    running: running.length,
    onTrack: running.filter((p) => p.state === "on_track").length,
    atRisk: running.filter((p) => p.state === "at_risk").length,
    critical: criticalBugs.length + criticalProjects.length,
    criticalBugs: criticalBugs.length,
    criticalProjects: criticalProjects.length,
    // Per currency: rupees and dollars are never added together.
    valueCents: seesValue ? totals[0]!.cents : null,
    currency: me.currency,
    otherTotals: seesValue ? totals.slice(1) : [],
    avgCompletion: running.length ? Math.round(running.reduce((s2, p) => s2 + p.completion, 0) / running.length) : 0,
    blocked: running.filter((p) => p.step?.blocked).length,
  };

  // My tasks: open, due by end of today (overdue included).
  // "Today" ends at midnight in the member's own time zone.
  const [tzRow] = await db.select({ tz: s.user.timezone }).from(s.user).where(eq(s.user.id, me.userId));
  const endOfToday = endOfLocalDay(new Date(now), tzRow?.tz || "UTC");
  const myTasks = await db
    .select({
      id: s.task.id,
      title: s.task.title,
      priority: s.task.priority,
      dueAt: s.task.dueAt,
      projectName: s.project.name,
    })
    .from(s.task)
    .innerJoin(s.status, eq(s.status.id, s.task.statusId))
    .leftJoin(s.project, eq(s.project.id, s.task.projectId))
    .where(
      and(
        eq(s.task.workspaceId, ws),
        eq(s.task.assigneeId, me.userId),
        eq(s.status.isDone, false),
        isNull(s.task.deletedAt),
        lte(s.task.dueAt, endOfToday),
      ),
    )
    .orderBy(asc(s.task.dueAt))
    .limit(6);

  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const meetingRows = await db
    .select({
      id: s.meeting.id,
      title: s.meeting.title,
      kind: s.meeting.kind,
      startsAt: s.meeting.startsAt,
      endsAt: s.meeting.endsAt,
      location: s.meeting.location,
      videoUrl: s.meeting.videoUrl,
      recurrence: s.meeting.recurrence,
    })
    .from(s.meeting)
    .innerJoin(s.meetingAttendee, eq(s.meetingAttendee.meetingId, s.meeting.id))
    .where(
      and(
        eq(s.meeting.workspaceId, ws),
        eq(s.meetingAttendee.userId, me.userId),
        lte(s.meeting.startsAt, endOfToday),
        or(gte(s.meeting.startsAt, startOfToday), isNotNull(s.meeting.recurrence)),
      ),
    );
  // Recurring meetings (stand-ups) appear on every matching day.
  const meetings = meetingRows
    .flatMap((m) =>
      occurrences(m.startsAt, m.endsAt, m.recurrence, startOfToday, endOfToday).map((st) => ({
        ...m,
        startsAt: st,
        endsAt: new Date(st.getTime() + (m.endsAt.getTime() - m.startsAt.getTime())),
      })),
    )
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());

  const team = await db
    .select({
      id: s.user.id,
      name: s.user.name,
      image: s.user.image,
      presence: s.membership.presence,
      startDate: s.membership.startDate,
      title: s.membership.title,
    })
    .from(s.membership)
    .innerJoin(s.user, eq(s.user.id, s.membership.userId))
    .innerJoin(s.role, eq(s.role.id, s.membership.roleId))
    .where(and(eq(s.membership.workspaceId, ws), eq(s.membership.active, true), ne(s.role.key, "client")))
    .orderBy(asc(s.user.name));

  const [announcement] = await db
    .select({
      id: s.announcement.id,
      title: s.announcement.title,
      body: s.announcement.body,
      kudos: s.announcement.kudos,
      authorName: s.user.name,
    })
    .from(s.announcement)
    .leftJoin(s.user, eq(s.user.id, s.announcement.authorId))
    .where(and(eq(s.announcement.workspaceId, ws), eq(s.announcement.pinned, true)))
    .limit(1);

  return {
    seesValue,
    seesAll,
    portfolio,
    running,
    critical: { bugs: criticalBugs, projects: criticalProjects, incidents: openIncidents },
    myTasks,
    meetings,
    team: team.map((t) => ({
      ...t,
      isNew: Boolean(t.startDate && now.getTime() - t.startDate.getTime() < 14 * 86_400_000),
      day: t.startDate ? Math.max(1, Math.ceil((now.getTime() - t.startDate.getTime()) / 86_400_000)) : null,
    })),
    announcement: announcement ?? null,
  };
}

/** Same project scope as the dashboard banner: all bugs with view_all, else bugs on my projects or on no project. */
function bugScope(me: CurrentMember) {
  if (can(me, "project:view_all")) return undefined;
  const ids = [...(me.projectIds ?? [])];
  return ids.length ? or(inArray(s.bug.projectId, ids), isNull(s.bug.projectId)) : isNull(s.bug.projectId);
}

export async function getSidebarCounts(me: CurrentMember) {
  const [[bugs], [incidents], [inbox]] = await Promise.all([
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(s.bug)
      .where(and(eq(s.bug.workspaceId, me.workspaceId), eq(s.bug.severity, "critical"), inArray(s.bug.status, ["open", "in_progress"]), bugScope(me))),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(s.incident)
      .where(and(eq(s.incident.workspaceId, me.workspaceId), ne(s.incident.status, "resolved"))),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(s.notification)
      .where(and(eq(s.notification.userId, me.userId), eq(s.notification.workspaceId, me.workspaceId), isNull(s.notification.readAt), isNull(s.notification.archivedAt))),
  ]);
  return { criticalBugs: can(me, "bug:view") ? (bugs?.n ?? 0) : 0, openIncidents: incidents?.n ?? 0, inbox: inbox?.n ?? 0 };
}
