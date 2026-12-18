"use server";
import { and, eq, isNull, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { run, UserError } from "@/server/action";
import { logActivity } from "@/server/activity";
import { db, schema as s } from "@/server/db";
import { can, ForbiddenError } from "@/server/rbac/can";
import { requirePermission } from "@/server/session";
import { MAX_UPLOAD_BYTES, putObject, wsKey } from "@/server/storage";

// Office docs, PDFs, images, archives and design files. Executables and HTML are refused.
const BLOCKED = /\.(exe|bat|cmd|sh|msi|dll|js|mjs|html?|svg|php|jar|scr)$/i;

export async function uploadLibraryFiles(form: FormData) {
  return run(async () => {
    const me = await requirePermission("doc:edit");
    const projectId = (form.get("projectId") as string) || null;
    if (projectId && !can(me, "project:view", { workspaceId: me.workspaceId, projectId })) throw new ForbiddenError("project:view");
    const files = form.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
    if (!files.length) throw new UserError("Pick at least one file.");
    if (files.length > 10) throw new UserError("Upload up to 10 files at a time.");
    for (const file of files) {
      if (file.size > MAX_UPLOAD_BYTES) throw new UserError(`${file.name} is over 10 MB.`);
      if (BLOCKED.test(file.name)) throw new UserError(`${file.name}: that file type isn't allowed.`);
    }
    for (const file of files) {
      const name = file.name.slice(0, 180);
      const [prev] = await db
        .select({ v: sql<number>`coalesce(max(${s.attachment.version}), 0)::int` })
        .from(s.attachment)
        .where(and(eq(s.attachment.workspaceId, me.workspaceId), eq(s.attachment.entityType, "library"), projectId ? eq(s.attachment.projectId, projectId) : isNull(s.attachment.projectId), sql`lower(${s.attachment.name}) = lower(${name})`));
      const version = (prev?.v ?? 0) + 1;
      const safe = name.replace(/[^\w.-]+/g, "_").slice(-80);
      const key = wsKey(me.workspaceId, "library", projectId ?? "studio", `${Date.now()}-v${version}-${safe}`);
      await putObject(key, Buffer.from(await file.arrayBuffer()), file.type || "application/octet-stream");
      const [row] = await db
        .insert(s.attachment)
        .values({ workspaceId: me.workspaceId, entityType: "library", entityId: projectId ?? "studio", key, name, size: file.size, contentType: file.type || "application/octet-stream", uploadedBy: me.userId, projectId, version })
        .returning({ id: s.attachment.id });
      await logActivity({ workspaceId: me.workspaceId, actorId: me.userId, entityType: "file", entityId: row!.id, action: "uploaded", after: { name, version } });
    }
    revalidatePath("/docs");
  });
}

export async function setFileClientVisible(id: string, visible: boolean) {
  return run(async () => {
    const me = await requirePermission("project:invite_client");
    await db.update(s.attachment).set({ clientVisible: visible }).where(and(eq(s.attachment.id, id), eq(s.attachment.workspaceId, me.workspaceId)));
    await logActivity({ workspaceId: me.workspaceId, actorId: me.userId, entityType: "file", entityId: id, action: visible ? "shared_with_client" : "unshared_with_client" });
    revalidatePath("/docs");
  });
}
