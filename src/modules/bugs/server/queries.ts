import "server-only";
import { alias } from "drizzle-orm/pg-core";
import { and, asc, desc, eq, ilike, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import { db, schema as s } from "@/server/db";
import { can, ForbiddenError } from "@/server/rbac/can";
import type { CurrentMember } from "@/server/session";
import { scopeProjects } from "@/modules/projects/server/queries";

export const SEVERITIES = ["critical", "high", "medium", "low"] as const;
export type Severity = (typeof SEVERITIES)[number];
export const STATUS_GROUPS = {
  active: { label: "Open + in progress", statuses: ["open", "in_progress"] },
  fixed: { label: "Fixed", statuses: ["fixed", "verified"] },
  closed: { label: "Won't fix / closed", statuses: ["closed"] },
  all: { label: "Any status", statuses: ["open", "in_progress", "fixed", "verified", "closed"] },
} as const;
export type StatusGroup = keyof typeof STATUS_GROUPS;

export type BugFilters = { severity?: Severity | null; group?: StatusGroup; projectId?: string | null; q?: string | null; mine?: boolean };

const reporter = alias(s.user, "reporter");
const assignee = alias(s.user, "assignee");

/** Bugs in projects I can see, plus project-less bugs for anyone with bug:view. */
function visible(me: CurrentMember): SQL {
  const scope = scopeProjects(me);
  return and(eq(s.bug.workspaceId, me.workspaceId), or(isNull(s.bug.projectId), scope ? and(sql`${s.bug.projectId} is not null`, scope) : sql`true`))!;
}

function where(me: CurrentMember, f: BugFilters, withSeverity = true) {
  const q = f.q?.trim();
  const num = q?.match(/^(?:BUG-)?(\d+)$/i)?.[1];
  return and(
    visible(me),
    inArray(s.bug.status, [...STATUS_GROUPS[f.group ?? "active"].statuses]),
    withSeverity && f.severity ? eq(s.bug.severity, f.severity) : undefined,
    f.projectId ? eq(s.bug.projectId, f.projectId) : undefined,
    f.mine ? eq(s.bug.assigneeId, me.userId) : undefined,
    q ? (num ? eq(s.bug.number, Number(num)) : ilike(s.bug.title, `%${q}%`)) : undefined,
  );
}

export async function listBugs(me: CurrentMember, f: BugFilters) {
  if (!can(me, "bug:view")) throw new ForbiddenError("bug:view");
  const [rows, counts] = await Promise.all([
    db
      .select({
        b: s.bug,
        projectName: s.project.name,
        assigneeName: assignee.name,
        assigneeImage: assignee.image,
        reporterName: reporter.name,
      })
      .from(s.bug)
      .leftJoin(s.project, eq(s.project.id, s.bug.projectId))
      .leftJoin(assignee, eq(assignee.id, s.bug.assigneeId))
      .leftJoin(reporter, eq(reporter.id, s.bug.reporterId))
      .where(where(me, f))
      .orderBy(sql`case ${s.bug.severity} when 'critical' then 0 when 'high' then 1 when 'medium' then 2 else 3 end`, asc(s.bug.priority), desc(s.bug.createdAt))
      .limit(500),
    db
      .select({ severity: s.bug.severity, n: sql<number>`count(*)::int` })
      .from(s.bug)
      .leftJoin(s.project, eq(s.project.id, s.bug.projectId))
      .where(where(me, f, false))
      .groupBy(s.bug.severity),
  ]);
  return {
    bugs: rows.map((r) => ({ ...r.b, projectName: r.projectName, assigneeName: r.assigneeName, assigneeImage: r.assigneeImage, reporterName: r.reporterName })),
    counts: Object.fromEntries(SEVERITIES.map((sv) => [sv, counts.find((c) => c.severity === sv)?.n ?? 0])) as Record<Severity, number>,
  };
}

export type BugRow = Awaited<ReturnType<typeof listBugs>>["bugs"][number];

export async function getBug(me: CurrentMember, id: string) {
  const [r] = await db
    .select({ b: s.bug, projectName: s.project.name, projectClientId: s.project.clientId, assigneeName: assignee.name, assigneeImage: assignee.image, reporterName: reporter.name, reporterImage: reporter.image })
    .from(s.bug)
    .leftJoin(s.project, eq(s.project.id, s.bug.projectId))
    .leftJoin(assignee, eq(assignee.id, s.bug.assigneeId))
    .leftJoin(reporter, eq(reporter.id, s.bug.reporterId))
    .where(and(eq(s.bug.id, id), visible(me)));
  if (!r) return null;
  const [files, comments, task, history, incident] = await Promise.all([
    db.select().from(s.attachment).where(and(eq(s.attachment.entityType, "bug"), eq(s.attachment.entityId, id))).orderBy(asc(s.attachment.createdAt)),
    db
      .select({ c: s.comment, name: s.user.name, image: s.user.image })
      .from(s.comment)
      .leftJoin(s.user, eq(s.user.id, s.comment.authorId))
      .where(and(eq(s.comment.entityType, "bug"), eq(s.comment.entityId, id), can(me, "comment:view_internal") ? undefined : eq(s.comment.internal, false)))
      .orderBy(asc(s.comment.createdAt)),
    r.b.linkedTaskId ? db.select({ id: s.task.id, number: s.task.number, title: s.task.title, projectId: s.task.projectId }).from(s.task).where(eq(s.task.id, r.b.linkedTaskId)) : Promise.resolve([]),
    db
      .select({ a: s.activityLog, name: s.user.name })
      .from(s.activityLog)
      .leftJoin(s.user, eq(s.user.id, s.activityLog.actorId))
      .where(and(eq(s.activityLog.entityType, "bug"), eq(s.activityLog.entityId, id)))
      .orderBy(desc(s.activityLog.createdAt))
      .limit(20),
    db.select({ id: s.incident.id, status: s.incident.status }).from(s.incident).where(eq(s.incident.bugId, id)).orderBy(desc(s.incident.startedAt)).limit(1),
  ]);
  return {
    ...r.b,
    projectName: r.projectName,
    assigneeName: r.assigneeName,
    assigneeImage: r.assigneeImage,
    reporterName: r.reporterName,
    reporterImage: r.reporterImage,
    files,
    comments,
    task: task[0] ?? null,
    history,
    incident: incident[0] ?? null,
  };
}

export type BugDetail = NonNullable<Awaited<ReturnType<typeof getBug>>>;

export async function openCriticalBugs(me: CurrentMember) {
  if (!can(me, "bug:view")) return [];
  return db
    .select({ id: s.bug.id, number: s.bug.number, title: s.bug.title, projectName: s.project.name, projectId: s.bug.projectId })
    .from(s.bug)
    .leftJoin(s.project, eq(s.project.id, s.bug.projectId))
    .where(and(visible(me), eq(s.bug.severity, "critical"), inArray(s.bug.status, ["open", "in_progress"])))
    .orderBy(desc(s.bug.createdAt));
}
