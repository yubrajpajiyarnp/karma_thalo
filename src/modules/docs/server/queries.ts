import "server-only";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { db, schema as s } from "@/server/db";
import { scopeProjects } from "@/modules/projects/server/queries";
import type { CurrentMember } from "@/server/session";

export function docScope(me: CurrentMember) {
  const sc = scopeProjects(me);
  return and(eq(s.doc.workspaceId, me.workspaceId), sc ? sql`(${s.doc.projectId} is null or ${sc})` : undefined);
}

export async function listDocs(me: CurrentMember, projectId?: string | null) {
  const editor = sql<string | null>`(select name from "user" where id = ${s.doc.updatedBy})`;
  return db
    .select({ id: s.doc.id, title: s.doc.title, projectId: s.doc.projectId, projectName: s.project.name, updatedAt: s.doc.updatedAt, editor })
    .from(s.doc)
    .leftJoin(s.project, eq(s.project.id, s.doc.projectId))
    .where(and(docScope(me), projectId ? eq(s.doc.projectId, projectId) : undefined, isNull(s.project.deletedAt)))
    .orderBy(desc(s.doc.updatedAt))
    .limit(200);
}

export async function getDoc(me: CurrentMember, id: string) {
  const [d] = await db
    .select({ doc: s.doc, projectName: s.project.name, editor: s.user.name })
    .from(s.doc)
    .leftJoin(s.project, eq(s.project.id, s.doc.projectId))
    .leftJoin(s.user, eq(s.user.id, s.doc.updatedBy))
    .where(and(eq(s.doc.id, id), docScope(me)));
  if (!d) return null;
  const revisions = await db
    .select({ id: s.docRevision.id, version: s.docRevision.version, title: s.docRevision.title, createdAt: s.docRevision.createdAt, by: s.user.name })
    .from(s.docRevision)
    .leftJoin(s.user, eq(s.user.id, s.docRevision.createdBy))
    .where(eq(s.docRevision.docId, id))
    .orderBy(desc(s.docRevision.createdAt))
    .limit(30);
  return { ...d.doc, projectName: d.projectName, editor: d.editor, revisions };
}
