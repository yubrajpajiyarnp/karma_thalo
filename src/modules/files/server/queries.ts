import "server-only";
import { and, desc, eq, ilike, isNull, or, sql } from "drizzle-orm";
import { db, schema as s } from "@/server/db";
import { scopeProjects } from "@/modules/projects/server/queries";
import type { CurrentMember } from "@/server/session";

/** Library files plus files attached to tasks and bugs, newest version first, scoped to visible projects. */
export async function listFiles(me: CurrentMember, opts: { projectId?: string | null; q?: string | null }) {
  const a = s.attachment;
  const sc = scopeProjects(me);
  const rows = await db
    .select({
      id: a.id,
      name: a.name,
      key: a.key,
      size: a.size,
      contentType: a.contentType,
      version: a.version,
      entityType: a.entityType,
      entityId: a.entityId,
      projectId: a.projectId,
      projectName: s.project.name,
      clientVisible: a.clientVisible,
      createdAt: a.createdAt,
      by: s.user.name,
    })
    .from(a)
    .leftJoin(s.project, eq(s.project.id, a.projectId))
    .leftJoin(s.user, eq(s.user.id, a.uploadedBy))
    .where(
      and(
        eq(a.workspaceId, me.workspaceId),
        or(eq(a.entityType, "library"), eq(a.entityType, "task"), eq(a.entityType, "bug")),
        sc ? sql`(${a.projectId} is null or ${sc})` : undefined,
        opts.projectId ? eq(a.projectId, opts.projectId) : undefined,
        opts.q ? ilike(a.name, `%${opts.q.replace(/[%_]/g, "")}%`) : undefined,
        isNull(s.project.deletedAt),
      ),
    )
    .orderBy(desc(a.createdAt))
    .limit(300);
  // Group versions: library files by (project, name); others are single files.
  const groups = new Map<string, (typeof rows)[number][]>();
  for (const r of rows) {
    const k = r.entityType === "library" ? `lib:${r.projectId ?? "-"}:${r.name.toLowerCase()}` : r.id;
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  return [...groups.values()].map((vs) => {
    const sorted = vs.sort((x, y) => y.version - x.version);
    return { ...sorted[0]!, older: sorted.slice(1) };
  });
}
