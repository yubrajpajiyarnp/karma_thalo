import "server-only";
import { and, desc, eq, sql } from "drizzle-orm";
import { db, schema as s } from "@/server/db";
import type { CurrentMember } from "@/server/session";

export async function listIdeas(me: CurrentMember) {
  const rows = await db
    .select({
      id: s.idea.id,
      title: s.idea.title,
      body: s.idea.body,
      status: s.idea.status,
      createdAt: s.idea.createdAt,
      authorId: s.idea.authorId,
      authorName: s.user.name,
      authorImage: s.user.image,
      taskId: s.idea.taskId,
      taskNumber: s.task.number,
      taskProjectId: s.task.projectId,
      projectId: s.idea.projectId,
      projectName: s.project.name,
      votes: sql<number>`(select count(*)::int from ${s.ideaVote} where ${s.ideaVote.ideaId} = ${s.idea.id})`,
      voted: sql<boolean>`exists(select 1 from ${s.ideaVote} where ${s.ideaVote.ideaId} = ${s.idea.id} and ${s.ideaVote.userId} = ${me.userId})`,
    })
    .from(s.idea)
    .leftJoin(s.user, eq(s.user.id, s.idea.authorId))
    .leftJoin(s.task, eq(s.task.id, s.idea.taskId))
    .leftJoin(s.project, eq(s.project.id, s.idea.projectId))
    .where(and(eq(s.idea.workspaceId, me.workspaceId)))
    .orderBy(desc(s.idea.createdAt));
  return rows.sort((a, b) => b.votes - a.votes);
}
