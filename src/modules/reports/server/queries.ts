import "server-only";
import { type AnyColumn, and, eq, gte, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { burndown, median, onTimeRate, perWeek, weekIndex, weekStarts } from "@/lib/reports";
import { scopeProjects } from "@/modules/projects/server/queries";
import { db, schema as s } from "@/server/db";
import { can } from "@/server/rbac/can";
import type { CurrentMember } from "@/server/session";

export const RANGES = [4, 8, 12, 26] as const;
export type Range = (typeof RANGES)[number];
const DAY = 86_400_000;

/** Projects this person may report on (all with view_all, else their own). */
async function projectsInScope(me: CurrentMember) {
  return db
    .select({ id: s.project.id, name: s.project.name, state: s.project.state, valueCents: s.project.valueCents, currency: s.project.currency, clientName: s.client.name, completedAt: s.project.completedAt })
    .from(s.project)
    .leftJoin(s.client, eq(s.client.id, s.project.clientId))
    .where(and(eq(s.project.workspaceId, me.workspaceId), isNull(s.project.deletedAt), scopeProjects(me)));
}

export async function getReports(me: CurrentMember, weeks: Range, burndownProjectId: string | null, now = new Date()) {
  const ws = me.workspaceId;
  const starts = weekStarts(now, weeks);
  const from = starts[0]!;
  const projects = await projectsInScope(me);
  const ids = projects.map((p) => p.id);
  const inProjects = (col: AnyColumn) => (ids.length ? inArray(col, ids) : sql`false`);

  const [tasks, people, time, bugs, incidents, leads] = await Promise.all([
    db
      .select({ projectId: s.task.projectId, assigneeId: s.task.assigneeId, createdAt: s.task.createdAt, completedAt: s.task.completedAt, dueAt: s.task.dueAt, done: s.status.isDone })
      .from(s.task)
      .innerJoin(s.status, eq(s.status.id, s.task.statusId))
      .where(and(eq(s.task.workspaceId, ws), isNull(s.task.deletedAt), isNull(s.task.parentId), inProjects(s.task.projectId))),
    db
      .select({ id: s.user.id, name: s.user.name, image: s.user.image })
      .from(s.membership)
      .innerJoin(s.user, eq(s.user.id, s.membership.userId))
      .where(and(eq(s.membership.workspaceId, ws), eq(s.membership.active, true), isNull(s.membership.clientId))),
    db
      .select({ projectId: s.timeEntry.projectId, minutes: sql<number>`sum(${s.timeEntry.minutes})::int` })
      .from(s.timeEntry)
      .where(and(eq(s.timeEntry.workspaceId, ws), gte(s.timeEntry.startedAt, from), inProjects(s.timeEntry.projectId)))
      .groupBy(s.timeEntry.projectId),
    can(me, "bug:view")
      ? db
          .select({ severity: s.bug.severity, createdAt: s.bug.createdAt })
          .from(s.bug)
          .where(and(eq(s.bug.workspaceId, ws), gte(s.bug.createdAt, from), ids.length ? or(inArray(s.bug.projectId, ids), isNull(s.bug.projectId)) : isNull(s.bug.projectId)))
      : Promise.resolve(null),
    db
      .select({ severity: s.incident.severity, startedAt: s.incident.startedAt, resolvedAt: s.incident.resolvedAt })
      .from(s.incident)
      .where(and(eq(s.incident.workspaceId, ws), gte(s.incident.startedAt, from))),
    can(me, "lead:view")
      ? db
          .select({ status: s.clientLead.status, n: sql<number>`count(*)::int` })
          .from(s.clientLead)
          .where(eq(s.clientLead.workspaceId, ws))
          .groupBy(s.clientLead.status)
      : Promise.resolve(null),
  ]);

  const nowMs = now.getTime();
  const finished = tasks.filter((t) => t.done && t.completedAt && t.completedAt >= from);
  const throughput = perWeek(starts, finished.map((t) => t.completedAt));
  // Median days from created to done, per week the task finished in.
  const cycleDays = starts.map((_, i) => {
    const m = median(finished.filter((t) => weekIndex(starts, t.completedAt!) === i).map((t) => (t.completedAt!.getTime() - t.createdAt.getTime()) / DAY));
    return m === null ? null : Math.round(m * 10) / 10;
  });

  const workload = people
    .map((p) => {
      const mine = tasks.filter((t) => t.assigneeId === p.id);
      const open = mine.filter((t) => !t.done);
      return {
        ...p,
        open: open.length,
        overdue: open.filter((t) => t.dueAt && t.dueAt.getTime() < nowMs).length,
        finished: mine.filter((t) => t.done && t.completedAt && t.completedAt >= from).length,
      };
    })
    .filter((p) => p.open || p.finished)
    .sort((a, b) => b.open - a.open);

  const byId = Object.fromEntries(projects.map((p) => [p.id, p]));
  const timeRows = time
    .filter((t) => t.projectId)
    .map((t) => ({ project: byId[t.projectId!]?.name ?? "—", client: byId[t.projectId!]?.clientName ?? "Internal", minutes: t.minutes }))
    .sort((a, b) => b.minutes - a.minutes);
  const timeByClient = Object.entries(
    timeRows.reduce<Record<string, number>>((acc, r) => ((acc[r.client] = (acc[r.client] ?? 0) + r.minutes), acc), {}),
  )
    .map(([client, minutes]) => ({ client, minutes }))
    .sort((a, b) => b.minutes - a.minutes);

  const seesValue = can(me, "project:view_value");
  const STATES = ["on_track", "at_risk", "critical", "on_hold", "done"] as const;
  const valueByState = seesValue
    ? STATES.map((state) => {
        // Only the workspace currency: rupees and dollars can't share one bar.
        const ps = projects.filter((p) => p.state === state && p.valueCents && p.currency === me.currency);
        return { state, projects: ps.length, cents: ps.reduce((n, p) => n + (p.valueCents ?? 0), 0) };
      })
    : null;

  const SEV = ["critical", "high", "medium", "low"] as const;
  const bugsBySeverity = bugs ? SEV.map((sev) => ({ severity: sev, weeks: perWeek(starts, bugs.filter((b) => b.severity === sev).map((b) => b.createdAt)) })) : null;

  const resolved = incidents.filter((i) => i.resolvedAt);
  const incidentStats = {
    count: incidents.length,
    open: incidents.length - resolved.length,
    medianMinutes: median(resolved.map((i) => (i.resolvedAt!.getTime() - i.startedAt.getTime()) / 60_000)),
    weeks: perWeek(starts, incidents.map((i) => i.startedAt)),
  };

  const LEAD = ["willing", "satisfied", "not_satisfied"] as const;
  const leadPipeline = leads ? LEAD.map((st) => ({ status: st, n: leads.find((l) => l.status === st)?.n ?? 0 })) : null;

  const running = projects.filter((p) => !p.completedAt);
  const bdProject = (burndownProjectId && byId[burndownProjectId]) || running[0] || null;
  const burn = bdProject ? burndown(starts, tasks.filter((t) => t.projectId === bdProject.id)) : null;

  return {
    weeks: starts,
    throughput,
    cycleDays,
    medianCycle: median(finished.map((t) => (t.completedAt!.getTime() - t.createdAt.getTime()) / DAY)),
    workload,
    timeRows,
    timeByClient,
    valueByState,
    currency: me.currency,
    otherCurrencyProjects: seesValue ? projects.filter((p) => p.valueCents && p.currency !== me.currency).length : 0,
    bugsBySeverity,
    incidentStats,
    leadPipeline,
    burndown: bdProject && burn ? { project: { id: bdProject.id, name: bdProject.name }, open: burn } : null,
    projects: running.map((p) => ({ id: p.id, name: p.name })),
  };
}

/** One person's track record: visible to themselves and to anyone with report:view (DECISIONS #29). */
export async function getTrackRecord(me: CurrentMember, userId: string, now = new Date()) {
  if (me.userId !== userId && !can(me, "report:view")) return null;
  const [person] = await db
    .select({ id: s.user.id, name: s.user.name, image: s.user.image, title: s.membership.title, startDate: s.membership.startDate, role: s.role.name })
    .from(s.membership)
    .innerJoin(s.user, eq(s.user.id, s.membership.userId))
    .innerJoin(s.role, eq(s.role.id, s.membership.roleId))
    .where(and(eq(s.membership.workspaceId, me.workspaceId), eq(s.membership.userId, userId)));
  if (!person) return null;
  const starts = weekStarts(now, 12);
  const from = starts[0]!;
  const [tasks, time, bugsFixed, steps, activity] = await Promise.all([
    db
      .select({ id: s.task.id, title: s.task.title, number: s.task.number, projectId: s.task.projectId, projectName: s.project.name, completedAt: s.task.completedAt, dueAt: s.task.dueAt, done: s.status.isDone })
      .from(s.task)
      .innerJoin(s.status, eq(s.status.id, s.task.statusId))
      .leftJoin(s.project, eq(s.project.id, s.task.projectId))
      .where(and(eq(s.task.workspaceId, me.workspaceId), eq(s.task.assigneeId, userId), isNull(s.task.deletedAt))),
    db
      .select({ minutes: sql<number>`coalesce(sum(${s.timeEntry.minutes}), 0)::int` })
      .from(s.timeEntry)
      .where(and(eq(s.timeEntry.workspaceId, me.workspaceId), eq(s.timeEntry.userId, userId), gte(s.timeEntry.startedAt, from))),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(s.bug)
      .where(and(eq(s.bug.workspaceId, me.workspaceId), eq(s.bug.assigneeId, userId), inArray(s.bug.status, ["fixed", "verified", "closed"]))),
    db
      .select({ name: s.projectStage.name, status: s.projectStage.status, projectName: s.project.name, projectId: s.project.id })
      .from(s.projectStage)
      .innerJoin(s.project, eq(s.project.id, s.projectStage.projectId))
      .where(and(eq(s.projectStage.workspaceId, me.workspaceId), eq(s.projectStage.ownerId, userId), isNull(s.project.deletedAt))),
    db
      .select({ action: s.activityLog.action, entityType: s.activityLog.entityType, createdAt: s.activityLog.createdAt })
      .from(s.activityLog)
      .where(and(eq(s.activityLog.workspaceId, me.workspaceId), eq(s.activityLog.actorId, userId), isNotNull(s.activityLog.createdAt)))
      .orderBy(sql`${s.activityLog.createdAt} desc`)
      .limit(12),
  ]);
  const done = tasks.filter((t) => t.done && t.completedAt);
  const recent = done.filter((t) => t.completedAt! >= from);
  return {
    person,
    weeks: starts,
    finishedPerWeek: perWeek(starts, recent.map((t) => t.completedAt)),
    finished12w: recent.length,
    finishedAll: done.length,
    open: tasks.filter((t) => !t.done).length,
    overdue: tasks.filter((t) => !t.done && t.dueAt && t.dueAt < now).length,
    onTime: onTimeRate(done),
    minutes12w: time[0]?.minutes ?? 0,
    bugsFixed: bugsFixed[0]?.n ?? 0,
    steps,
    recentDone: [...recent].sort((a, b) => b.completedAt!.getTime() - a.completedAt!.getTime()).slice(0, 8),
    activity,
  };
}
