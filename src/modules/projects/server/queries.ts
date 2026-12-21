import "server-only";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { db, schema as s } from "@/server/db";
import { ensureStatuses } from "@/server/statuses";
import { assertCan, can, ForbiddenError } from "@/server/rbac/can";
import type { Permission } from "@/server/rbac/permissions";
import type { CurrentMember } from "@/server/session";

/** Load a project in the caller's workspace and check `action` on it. Throws ForbiddenError otherwise. */
export async function loadProject(me: CurrentMember, projectId: string, action: Permission = "project:view") {
  const [p] = await db
    .select()
    .from(s.project)
    .where(and(eq(s.project.id, projectId), eq(s.project.workspaceId, me.workspaceId), isNull(s.project.deletedAt)))
    .limit(1);
  if (!p) throw new ForbiddenError(action);
  assertCan(me, action, { workspaceId: p.workspaceId, projectId: p.id, clientId: p.clientId });
  return p;
}

/** Same for a task: checks the task's project (or workspace for project-less tasks). */
export async function loadTask(me: CurrentMember, taskId: string, action: Permission = "task:view") {
  const [t] = await db
    .select()
    .from(s.task)
    .where(and(eq(s.task.id, taskId), eq(s.task.workspaceId, me.workspaceId), isNull(s.task.deletedAt)))
    .limit(1);
  if (!t) throw new ForbiddenError(action);
  if (t.projectId) {
    const [p] = await db.select({ clientId: s.project.clientId }).from(s.project).where(eq(s.project.id, t.projectId));
    assertCan(me, action, { workspaceId: t.workspaceId, projectId: t.projectId, clientId: p?.clientId });
  } else if (!(can(me, action) && (t.assigneeId === me.userId || t.createdBy === me.userId || can(me, "project:view_all")))) {
    throw new ForbiddenError(action);
  }
  return t;
}

export async function getStatuses(workspaceId: string) {
  await ensureStatuses(db, workspaceId);
  return db.select().from(s.status).where(eq(s.status.workspaceId, workspaceId)).orderBy(asc(s.status.order));
}

/** WHERE fragment limiting `project` rows to those the caller can see. */
export function scopeProjects(me: CurrentMember) {
  if (can(me, "project:view_all")) return undefined;
  const ids = [...(me.projectIds ?? [])];
  return ids.length ? inArray(s.project.id, ids) : sql`false`;
}

export async function listProjects(me: CurrentMember) {
  const seesValue = can(me, "project:view_value");
  const rows = await db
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
      completionOverride: s.project.completionOverride,
    })
    .from(s.project)
    .leftJoin(s.client, eq(s.client.id, s.project.clientId))
    .leftJoin(s.user, eq(s.user.id, s.project.leadId))
    .where(and(eq(s.project.workspaceId, me.workspaceId), isNull(s.project.deletedAt), scopeProjects(me)))
    .orderBy(asc(s.project.name));
  const ids = rows.map((r) => r.id);
  if (!ids.length) return [];
  const [counts, stages] = await Promise.all([
    db
      .select({ projectId: s.task.projectId, total: sql<number>`count(*)::int`, done: sql<number>`count(*) filter (where ${s.status.isDone})::int` })
      .from(s.task)
      .innerJoin(s.status, eq(s.status.id, s.task.statusId))
      .where(and(inArray(s.task.projectId, ids), isNull(s.task.deletedAt), isNull(s.task.parentId)))
      .groupBy(s.task.projectId),
    db
      .select({ projectId: s.projectStage.projectId, name: s.projectStage.name, status: s.projectStage.status, order: s.projectStage.order, ownerName: s.user.name, ownerImage: s.user.image })
      .from(s.projectStage)
      .leftJoin(s.user, eq(s.user.id, s.projectStage.ownerId))
      .where(inArray(s.projectStage.projectId, ids))
      .orderBy(asc(s.projectStage.order)),
  ]);
  return rows.map((r) => {
    const c = counts.find((x) => x.projectId === r.id);
    const ps = stages.filter((x) => x.projectId === r.id);
    const idx = ps.findIndex((x) => x.status !== "done");
    return {
      ...r,
      valueCents: seesValue ? r.valueCents : null,
      completion: r.completionOverride ?? (c?.total ? Math.round((c.done / c.total) * 100) : 0),
      stage: idx >= 0 ? { ...ps[idx]!, number: idx + 1, total: ps.length } : null,
    };
  });
}

export async function getProjectDetail(me: CurrentMember, projectId: string) {
  const p = await loadProject(me, projectId);
  const [client, lead, stages, members, statuses, labels] = await Promise.all([
    p.clientId ? db.select().from(s.client).where(eq(s.client.id, p.clientId)).then((r) => r[0] ?? null) : null,
    p.leadId ? db.select({ id: s.user.id, name: s.user.name, image: s.user.image }).from(s.user).where(eq(s.user.id, p.leadId)).then((r) => r[0] ?? null) : null,
    db
      .select({
        id: s.projectStage.id,
        name: s.projectStage.name,
        order: s.projectStage.order,
        status: s.projectStage.status,
        note: s.projectStage.note,
        dueDate: s.projectStage.dueDate,
        ownerId: s.projectStage.ownerId,
        ownerName: s.user.name,
        ownerImage: s.user.image,
      })
      .from(s.projectStage)
      .leftJoin(s.user, eq(s.user.id, s.projectStage.ownerId))
      .where(eq(s.projectStage.projectId, projectId))
      .orderBy(asc(s.projectStage.order)),
    db
      .select({ id: s.user.id, name: s.user.name, image: s.user.image })
      .from(s.projectMember)
      .innerJoin(s.user, eq(s.user.id, s.projectMember.userId))
      .where(eq(s.projectMember.projectId, projectId))
      .orderBy(asc(s.user.name)),
    getStatuses(me.workspaceId),
    db.select().from(s.label).where(eq(s.label.workspaceId, me.workspaceId)),
  ]);
  return { project: { ...p, valueCents: can(me, "project:view_value") ? p.valueCents : null }, client, lead, stages, members, statuses, labels };
}

export type TaskFilters = { assignee?: string; priority?: string; q?: string; label?: string };

export async function getProjectTasks(me: CurrentMember, projectId: string, f: TaskFilters = {}) {
  await loadProject(me, projectId);
  const rows = await db
    .select({
      id: s.task.id,
      number: s.task.number,
      title: s.task.title,
      statusId: s.task.statusId,
      assigneeId: s.task.assigneeId,
      assigneeName: s.user.name,
      assigneeImage: s.user.image,
      priority: s.task.priority,
      dueAt: s.task.dueAt,
      startAt: s.task.startAt,
      position: s.task.position,
      clientVisible: s.task.clientVisible,
      checklist: s.task.checklist,
      parentId: s.task.parentId,
      estimateMin: s.task.estimateMin,
      completedAt: s.task.completedAt,
    })
    .from(s.task)
    .leftJoin(s.user, eq(s.user.id, s.task.assigneeId))
    .where(
      and(
        eq(s.task.projectId, projectId),
        isNull(s.task.deletedAt),
        f.assignee ? eq(s.task.assigneeId, f.assignee === "me" ? me.userId : f.assignee) : undefined,
        f.priority ? eq(s.task.priority, f.priority as "high") : undefined,
        f.q ? sql`${s.task.title} ilike ${"%" + f.q + "%"}` : undefined,
        f.label ? sql`exists (select 1 from task_label tl where tl.task_id = ${s.task.id} and tl.label_id = ${f.label})` : undefined,
      ),
    )
    .orderBy(asc(s.task.position), asc(s.task.createdAt));

  const ids = rows.map((r) => r.id);
  const [labels, comments, deps] = ids.length
    ? await Promise.all([
        db.select({ taskId: s.taskLabel.taskId, id: s.label.id, name: s.label.name, color: s.label.color }).from(s.taskLabel).innerJoin(s.label, eq(s.label.id, s.taskLabel.labelId)).where(inArray(s.taskLabel.taskId, ids)),
        db
          .select({ id: s.comment.entityId, n: sql<number>`count(*)::int` })
          .from(s.comment)
          .where(and(eq(s.comment.entityType, "task"), inArray(s.comment.entityId, ids)))
          .groupBy(s.comment.entityId),
        db.select().from(s.taskDependency).where(inArray(s.taskDependency.taskId, ids)),
      ])
    : [[], [], []];
  return rows.map((r) => ({
    ...r,
    labels: labels.filter((l) => l.taskId === r.id),
    comments: comments.find((c) => c.id === r.id)?.n ?? 0,
    subtasks: rows.filter((x) => x.parentId === r.id).length,
    dependsOn: deps.filter((d) => d.taskId === r.id).map((d) => d.dependsOnId),
  }));
}

export type ProjectTask = Awaited<ReturnType<typeof getProjectTasks>>[number];

export async function getTaskDetail(me: CurrentMember, taskId: string) {
  const t = await loadTask(me, taskId);
  const seeInternal = can(me, "comment:view_internal");
  const [comments, activity, attachments, time, deps, labels, subtasks] = await Promise.all([
    db
      .select({ id: s.comment.id, body: s.comment.body, internal: s.comment.internal, createdAt: s.comment.createdAt, authorName: s.user.name, authorImage: s.user.image })
      .from(s.comment)
      .leftJoin(s.user, eq(s.user.id, s.comment.authorId))
      .where(and(eq(s.comment.entityType, "task"), eq(s.comment.entityId, taskId), seeInternal ? undefined : eq(s.comment.internal, false)))
      .orderBy(asc(s.comment.createdAt)),
    db
      .select({ id: s.activityLog.id, action: s.activityLog.action, after: s.activityLog.after, createdAt: s.activityLog.createdAt, actorName: s.user.name })
      .from(s.activityLog)
      .leftJoin(s.user, eq(s.user.id, s.activityLog.actorId))
      .where(and(eq(s.activityLog.entityType, "task"), eq(s.activityLog.entityId, taskId)))
      .orderBy(desc(s.activityLog.createdAt))
      .limit(30),
    db.select().from(s.attachment).where(and(eq(s.attachment.entityType, "task"), eq(s.attachment.entityId, taskId))),
    db
      .select({ minutes: sql<number>`coalesce(sum(${s.timeEntry.minutes}),0)::int` })
      .from(s.timeEntry)
      .where(eq(s.timeEntry.taskId, taskId))
      .then((r) => r[0]?.minutes ?? 0),
    db
      .select({ id: s.task.id, number: s.task.number, title: s.task.title })
      .from(s.taskDependency)
      .innerJoin(s.task, eq(s.task.id, s.taskDependency.dependsOnId))
      .where(eq(s.taskDependency.taskId, taskId)),
    db.select({ id: s.label.id }).from(s.taskLabel).innerJoin(s.label, eq(s.label.id, s.taskLabel.labelId)).where(eq(s.taskLabel.taskId, taskId)),
    db.select({ id: s.task.id, title: s.task.title, statusId: s.task.statusId }).from(s.task).where(and(eq(s.task.parentId, taskId), isNull(s.task.deletedAt))),
  ]);
  return { task: t, comments, activity, attachments, minutesLogged: time, dependsOn: deps, labelIds: labels.map((l) => l.id), subtasks };
}

export async function getMyWork(me: CurrentMember) {
  return db
    .select({
      id: s.task.id,
      number: s.task.number,
      title: s.task.title,
      priority: s.task.priority,
      dueAt: s.task.dueAt,
      statusName: s.status.name,
      isDone: s.status.isDone,
      projectId: s.project.id,
      projectName: s.project.name,
    })
    .from(s.task)
    .innerJoin(s.status, eq(s.status.id, s.task.statusId))
    .leftJoin(s.project, eq(s.project.id, s.task.projectId))
    .where(and(eq(s.task.workspaceId, me.workspaceId), eq(s.task.assigneeId, me.userId), isNull(s.task.deletedAt), eq(s.status.isDone, false)))
    .orderBy(sql`${s.task.dueAt} asc nulls last`);
}

export async function listClientsAndPeople(workspaceId: string) {
  const [clients, people] = await Promise.all([
    db.select({ id: s.client.id, name: s.client.name }).from(s.client).where(and(eq(s.client.workspaceId, workspaceId), isNull(s.client.deletedAt))).orderBy(asc(s.client.name)),
    db
      .select({ id: s.user.id, name: s.user.name, image: s.user.image })
      .from(s.membership)
      .innerJoin(s.user, eq(s.user.id, s.membership.userId))
      .innerJoin(s.role, eq(s.role.id, s.membership.roleId))
      .where(and(eq(s.membership.workspaceId, workspaceId), eq(s.membership.active, true), sql`${s.role.key} <> 'client'`))
      .orderBy(asc(s.user.name)),
  ]);
  return { clients, people };
}

export async function getProjectActivity(me: CurrentMember, projectId: string) {
  await loadProject(me, projectId);
  return db
    .select({ id: s.activityLog.id, entityType: s.activityLog.entityType, action: s.activityLog.action, after: s.activityLog.after, createdAt: s.activityLog.createdAt, actorName: s.user.name, actorImage: s.user.image })
    .from(s.activityLog)
    .leftJoin(s.user, eq(s.user.id, s.activityLog.actorId))
    .where(
      and(
        eq(s.activityLog.workspaceId, me.workspaceId),
        sql`(${s.activityLog.entityId} = ${projectId} or ${s.activityLog.after}->>'projectId' = ${projectId})`,
      ),
    )
    .orderBy(desc(s.activityLog.createdAt))
    .limit(100);
}

export async function getProjectFiles(me: CurrentMember, projectId: string) {
  await loadProject(me, projectId);
  return db
    .select({ id: s.attachment.id, name: s.attachment.name, key: s.attachment.key, size: s.attachment.size, contentType: s.attachment.contentType, version: s.attachment.version, createdAt: s.attachment.createdAt, uploader: s.user.name, clientVisible: s.attachment.clientVisible })
    .from(s.attachment)
    .leftJoin(s.user, eq(s.user.id, s.attachment.uploadedBy))
    .where(eq(s.attachment.projectId, projectId))
    .orderBy(desc(s.attachment.createdAt));
}
