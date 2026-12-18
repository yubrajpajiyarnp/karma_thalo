"use server";
import { and, desc, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { run, UserError } from "@/server/action";
import { logActivity } from "@/server/activity";
import { db, schema as s } from "@/server/db";
import { publish } from "@/server/realtime";
import { can, ForbiddenError } from "@/server/rbac/can";
import { getCurrentMember, requirePermission, type CurrentMember } from "@/server/session";
import { getDoc } from "./queries";

const SNAPSHOT_EVERY_MS = 10 * 60_000;
const MAX_DOC_BYTES = 2_000_000;
type Json = Record<string, unknown>;

async function editable(me: CurrentMember, id: string) {
  if (!can(me, "doc:edit")) throw new ForbiddenError("doc:edit");
  const d = await getDoc(me, id);
  if (!d) throw new UserError("That doc no longer exists, or you don't have access.");
  return d;
}

const Create = z.object({ title: z.string().trim().min(1, "Give the doc a title.").max(200), projectId: z.string().nullable().optional() });

export async function createDoc(input: z.input<typeof Create>) {
  return run(async () => {
    const me = await requirePermission("doc:edit");
    const d = Create.parse(input);
    if (d.projectId && !can(me, "project:view", { workspaceId: me.workspaceId, projectId: d.projectId })) throw new ForbiddenError("project:view");
    const [row] = await db
      .insert(s.doc)
      .values({ workspaceId: me.workspaceId, title: d.title, projectId: d.projectId || null, createdBy: me.userId, updatedBy: me.userId })
      .returning({ id: s.doc.id });
    await logActivity({ workspaceId: me.workspaceId, actorId: me.userId, entityType: "doc", entityId: row!.id, action: "created", after: { title: d.title } });
    revalidatePath("/docs");
    return { id: row!.id };
  });
}

export type SaveResult = { version: number } | { conflict: true; version: number; by: string | null };

/** Save if nobody else saved since `baseVersion`; otherwise report a conflict (unless `force`). */
export async function saveDoc(id: string, baseVersion: number, title: string, content: Json, force = false) {
  return run<SaveResult>(async () => {
    const me = await getCurrentMember();
    const t = z.string().trim().min(1, "The doc needs a title.").max(200).parse(title);
    if (JSON.stringify(content).length > MAX_DOC_BYTES) throw new UserError("This doc is too long to save. Split it into two.");
    if (content.type !== "doc") throw new UserError("That doesn't look like a document.");
    const d = await editable(me, id);
    if (d.version !== baseVersion && !force) return { conflict: true as const, version: d.version, by: d.editor };
    const version = d.version + 1;
    await db.transaction(async (tx) => {
      const [last] = await tx.select({ at: s.docRevision.createdAt, by: s.docRevision.createdBy }).from(s.docRevision).where(eq(s.docRevision.docId, id)).orderBy(desc(s.docRevision.createdAt)).limit(1);
      if (!last || last.by !== me.userId || Date.now() - last.at.getTime() > SNAPSHOT_EVERY_MS)
        await tx.insert(s.docRevision).values({ docId: id, version, title: t, content, createdBy: me.userId });
      await tx.update(s.doc).set({ title: t, content, version, updatedBy: me.userId }).where(eq(s.doc.id, id));
    });
    publish(`doc:${id}`, { type: "saved", version, by: me.userId, name: me.name });
    return { version };
  });
}

export async function loadDoc(id: string) {
  return run(async () => {
    const me = await getCurrentMember();
    const d = await getDoc(me, id);
    if (!d) throw new UserError("That doc no longer exists.");
    return { title: d.title, content: d.content, version: d.version };
  });
}

export async function restoreRevision(docId: string, revisionId: string) {
  return run(async () => {
    const me = await getCurrentMember();
    const d = await editable(me, docId);
    const [r] = await db.select().from(s.docRevision).where(and(eq(s.docRevision.id, revisionId), eq(s.docRevision.docId, docId)));
    if (!r) throw new UserError("That version no longer exists.");
    const version = d.version + 1;
    await db.transaction(async (tx) => {
      // Keep what's there now, so a restore can itself be undone.
      await tx.insert(s.docRevision).values({ docId, version: d.version, title: d.title, content: d.content, createdBy: me.userId });
      await tx.update(s.doc).set({ title: r.title, content: r.content, version, updatedBy: me.userId }).where(eq(s.doc.id, docId));
    });
    await logActivity({ workspaceId: me.workspaceId, actorId: me.userId, entityType: "doc", entityId: docId, action: "restored", after: { fromVersion: r.version } });
    publish(`doc:${docId}`, { type: "saved", version, by: me.userId, name: me.name });
    revalidatePath(`/docs/${docId}`);
  });
}

export async function deleteDoc(id: string) {
  return run(async () => {
    const me = await getCurrentMember();
    const d = await editable(me, id);
    if (d.createdBy !== me.userId && !can(me, "project:edit")) throw new UserError("Only the author or a project manager can delete this doc.");
    await db.delete(s.doc).where(and(eq(s.doc.id, id), eq(s.doc.workspaceId, me.workspaceId)));
    await logActivity({ workspaceId: me.workspaceId, actorId: me.userId, entityType: "doc", entityId: id, action: "deleted", before: { title: d.title } });
    revalidatePath("/docs");
  });
}
