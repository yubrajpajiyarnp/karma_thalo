"use server";
import { randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { mergeElements, TEMPLATES, type SceneElement } from "@/lib/scene";
import { createTask } from "@/modules/projects/server/actions";
import { run, UserError } from "@/server/action";
import { logActivity } from "@/server/activity";
import { db, schema as s } from "@/server/db";
import { publish } from "@/server/realtime";
import { assertCan, can, ForbiddenError } from "@/server/rbac/can";
import { getCurrentMember, requirePermission, type CurrentMember } from "@/server/session";
import { getBoard } from "./queries";

const MAX_SCENE_BYTES = 4_000_000;

async function editable(me: CurrentMember, id: string) {
  assertCan(me, "whiteboard:edit");
  const b = await getBoard(me, id);
  if (!b) throw new UserError("That board no longer exists, or you don't have access.");
  return b;
}

const Create = z.object({ title: z.string().trim().min(1, "Name the board.").max(120), projectId: z.string().nullable().optional(), template: z.string().default("blank") });

export async function createBoard(input: z.input<typeof Create>) {
  return run(async () => {
    const me = await requirePermission("whiteboard:edit");
    const b = Create.parse(input);
    if (b.projectId && !can(me, "project:view", { workspaceId: me.workspaceId, projectId: b.projectId })) throw new ForbiddenError("project:view");
    const tpl = TEMPLATES[b.template] ?? TEMPLATES.blank!;
    // Templates are stored as skeletons; the first client to open the board converts and saves them.
    const skeleton = tpl.elements();
    const [row] = await db
      .insert(s.whiteboard)
      .values({ workspaceId: me.workspaceId, title: b.title, projectId: b.projectId || null, createdBy: me.userId, scene: { elements: [], ...(skeleton.length ? { skeleton } : {}) } })
      .returning({ id: s.whiteboard.id });
    await logActivity({ workspaceId: me.workspaceId, actorId: me.userId, entityType: "whiteboard", entityId: row!.id, action: "created", after: { title: b.title, template: b.template } });
    revalidatePath("/whiteboards");
    return { id: row!.id };
  });
}

/** Merge the client's elements into the stored scene and tell everyone else on the board. */
export async function saveScene(id: string, elements: SceneElement[], files?: Record<string, unknown>) {
  return run(async () => {
    const me = await getCurrentMember();
    assertCan(me, "whiteboard:edit");
    if (JSON.stringify(elements).length + JSON.stringify(files ?? {}).length > MAX_SCENE_BYTES) throw new UserError("This board is too big to save. Remove some images.");
    const result = await db.transaction(async (tx) => {
      const [b] = await tx
        .select({ scene: s.whiteboard.scene, version: s.whiteboard.version, ws: s.whiteboard.workspaceId, projectId: s.whiteboard.projectId })
        .from(s.whiteboard)
        .where(eq(s.whiteboard.id, id))
        .for("update");
      if (!b || b.ws !== me.workspaceId) throw new UserError("That board no longer exists.");
      if (b.projectId && !can(me, "project:view", { workspaceId: me.workspaceId, projectId: b.projectId })) throw new ForbiddenError("project:view");
      const merged = mergeElements((b.scene.elements ?? []) as SceneElement[], elements);
      const version = b.version + 1;
      await tx
        .update(s.whiteboard)
        .set({ scene: { elements: merged, files: { ...(b.scene.files ?? {}), ...(files ?? {}) } }, version })
        .where(eq(s.whiteboard.id, id));
      return { version };
    });
    publish(`board:${id}`, { type: "scene", version: result.version, by: me.userId });
    return result;
  });
}

export async function loadScene(id: string) {
  return run(async () => {
    const me = await getCurrentMember();
    const b = await getBoard(me, id);
    if (!b) throw new UserError("That board no longer exists.");
    return { elements: (b.scene.elements ?? []) as SceneElement[], files: b.scene.files ?? {}, version: b.version };
  });
}

/** "I'm here": everyone on the board counts heads from these pings. */
export async function boardPresence(id: string) {
  return run(async () => {
    const me = await getCurrentMember();
    const b = await getBoard(me, id);
    if (!b) return;
    publish(`board:${id}`, { type: "presence", userId: me.userId, name: me.name });
  });
}

export async function renameBoard(id: string, title: string) {
  return run(async () => {
    const me = await getCurrentMember();
    await editable(me, id);
    const t = z.string().trim().min(1).max(120).parse(title);
    await db.update(s.whiteboard).set({ title: t }).where(eq(s.whiteboard.id, id));
    revalidatePath(`/whiteboards/${id}`);
  });
}

export async function setBoardSharing(id: string, opts: { link?: boolean; client?: boolean }) {
  return run(async () => {
    const me = await getCurrentMember();
    await editable(me, id);
    const patch: Partial<typeof s.whiteboard.$inferInsert> = {};
    if (opts.link !== undefined) patch.shareToken = opts.link ? randomBytes(24).toString("base64url") : null;
    if (opts.client !== undefined) {
      if (!can(me, "project:invite_client")) throw new ForbiddenError("project:invite_client");
      patch.clientVisible = opts.client;
    }
    await db.update(s.whiteboard).set(patch).where(eq(s.whiteboard.id, id));
    await logActivity({ workspaceId: me.workspaceId, actorId: me.userId, entityType: "whiteboard", entityId: id, action: "sharing_changed", after: { link: opts.link, client: opts.client } });
    revalidatePath(`/whiteboards/${id}`);
    return { token: patch.shareToken };
  });
}

export async function deleteBoard(id: string) {
  return run(async () => {
    const me = await getCurrentMember();
    const b = await editable(me, id);
    if (b.createdBy !== me.userId && !can(me, "project:edit")) throw new UserError("Only the person who made this board, or a project manager, can delete it.");
    await db.delete(s.whiteboard).where(and(eq(s.whiteboard.id, id), eq(s.whiteboard.workspaceId, me.workspaceId)));
    await logActivity({ workspaceId: me.workspaceId, actorId: me.userId, entityType: "whiteboard", entityId: id, action: "deleted", before: { title: b.title } });
    revalidatePath("/whiteboards");
  });
}

const StickyTask = z.object({ boardId: z.string(), elementId: z.string().max(100), title: z.string().trim().min(1).max(200), projectId: z.string().nullable(), assigneeId: z.string().nullable().optional() });

/** Turn a sticky into a task and remember the link, so the board shows the task's status. */
export async function stickyToTask(input: z.input<typeof StickyTask>) {
  return run(async () => {
    const me = await getCurrentMember();
    const v = StickyTask.parse(input);
    await editable(me, v.boardId);
    const [existing] = await db.select({ t: s.whiteboardLink.taskId }).from(s.whiteboardLink).where(and(eq(s.whiteboardLink.boardId, v.boardId), eq(s.whiteboardLink.elementId, v.elementId)));
    if (existing) throw new UserError("That sticky is already a task.");
    const r = await createTask({ projectId: v.projectId, title: v.title, assigneeId: v.assigneeId ?? null, description: `From the whiteboard.` });
    if (!r.ok) throw new UserError(r.error);
    await db.insert(s.whiteboardLink).values({ boardId: v.boardId, elementId: v.elementId, taskId: r.data!.id });
    publish(`board:${v.boardId}`, { type: "links" });
    revalidatePath(`/whiteboards/${v.boardId}`);
    return { taskId: r.data!.id };
  });
}
