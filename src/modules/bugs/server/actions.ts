"use server";
import { and, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { raiseEmergency } from "@/modules/incidents/server/actions";
import { createTask } from "@/modules/projects/server/actions";
import { run, UserError } from "@/server/action";
import { logActivity, notify } from "@/server/activity";
import { db, schema as s } from "@/server/db";
import { emit } from "@/server/events";
import { resolveMentions } from "@/server/mentions";
import { can, ForbiddenError } from "@/server/rbac/can";
import { getCurrentMember, requirePermission, type CurrentMember } from "@/server/session";
import { ALLOWED_IMAGE_TYPES, MAX_UPLOAD_BYTES, putObject, wsKey } from "@/server/storage";
import { getBug } from "./queries";

function touch() {
  revalidatePath("/bugs");
  revalidatePath("/qa", "layout");
  revalidatePath("/", "layout");
}

async function nextBugNumber(workspaceId: string) {
  const [r] = await db.select({ n: sql<number>`coalesce(max(${s.bug.number}), 100)::int + 1` }).from(s.bug).where(eq(s.bug.workspaceId, workspaceId));
  return r!.n;
}

async function checkProject(me: CurrentMember, projectId: string | null | undefined) {
  if (!projectId) return null;
  const [p] = await db.select({ id: s.project.id, leadId: s.project.leadId, name: s.project.name }).from(s.project).where(and(eq(s.project.id, projectId), eq(s.project.workspaceId, me.workspaceId)));
  if (!p || !can(me, "project:view", { workspaceId: me.workspaceId, projectId })) throw new ForbiddenError("project:view");
  return p;
}

async function saveScreenshots(me: CurrentMember, bugId: string, projectId: string | null, files: File[]) {
  for (const file of files) {
    if (!file.size) continue;
    if (file.size > MAX_UPLOAD_BYTES) throw new UserError("Screenshots are limited to 10 MB.");
    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) throw new UserError("Screenshots must be PNG, JPG, WebP or GIF.");
    const safe = file.name.replace(/[^\w.-]+/g, "_").slice(-80);
    const key = wsKey(me.workspaceId, "bugs", bugId, `${Date.now()}-${safe}`);
    await putObject(key, Buffer.from(await file.arrayBuffer()), file.type);
    await db.insert(s.attachment).values({ workspaceId: me.workspaceId, entityType: "bug", entityId: bugId, key, name: file.name, size: file.size, contentType: file.type, uploadedBy: me.userId, projectId });
  }
}

const BugInput = z.object({
  title: z.string().trim().min(3, "Give the bug a short title.").max(200),
  severity: z.enum(["critical", "high", "medium", "low"]),
  priority: z.coerce.number().int().min(1).max(4).default(3),
  projectId: z.string().optional().nullable(),
  assigneeId: z.string().optional().nullable(),
  environment: z.string().trim().max(200).optional().nullable(),
  steps: z.string().max(5000).optional().nullable(),
  expected: z.string().max(2000).optional().nullable(),
  actual: z.string().max(2000).optional().nullable(),
});

/** Report a bug. FormData so screenshots can come along. */
export async function createBug(form: FormData) {
  return run(async () => {
    const me = await requirePermission("bug:create");
    const str = (k: string) => (form.get(k) ? String(form.get(k)) : null);
    const b = BugInput.parse({
      title: str("title"),
      severity: str("severity") ?? "medium",
      priority: str("priority") ?? 3,
      projectId: str("projectId"),
      assigneeId: str("assigneeId"),
      environment: str("environment"),
      steps: str("steps"),
      expected: str("expected"),
      actual: str("actual"),
    });
    // Anyone who can report may flag a bug critical (that's the point); it's logged with their name.
    const p = await checkProject(me, b.projectId);
    const [row] = await db
      .insert(s.bug)
      .values({
        workspaceId: me.workspaceId,
        number: await nextBugNumber(me.workspaceId),
        title: b.title,
        severity: b.severity,
        priority: b.priority,
        projectId: p?.id ?? null,
        reporterId: me.userId,
        assigneeId: b.assigneeId || null,
        environment: b.environment || null,
        steps: b.steps || null,
        expected: b.expected || null,
        actual: b.actual || null,
      })
      .returning();
    await saveScreenshots(me, row!.id, row!.projectId, form.getAll("screenshots").filter((f): f is File => f instanceof File));
    await logActivity({ workspaceId: me.workspaceId, actorId: me.userId, entityType: "bug", entityId: row!.id, action: "bug.created", after: { number: row!.number, severity: row!.severity, title: row!.title } });
    const href = `/bugs?bug=${row!.id}`;
    if (row!.assigneeId) await notify({ workspaceId: me.workspaceId, userIds: [row!.assigneeId], exceptUserId: me.userId, kind: "assigned", title: `BUG-${row!.number} is yours: ${row!.title}`, href });
    if (row!.severity === "critical") await notifyCritical(me, row!, p?.leadId ?? null);
    await emit({ type: "bug.created", workspaceId: me.workspaceId, actorId: me.userId, data: { bugId: row!.id, number: row!.number, title: row!.title, severity: row!.severity, status: row!.status, projectId: row!.projectId } });
    touch();
    return { id: row!.id, number: row!.number };
  });
}

async function notifyCritical(me: CurrentMember, b: { id: string; number: number; title: string }, leadId: string | null) {
  const admins = await db
    .select({ id: s.membership.userId })
    .from(s.membership)
    .innerJoin(s.role, eq(s.role.id, s.membership.roleId))
    .where(and(eq(s.membership.workspaceId, me.workspaceId), eq(s.membership.active, true), sql`${s.role.key} in ('owner','admin')`));
  await notify({
    workspaceId: me.workspaceId,
    userIds: [...admins.map((a) => a.id), ...(leadId ? [leadId] : [])],
    exceptUserId: me.userId,
    kind: "critical_bug",
    title: `Critical: BUG-${b.number} ${b.title}`,
    body: "Open it to raise an emergency in one click if clients are affected.",
    href: `/bugs?bug=${b.id}`,
    urgent: true,
  });
}

const Patch = z.object({
  title: z.string().trim().min(3).max(200).optional(),
  severity: z.enum(["critical", "high", "medium", "low"]).optional(),
  priority: z.coerce.number().int().min(1).max(4).optional(),
  status: z.enum(["open", "in_progress", "fixed", "verified", "closed"]).optional(),
  assigneeId: z.string().nullable().optional(),
  environment: z.string().max(200).nullable().optional(),
  steps: z.string().max(5000).nullable().optional(),
  expected: z.string().max(2000).nullable().optional(),
  actual: z.string().max(2000).nullable().optional(),
});

export async function updateBug(id: string, patch: z.input<typeof Patch>) {
  return run(async () => {
    const me = await getCurrentMember();
    const before = await getBug(me, id);
    if (!before) throw new UserError("Bug not found.");
    const p = Patch.parse(patch);
    const isAssignee = before.assigneeId === me.userId;
    if (p.severity && p.severity !== before.severity && !can(me, "bug:change_severity") && !can(me, "bug:edit")) throw new ForbiddenError("bug:change_severity");
    const onlyStatus = Object.keys(p).every((k) => k === "status");
    if (!can(me, "bug:edit") && !(isAssignee && onlyStatus)) throw new ForbiddenError("bug:edit");
    if (p.status === "verified" && !can(me, "test:manage") && !can(me, "bug:change_severity")) throw new UserError("Only QA can verify a fix.");
    await db.update(s.bug).set({ ...p, updatedAt: new Date() }).where(eq(s.bug.id, id));
    await logActivity({
      workspaceId: me.workspaceId,
      actorId: me.userId,
      entityType: "bug",
      entityId: id,
      action: "bug.updated",
      before: Object.fromEntries(Object.keys(p).map((k) => [k, before[k as keyof typeof before]])),
      after: p,
    });
    const href = `/bugs?bug=${id}`;
    if (p.assigneeId && p.assigneeId !== before.assigneeId)
      await notify({ workspaceId: me.workspaceId, userIds: [p.assigneeId], exceptUserId: me.userId, kind: "assigned", title: `BUG-${before.number} is yours: ${before.title}`, href });
    if (p.status === "fixed" && before.reporterId)
      await notify({ workspaceId: me.workspaceId, userIds: [before.reporterId], exceptUserId: me.userId, kind: "bug", title: `Fixed, please verify: BUG-${before.number}`, href });
    const data = { bugId: id, number: before.number, title: before.title, severity: p.severity ?? before.severity, status: p.status ?? before.status, projectId: before.projectId };
    if (p.severity && p.severity !== before.severity) {
      if (p.severity === "critical") {
        const lead = before.projectId ? (await db.select({ l: s.project.leadId }).from(s.project).where(eq(s.project.id, before.projectId)))[0]?.l : null;
        await notifyCritical(me, before, lead ?? null);
      }
      await emit({ type: "bug.severity_changed", workspaceId: me.workspaceId, actorId: me.userId, data });
    }
    if (p.status && p.status !== before.status) await emit({ type: "bug.status_changed", workspaceId: me.workspaceId, actorId: me.userId, data });
    touch();
  });
}

export async function addBugScreenshots(form: FormData) {
  return run(async () => {
    const me = await requirePermission("bug:create");
    const id = z.string().parse(form.get("bugId"));
    const b = await getBug(me, id);
    if (!b) throw new UserError("Bug not found.");
    await saveScreenshots(me, id, b.projectId, form.getAll("screenshots").filter((f): f is File => f instanceof File));
    touch();
  });
}

/** Create the fix task in the bug's project and link it both ways. */
export async function createTaskForBug(id: string) {
  return run(async () => {
    const me = await getCurrentMember();
    const b = await getBug(me, id);
    if (!b) throw new UserError("Bug not found.");
    if (b.linkedTaskId) return { taskId: b.linkedTaskId, projectId: b.task?.projectId ?? null };
    const r = await createTask({
      projectId: b.projectId,
      title: `Fix BUG-${b.number}: ${b.title}`.slice(0, 200),
      assigneeId: b.assigneeId,
      priority: b.severity === "critical" || b.severity === "high" ? "high" : b.severity === "medium" ? "medium" : "low",
      description: [`From BUG-${b.number}.`, b.steps && `Steps:\n${b.steps}`, b.expected && `Expected: ${b.expected}`, b.actual && `Actual: ${b.actual}`].filter(Boolean).join("\n\n"),
    });
    if (!r.ok) throw new UserError(r.error);
    await db.update(s.bug).set({ linkedTaskId: r.data!.id, status: b.status === "open" ? "in_progress" : b.status, updatedAt: new Date() }).where(eq(s.bug.id, id));
    await logActivity({ workspaceId: me.workspaceId, actorId: me.userId, entityType: "bug", entityId: id, action: "bug.task_linked", after: { taskId: r.data!.id } });
    touch();
    return { taskId: r.data!.id, projectId: b.projectId };
  });
}

/** One click: critical bug → emergency, linked both ways. */
export async function raiseIncidentForBug(id: string) {
  return run(async () => {
    const me = await requirePermission("incident:raise");
    const b = await getBug(me, id);
    if (!b) throw new UserError("Bug not found.");
    if (b.incident && b.incident.status !== "resolved") throw new UserError("There's already an open emergency for this bug.");
    const r = await raiseEmergency({
      title: `BUG-${b.number}: ${b.title}`.slice(0, 160),
      severity: b.severity === "critical" ? "sev1" : "sev2",
      description: b.actual ?? undefined,
      projectId: b.projectId,
      bugId: b.id,
    });
    if (!r.ok) throw new UserError(r.error);
    touch();
    return r.data!;
  });
}

export async function addBugComment(id: string, body: string) {
  return run(async () => {
    const me = await requirePermission("comment:create");
    const text = z.string().trim().min(1).max(5000).parse(body);
    const b = await getBug(me, id);
    if (!b) throw new UserError("Bug not found.");
    await db.insert(s.comment).values({ workspaceId: me.workspaceId, entityType: "bug", entityId: id, authorId: me.userId, body: text, internal: true });
    const mentioned = await resolveMentions(me.workspaceId, text);
    await notify({
      workspaceId: me.workspaceId,
      userIds: [...mentioned, ...[b.assigneeId, b.reporterId].filter((x): x is string => !!x)],
      exceptUserId: me.userId,
      kind: mentioned.length ? "mentioned" : "comment",
      title: `${me.name.split(" ")[0]} on BUG-${b.number}`,
      body: text.slice(0, 200),
      href: `/bugs?bug=${id}`,
    });
    touch();
  });
}
