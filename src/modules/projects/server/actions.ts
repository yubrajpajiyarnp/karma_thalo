"use server";
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { run, UserError } from "@/server/action";
import { logActivity, notify } from "@/server/activity";
import { db, schema as s } from "@/server/db";
import { emit } from "@/server/events";
import { publish } from "@/server/realtime";
import { assertCan, can } from "@/server/rbac/can";
import { getCurrentMember, requirePermission } from "@/server/session";
import { ALLOWED_IMAGE_TYPES, MAX_UPLOAD_BYTES, putObject, wsKey } from "@/server/storage";
import { PROJECT_TEMPLATES, type TemplateKey } from "../templates";
import { loadProject, loadTask } from "./queries";

const id = z.string().min(1);
const optDate = z
  .string()
  .optional()
  .nullable()
  .transform((v) => (v ? new Date(v) : null));

function touch(projectId: string | null | undefined, workspaceId: string) {
  if (projectId) {
    revalidatePath(`/projects/${projectId}`, "layout");
    publish(`ws:${workspaceId}`, { type: "project.changed", id: projectId });
  }
  revalidatePath("/");
  revalidatePath("/my-work");
}

async function nextTaskNumber(workspaceId: string) {
  const [r] = await db.select({ n: sql<number>`coalesce(max(${s.task.number}),0)::int + 1` }).from(s.task).where(eq(s.task.workspaceId, workspaceId));
  return r!.n;
}

// ---------------- Projects ----------------

const ProjectInput = z.object({
  name: z.string().trim().min(2).max(120),
  clientId: z.string().optional().nullable(),
  leadId: z.string().optional().nullable(),
  value: z.coerce.number().min(0).max(100_000_000).optional().nullable(),
  currency: z.string().length(3).default("USD"),
  startDate: optDate,
  dueDate: optDate,
  template: z.enum(Object.keys(PROJECT_TEMPLATES) as [TemplateKey, ...TemplateKey[]]).default("blank"),
});

export async function createProject(input: z.input<typeof ProjectInput>) {
  return run(async () => {
    const me = await requirePermission("project:create");
    const p = ProjectInput.parse(input);
    const statuses = await db.select().from(s.status).where(eq(s.status.workspaceId, me.workspaceId)).orderBy(asc(s.status.order));
    const tpl = PROJECT_TEMPLATES[p.template];
    const projectId = await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(s.project)
        .values({
          workspaceId: me.workspaceId,
          name: p.name,
          clientId: p.clientId || null,
          leadId: p.leadId || me.userId,
          valueCents: p.value != null ? Math.round(p.value * 100) : null,
          currency: p.currency,
          startDate: p.startDate ?? new Date(),
          dueDate: p.dueDate,
        })
        .returning({ id: s.project.id });
      const pid = row!.id;
      const members = [...new Set([me.userId, p.leadId || me.userId])];
      await tx.insert(s.projectMember).values(members.map((userId) => ({ projectId: pid, userId })));
      if (tpl.stages.length)
        await tx.insert(s.projectStage).values(tpl.stages.map((name, order) => ({ workspaceId: me.workspaceId, projectId: pid, name, order, ownerId: p.leadId || me.userId, status: order === 0 ? ("in_progress" as const) : ("todo" as const) })));
      if (tpl.tasks.length && statuses[1]) {
        const start = await nextTaskNumber(me.workspaceId);
        await tx.insert(s.task).values(tpl.tasks.map((title, i) => ({ workspaceId: me.workspaceId, projectId: pid, statusId: statuses[1]!.id, title, position: i, number: start + i, createdBy: me.userId })));
      }
      // Auto channel per project (Phase 5)
      await tx
        .insert(s.channel)
        .values({ workspaceId: me.workspaceId, name: slugify(p.name), kind: "project", projectId: pid, topic: `Project: ${p.name}` })
        .onConflictDoNothing();
      await logActivity({ workspaceId: me.workspaceId, actorId: me.userId, entityType: "project", entityId: pid, action: "project.created", after: { name: p.name, template: p.template } }, tx);
      return pid;
    });
    revalidatePath("/projects");
    return projectId;
  });
}

function slugify(name: string) {
  return (
    name
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40) || "project"
  );
}

const ProjectPatch = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  state: z.enum(["on_track", "at_risk", "critical", "on_hold", "done"]).optional(),
  value: z.coerce.number().min(0).nullable().optional(),
  dueDate: optDate.optional(),
  leadId: z.string().optional(),
  clientId: z.string().nullable().optional(),
  completionOverride: z.coerce.number().int().min(0).max(100).nullable().optional(),
});

export async function updateProject(projectId: string, patch: z.input<typeof ProjectPatch>) {
  return run(async () => {
    const me = await getCurrentMember();
    const before = await loadProject(me, id.parse(projectId), "project:edit");
    const p = ProjectPatch.parse(patch);
    if (p.value !== undefined) assertCan(me, "project:view_value");
    const set: Partial<typeof s.project.$inferInsert> = {};
    if (p.name) set.name = p.name;
    if (p.state) {
      set.state = p.state;
      set.completedAt = p.state === "done" ? new Date() : null;
    }
    if (p.value !== undefined) set.valueCents = p.value == null ? null : Math.round(p.value * 100);
    if (p.dueDate !== undefined) set.dueDate = p.dueDate;
    if (p.leadId) set.leadId = p.leadId;
    if (p.clientId !== undefined) set.clientId = p.clientId;
    if (p.completionOverride !== undefined) set.completionOverride = p.completionOverride;
    await db.update(s.project).set(set).where(eq(s.project.id, before.id));
    await logActivity({ workspaceId: me.workspaceId, actorId: me.userId, entityType: "project", entityId: before.id, action: "project.updated", before: pick(before, Object.keys(set)), after: set });
    if (p.state === "critical" && before.state !== "critical") {
      const members = await db.select({ u: s.projectMember.userId }).from(s.projectMember).where(eq(s.projectMember.projectId, before.id));
      await notify({ workspaceId: me.workspaceId, userIds: members.map((m) => m.u), kind: "critical_project", title: `${before.name} was marked critical`, href: `/projects/${before.id}`, exceptUserId: me.userId });
    }
    touch(before.id, me.workspaceId);
    revalidatePath("/projects");
  });
}

function pick(o: Record<string, unknown>, keys: string[]) {
  return Object.fromEntries(keys.map((k) => [k, o[k]]));
}

export async function setProjectMember(projectId: string, userId: string, add: boolean) {
  return run(async () => {
    const me = await getCurrentMember();
    const p = await loadProject(me, projectId, "project:edit");
    const [m] = await db.select({ u: s.membership.userId }).from(s.membership).where(and(eq(s.membership.workspaceId, me.workspaceId), eq(s.membership.userId, userId)));
    if (!m) throw new UserError("Not a member of this workspace.");
    if (add) await db.insert(s.projectMember).values({ projectId: p.id, userId }).onConflictDoNothing();
    else await db.delete(s.projectMember).where(and(eq(s.projectMember.projectId, p.id), eq(s.projectMember.userId, userId)));
    await logActivity({ workspaceId: me.workspaceId, actorId: me.userId, entityType: "project", entityId: p.id, action: add ? "member.added" : "member.removed", after: { userId } });
    touch(p.id, me.workspaceId);
  });
}

// ---------------- Stages ----------------

const StageInput = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  ownerId: z.string().nullable().optional(),
  status: z.enum(["todo", "in_progress", "done", "blocked"]).optional(),
  dueDate: optDate.optional(),
  note: z.string().max(140).nullable().optional(),
});

export async function addStage(projectId: string, name: string) {
  return run(async () => {
    const me = await getCurrentMember();
    const p = await loadProject(me, projectId, "project:manage_stages");
    const [{ n }] = (await db.select({ n: sql<number>`coalesce(max(${s.projectStage.order}), -1)::int + 1` }).from(s.projectStage).where(eq(s.projectStage.projectId, p.id))) as [{ n: number }];
    await db.insert(s.projectStage).values({ workspaceId: me.workspaceId, projectId: p.id, name: z.string().trim().min(1).max(80).parse(name), order: n });
    await logActivity({ workspaceId: me.workspaceId, actorId: me.userId, entityType: "project", entityId: p.id, action: "stage.added", after: { name, projectId: p.id } });
    touch(p.id, me.workspaceId);
  });
}

export async function updateStage(stageId: string, patch: z.input<typeof StageInput>) {
  return run(async () => {
    const me = await getCurrentMember();
    const [st] = await db.select().from(s.projectStage).where(and(eq(s.projectStage.id, id.parse(stageId)), eq(s.projectStage.workspaceId, me.workspaceId)));
    if (!st) throw new UserError("Step not found.");
    const p = await loadProject(me, st.projectId, "project:manage_stages");
    const v = StageInput.parse(patch);
    await db.update(s.projectStage).set(v).where(eq(s.projectStage.id, st.id));
    await logActivity({ workspaceId: me.workspaceId, actorId: me.userId, entityType: "stage", entityId: st.id, action: "stage.updated", before: pick(st, Object.keys(v)), after: { ...v, projectId: p.id } });
    if (v.ownerId && v.ownerId !== st.ownerId) {
      await notify({
        workspaceId: me.workspaceId,
        userIds: [v.ownerId],
        kind: "step_owner",
        title: `You now own "${st.name}" on ${p.name}`,
        body: `${me.name} made you the owner of step ${st.order + 1}.`,
        href: `/projects/${p.id}`,
        exceptUserId: me.userId,
      });
      await db.insert(s.projectMember).values({ projectId: p.id, userId: v.ownerId }).onConflictDoNothing();
    }
    touch(p.id, me.workspaceId);
  });
}

export async function moveStage(stageId: string, dir: -1 | 1) {
  return run(async () => {
    const me = await getCurrentMember();
    const [st] = await db.select().from(s.projectStage).where(and(eq(s.projectStage.id, stageId), eq(s.projectStage.workspaceId, me.workspaceId)));
    if (!st) throw new UserError("Step not found.");
    await loadProject(me, st.projectId, "project:manage_stages");
    const all = await db.select().from(s.projectStage).where(eq(s.projectStage.projectId, st.projectId)).orderBy(asc(s.projectStage.order));
    const i = all.findIndex((x) => x.id === stageId);
    const j = i + dir;
    if (j < 0 || j >= all.length) return;
    [all[i], all[j]] = [all[j]!, all[i]!];
    await db.transaction(async (tx) => {
      for (const [order, x] of all.entries()) await tx.update(s.projectStage).set({ order }).where(eq(s.projectStage.id, x.id));
    });
    touch(st.projectId, me.workspaceId);
  });
}

export async function deleteStage(stageId: string) {
  return run(async () => {
    const me = await getCurrentMember();
    const [st] = await db.select().from(s.projectStage).where(and(eq(s.projectStage.id, stageId), eq(s.projectStage.workspaceId, me.workspaceId)));
    if (!st) throw new UserError("Step not found.");
    await loadProject(me, st.projectId, "project:manage_stages");
    await db.delete(s.projectStage).where(eq(s.projectStage.id, st.id));
    await logActivity({ workspaceId: me.workspaceId, actorId: me.userId, entityType: "project", entityId: st.projectId, action: "stage.deleted", before: { name: st.name } });
    touch(st.projectId, me.workspaceId);
  });
}

// ---------------- Tasks ----------------

const TaskCreate = z.object({
  projectId: z.string().nullable(),
  title: z.string().trim().min(1).max(200),
  statusId: z.string().optional(),
  assigneeId: z.string().nullable().optional(),
  priority: z.enum(["high", "medium", "low"]).default("medium"),
  dueAt: optDate,
  parentId: z.string().nullable().optional(),
  description: z.string().max(10_000).optional(),
  clientVisible: z.boolean().optional(),
});

export async function createTask(input: z.input<typeof TaskCreate>) {
  return run(async () => {
    const me = await getCurrentMember();
    const t = TaskCreate.parse(input);
    if (t.projectId) {
      const p = await loadProject(me, t.projectId, "task:create");
      void p;
    } else assertCan(me, "task:create");
    let statusId = t.statusId;
    if (!statusId) {
      const [first] = await db.select().from(s.status).where(and(eq(s.status.workspaceId, me.workspaceId), eq(s.status.isDone, false))).orderBy(asc(s.status.order)).limit(2);
      statusId = first!.id;
    } else {
      const [st] = await db.select({ id: s.status.id }).from(s.status).where(and(eq(s.status.id, statusId), eq(s.status.workspaceId, me.workspaceId)));
      if (!st) throw new UserError("Unknown column.");
    }
    const [{ pos }] = (await db.select({ pos: sql<number>`coalesce(max(${s.task.position}), -1)::int + 1` }).from(s.task).where(and(eq(s.task.statusId, statusId), t.projectId ? eq(s.task.projectId, t.projectId) : isNull(s.task.projectId)))) as [{ pos: number }];
    const [row] = await db
      .insert(s.task)
      .values({
        workspaceId: me.workspaceId,
        projectId: t.projectId,
        statusId,
        title: t.title,
        description: t.description,
        assigneeId: t.assigneeId ?? (t.projectId ? null : me.userId),
        priority: t.priority,
        dueAt: t.dueAt,
        parentId: t.parentId ?? null,
        clientVisible: t.clientVisible ?? false,
        position: pos,
        number: await nextTaskNumber(me.workspaceId),
        createdBy: me.userId,
      })
      .returning();
    await logActivity({ workspaceId: me.workspaceId, actorId: me.userId, entityType: "task", entityId: row!.id, action: "task.created", after: { title: row!.title, projectId: row!.projectId } });
    if (row!.assigneeId && row!.assigneeId !== me.userId)
      await notify({ workspaceId: me.workspaceId, userIds: [row!.assigneeId], kind: "assigned", title: `${me.name} assigned you "${row!.title}"`, href: taskHref(row!) });
    await emit({ type: "task.created", workspaceId: me.workspaceId, actorId: me.userId, data: { taskId: row!.id, title: row!.title, projectId: row!.projectId } });
    touch(row!.projectId, me.workspaceId);
    return { id: row!.id, number: row!.number };
  });
}

function taskHref(t: { id: string; projectId: string | null }) {
  return t.projectId ? `/projects/${t.projectId}?task=${t.id}` : `/my-work?task=${t.id}`;
}

const TaskPatch = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().max(10_000).nullable().optional(),
  assigneeId: z.string().nullable().optional(),
  priority: z.enum(["high", "medium", "low"]).optional(),
  dueAt: optDate.optional(),
  startAt: optDate.optional(),
  estimateMin: z.coerce.number().int().min(0).max(100_000).nullable().optional(),
  clientVisible: z.boolean().optional(),
  statusId: z.string().optional(),
  checklist: z.array(z.object({ id: z.string(), text: z.string().max(200), done: z.boolean() })).max(100).optional(),
  recurrence: z.enum(["daily", "weekly", "monthly"]).nullable().optional(),
  customFields: z.record(z.string(), z.string().max(200)).optional(),
  labelIds: z.array(z.string()).max(20).optional(),
});

/** Returns `completed: true` when the task just moved into a done column (for confetti). */
export async function updateTask(taskId: string, patch: z.input<typeof TaskPatch>) {
  return run(async () => {
    const me = await getCurrentMember();
    const before = await loadTask(me, id.parse(taskId), "task:edit");
    const p = TaskPatch.parse(patch);
    if (p.assigneeId !== undefined && p.assigneeId !== before.assigneeId && p.assigneeId !== me.userId) assertCan(me, "task:assign");
    const { labelIds, ...set } = p;
    let completed = false;
    let statusName = "";
    if (p.statusId && p.statusId !== before.statusId) {
      const [st] = await db.select().from(s.status).where(and(eq(s.status.id, p.statusId), eq(s.status.workspaceId, me.workspaceId)));
      if (!st) throw new UserError("Unknown column.");
      statusName = st.name;
      completed = st.isDone;
      (set as Record<string, unknown>).completedAt = st.isDone ? new Date() : null;
      if (st.isDone) {
        const blockers = await db
          .select({ n: sql<number>`count(*)::int` })
          .from(s.taskDependency)
          .innerJoin(s.task, eq(s.task.id, s.taskDependency.dependsOnId))
          .innerJoin(s.status, eq(s.status.id, s.task.statusId))
          .where(and(eq(s.taskDependency.taskId, before.id), eq(s.status.isDone, false)));
        if (blockers[0]!.n > 0) throw new UserError(`This task is blocked by ${blockers[0]!.n} unfinished task(s).`);
      }
    }
    if (Object.keys(set).length) await db.update(s.task).set(set).where(eq(s.task.id, before.id));
    if (labelIds) {
      await db.delete(s.taskLabel).where(eq(s.taskLabel.taskId, before.id));
      if (labelIds.length) {
        const valid = await db.select({ id: s.label.id }).from(s.label).where(and(eq(s.label.workspaceId, me.workspaceId), inArray(s.label.id, labelIds)));
        if (valid.length) await db.insert(s.taskLabel).values(valid.map((l) => ({ taskId: before.id, labelId: l.id })));
      }
    }
    await logActivity({
      workspaceId: me.workspaceId,
      actorId: me.userId,
      entityType: "task",
      entityId: before.id,
      action: p.statusId && p.statusId !== before.statusId ? "task.moved" : "task.updated",
      before: pick(before, Object.keys(set)),
      after: { ...set, ...(statusName ? { status: statusName } : {}), projectId: before.projectId },
    });
    if (p.assigneeId && p.assigneeId !== before.assigneeId) {
      await notify({ workspaceId: me.workspaceId, userIds: [p.assigneeId], kind: "assigned", title: `${me.name} assigned you "${before.title}"`, href: taskHref(before), exceptUserId: me.userId });
      await emit({ type: "task.assigned", workspaceId: me.workspaceId, actorId: me.userId, data: { taskId: before.id, title: before.title, projectId: before.projectId, assigneeId: p.assigneeId } });
    }
    if (statusName) {
      await emit({ type: "task.status_changed", workspaceId: me.workspaceId, actorId: me.userId, data: { taskId: before.id, title: before.title, projectId: before.projectId, status: statusName } });
      if (completed && before.recurrence) await spawnRecurrence(before);
    }
    touch(before.projectId, me.workspaceId);
    return { completed };
  });
}

async function spawnRecurrence(t: typeof s.task.$inferSelect) {
  const days = t.recurrence === "daily" ? 1 : t.recurrence === "weekly" ? 7 : 30;
  const due = new Date((t.dueAt ?? new Date()).getTime() + days * 86_400_000);
  const [todo] = await db.select().from(s.status).where(and(eq(s.status.workspaceId, t.workspaceId), eq(s.status.isDone, false))).orderBy(asc(s.status.order)).limit(2);
  await db.insert(s.task).values({
    workspaceId: t.workspaceId,
    projectId: t.projectId,
    statusId: todo!.id,
    title: t.title,
    description: t.description,
    assigneeId: t.assigneeId,
    priority: t.priority,
    dueAt: due,
    recurrence: t.recurrence,
    checklist: t.checklist.map((c) => ({ ...c, done: false })),
    number: await nextTaskNumber(t.workspaceId),
    createdBy: t.createdBy,
  });
}

/** Board drag & drop: move to a column and reorder the column. */
export async function moveTask(taskId: string, statusId: string, orderedIds: string[]) {
  return run(async () => {
    const me = await getCurrentMember();
    const t = await loadTask(me, taskId, "task:edit");
    const res = t.statusId !== statusId ? await updateTask(taskId, { statusId }) : { ok: true as const, data: { completed: false } };
    if (!res.ok) throw new UserError(res.error);
    const ids = z.array(z.string()).max(500).parse(orderedIds);
    await db.transaction(async (tx) => {
      for (const [position, tid] of ids.entries())
        await tx
          .update(s.task)
          .set({ position })
          .where(and(eq(s.task.id, tid), eq(s.task.workspaceId, me.workspaceId), t.projectId ? eq(s.task.projectId, t.projectId) : undefined));
    });
    touch(t.projectId, me.workspaceId);
    return res.data;
  });
}

export async function bulkUpdateTasks(taskIds: string[], patch: { statusId?: string; assigneeId?: string | null; priority?: "high" | "medium" | "low"; delete?: boolean }) {
  return run(async () => {
    const ids = z.array(z.string()).min(1).max(200).parse(taskIds);
    let n = 0;
    for (const tid of ids) {
      if (patch.delete) {
        const me = await getCurrentMember();
        const t = await loadTask(me, tid, "task:edit");
        await db.update(s.task).set({ deletedAt: new Date() }).where(eq(s.task.id, t.id));
        await logActivity({ workspaceId: me.workspaceId, actorId: me.userId, entityType: "task", entityId: t.id, action: "task.deleted", after: { projectId: t.projectId } });
        touch(t.projectId, me.workspaceId);
      } else {
        const r = await updateTask(tid, { statusId: patch.statusId, assigneeId: patch.assigneeId, priority: patch.priority });
        if (!r.ok) throw new UserError(r.error);
      }
      n++;
    }
    return n;
  });
}

export async function deleteTask(taskId: string) {
  return bulkUpdateTasks([taskId], { delete: true });
}

// ---------------- Comments, mentions ----------------

export async function addComment(entityType: "task" | "bug" | "approval" | "idea", entityId: string, body: string, internal = true) {
  return run(async () => {
    const me = await getCurrentMember();
    const text = z.string().trim().min(1).max(5000).parse(body);
    let href = "/";
    let projectId: string | null = null;
    if (entityType === "task") {
      const t = await loadTask(me, entityId, "comment:create");
      href = taskHref(t);
      projectId = t.projectId;
    } else {
      assertCan(me, can(me, "comment:create") ? "comment:create" : "approval:respond");
    }
    // Client guests can only post client-visible comments.
    const isInternal = me.clientId ? false : internal;
    const [c] = await db.insert(s.comment).values({ workspaceId: me.workspaceId, entityType, entityId, authorId: me.userId, body: text, internal: isInternal }).returning();
    await logActivity({ workspaceId: me.workspaceId, actorId: me.userId, entityType, entityId, action: "comment.added", after: { commentId: c!.id, projectId } });
    const mentioned = await resolveMentions(me.workspaceId, text);
    if (mentioned.length)
      await notify({ workspaceId: me.workspaceId, userIds: mentioned, kind: "mentioned", title: `${me.name} mentioned you`, body: text.slice(0, 200), href, exceptUserId: me.userId });
    touch(projectId, me.workspaceId);
  });
}

/** @Priya or @priya.karki or @"Priya Karki" → user ids in the workspace. */
async function resolveMentions(workspaceId: string, text: string) {
  const tokens = [...text.matchAll(/@([\p{L}\p{N}._-]+)/gu)].map((m) => m[1]!.toLowerCase());
  if (!tokens.length) return [];
  const people = await db
    .select({ id: s.user.id, name: s.user.name, email: s.user.email })
    .from(s.membership)
    .innerJoin(s.user, eq(s.user.id, s.membership.userId))
    .where(and(eq(s.membership.workspaceId, workspaceId), eq(s.membership.active, true)));
  return people
    .filter((p) => {
      const first = p.name.split(" ")[0]!.toLowerCase();
      const dotted = p.name.toLowerCase().replace(/\s+/g, ".");
      const local = p.email.split("@")[0]!.toLowerCase();
      return tokens.some((t) => t === first || t === dotted || t === local);
    })
    .map((p) => p.id);
}

// ---------------- Time, dependencies, labels, files, views ----------------

export async function logTime(taskId: string, minutes: number, note?: string) {
  return run(async () => {
    const me = await requirePermission("time:log");
    const t = await loadTask(me, taskId);
    const m = z.number().int().min(1).max(24 * 60).parse(minutes);
    await db.insert(s.timeEntry).values({ workspaceId: me.workspaceId, taskId: t.id, projectId: t.projectId, userId: me.userId, minutes: m, startedAt: new Date(Date.now() - m * 60_000), note });
    await logActivity({ workspaceId: me.workspaceId, actorId: me.userId, entityType: "task", entityId: t.id, action: "time.logged", after: { minutes: m, projectId: t.projectId } });
    touch(t.projectId, me.workspaceId);
  });
}

export async function addDependency(taskId: string, dependsOnNumber: number) {
  return run(async () => {
    const me = await getCurrentMember();
    const t = await loadTask(me, taskId, "task:edit");
    const [other] = await db.select().from(s.task).where(and(eq(s.task.workspaceId, me.workspaceId), eq(s.task.number, z.number().int().parse(dependsOnNumber)), isNull(s.task.deletedAt)));
    if (!other) throw new UserError(`No task T-${dependsOnNumber}.`);
    if (other.id === t.id) throw new UserError("A task can't depend on itself.");
    const [reverse] = await db.select().from(s.taskDependency).where(and(eq(s.taskDependency.taskId, other.id), eq(s.taskDependency.dependsOnId, t.id)));
    if (reverse) throw new UserError("That would create a loop.");
    await db.insert(s.taskDependency).values({ taskId: t.id, dependsOnId: other.id }).onConflictDoNothing();
    touch(t.projectId, me.workspaceId);
  });
}

export async function removeDependency(taskId: string, dependsOnId: string) {
  return run(async () => {
    const me = await getCurrentMember();
    const t = await loadTask(me, taskId, "task:edit");
    await db.delete(s.taskDependency).where(and(eq(s.taskDependency.taskId, t.id), eq(s.taskDependency.dependsOnId, dependsOnId)));
    touch(t.projectId, me.workspaceId);
  });
}

export async function createLabel(name: string, color: string) {
  return run(async () => {
    const me = await requirePermission("task:edit");
    const [l] = await db
      .insert(s.label)
      .values({ workspaceId: me.workspaceId, name: z.string().trim().min(1).max(30).parse(name), color: z.string().regex(/^#[0-9a-fA-F]{6}$/).parse(color) })
      .returning();
    return l;
  });
}

const FILE_TYPES = [...ALLOWED_IMAGE_TYPES, "application/pdf", "text/plain", "text/csv", "application/zip", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "application/vnd.openxmlformats-officedocument.presentationml.presentation", "video/mp4"];

/** Upload to a task or straight to a project's file library. Re-uploading the same name bumps the version. */
export async function uploadAttachment(form: FormData) {
  return run(async () => {
    const me = await getCurrentMember();
    const file = form.get("file");
    const entityType = z.enum(["task", "project"]).parse(form.get("entityType"));
    const entityId = id.parse(form.get("entityId"));
    if (!(file instanceof File)) throw new UserError("Choose a file.");
    if (file.size > MAX_UPLOAD_BYTES * 5) throw new UserError("Files are limited to 50 MB.");
    if (!FILE_TYPES.includes(file.type)) throw new UserError("That file type isn't allowed.");
    let projectId: string | null;
    if (entityType === "task") projectId = (await loadTask(me, entityId, "task:edit")).projectId;
    else projectId = (await loadProject(me, entityId, "task:create")).id;
    const [prev] = await db
      .select({ v: sql<number>`coalesce(max(${s.attachment.version}),0)::int` })
      .from(s.attachment)
      .where(and(eq(s.attachment.entityType, entityType), eq(s.attachment.entityId, entityId), eq(s.attachment.name, file.name)));
    const version = (prev?.v ?? 0) + 1;
    const safe = file.name.replace(/[^\w.-]+/g, "_").slice(-80);
    const key = wsKey(me.workspaceId, "files", entityId, `${Date.now()}-v${version}-${safe}`);
    await putObject(key, Buffer.from(await file.arrayBuffer()), file.type);
    await db.insert(s.attachment).values({ workspaceId: me.workspaceId, entityType, entityId, key, name: file.name, size: file.size, contentType: file.type, uploadedBy: me.userId, version, projectId });
    await logActivity({ workspaceId: me.workspaceId, actorId: me.userId, entityType, entityId, action: "file.uploaded", after: { name: file.name, version, projectId } });
    touch(projectId, me.workspaceId);
  });
}

export async function saveView(input: { projectId: string; name: string; view: string; filters: Record<string, string> }) {
  return run(async () => {
    const me = await getCurrentMember();
    await loadProject(me, input.projectId);
    await db.insert(s.savedView).values({
      workspaceId: me.workspaceId,
      userId: me.userId,
      projectId: input.projectId,
      name: z.string().trim().min(1).max(40).parse(input.name),
      view: z.enum(["board", "list", "table", "timeline", "calendar"]).parse(input.view),
      filters: input.filters,
    });
    touch(input.projectId, me.workspaceId);
  });
}

export async function setColumnWip(statusId: string, wipLimit: number | null) {
  return run(async () => {
    const me = await requirePermission("project:manage_stages");
    await db
      .update(s.status)
      .set({ wipLimit: wipLimit && wipLimit > 0 ? Math.min(wipLimit, 99) : null })
      .where(and(eq(s.status.id, statusId), eq(s.status.workspaceId, me.workspaceId)));
    revalidatePath("/projects", "layout");
  });
}
