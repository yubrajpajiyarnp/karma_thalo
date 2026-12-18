import "server-only";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { db, schema as s } from "@/server/db";
import { scopeProjects } from "@/modules/projects/server/queries";
import type { CurrentMember } from "@/server/session";

function scope(me: CurrentMember) {
  const sc = scopeProjects(me);
  return and(eq(s.whiteboard.workspaceId, me.workspaceId), sc ? sql`(${s.whiteboard.projectId} is null or ${sc})` : undefined);
}

export async function listBoards(me: CurrentMember, projectId?: string | null) {
  return db
    .select({
      id: s.whiteboard.id,
      title: s.whiteboard.title,
      projectId: s.whiteboard.projectId,
      projectName: s.project.name,
      clientVisible: s.whiteboard.clientVisible,
      shared: sql<boolean>`${s.whiteboard.shareToken} is not null`,
      elements: sql<number>`coalesce(jsonb_array_length(${s.whiteboard.scene}->'elements'), 0)::int`,
      updatedAt: s.whiteboard.updatedAt,
      by: s.user.name,
    })
    .from(s.whiteboard)
    .leftJoin(s.project, eq(s.project.id, s.whiteboard.projectId))
    .leftJoin(s.user, eq(s.user.id, s.whiteboard.createdBy))
    .where(and(scope(me), projectId ? eq(s.whiteboard.projectId, projectId) : undefined, isNull(s.project.deletedAt)))
    .orderBy(desc(s.whiteboard.updatedAt));
}

export async function getBoard(me: CurrentMember, id: string) {
  const [b] = await db
    .select({ board: s.whiteboard, projectName: s.project.name, clientName: s.client.name })
    .from(s.whiteboard)
    .leftJoin(s.project, eq(s.project.id, s.whiteboard.projectId))
    .leftJoin(s.client, eq(s.client.id, s.project.clientId))
    .where(and(eq(s.whiteboard.id, id), scope(me)));
  if (!b) return null;
  const links = await db
    .select({ elementId: s.whiteboardLink.elementId, taskId: s.task.id, title: s.task.title, status: s.status.name, assignee: s.user.name, projectId: s.task.projectId })
    .from(s.whiteboardLink)
    .innerJoin(s.task, eq(s.task.id, s.whiteboardLink.taskId))
    .leftJoin(s.status, eq(s.status.id, s.task.statusId))
    .leftJoin(s.user, eq(s.user.id, s.task.assigneeId))
    .where(eq(s.whiteboardLink.boardId, id))
    .orderBy(desc(s.whiteboardLink.createdAt));
  return { ...b.board, projectName: b.projectName, clientName: b.clientName, links };
}

/** Public read-only view by share token. */
export async function getSharedBoard(token: string) {
  if (!token || token.length < 20) return null;
  const [b] = await db.select({ id: s.whiteboard.id, title: s.whiteboard.title, scene: s.whiteboard.scene, updatedAt: s.whiteboard.updatedAt }).from(s.whiteboard).where(eq(s.whiteboard.shareToken, token));
  return b ?? null;
}
