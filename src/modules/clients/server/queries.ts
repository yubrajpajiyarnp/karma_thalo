import "server-only";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { db, schema as s } from "@/server/db";
import { scopeProjects } from "@/modules/projects/server/queries";
import { can } from "@/server/rbac/can";
import type { CurrentMember } from "@/server/session";

/** Clients that have at least one project the member can see (managers see every client). */
export async function listClients(me: CurrentMember) {
  const sc = scopeProjects(me);
  const all = can(me, "project:view_all");
  const rows = await db
    .select({
      id: s.client.id,
      name: s.client.name,
      projects: sql<number>`count(distinct ${s.project.id}) filter (where ${s.project.completedAt} is null)::int`,
      done: sql<number>`count(distinct ${s.project.id}) filter (where ${s.project.completedAt} is not null)::int`,
      pending: sql<number>`(select count(*)::int from approval a join project p on p.id = a.project_id where p.client_id = ${s.client.id} and a.status = 'pending')`,
      requests: sql<number>`(select count(*)::int from client_request r join project p on p.id = r.project_id where p.client_id = ${s.client.id} and r.created_at > now() - interval '30 days')`,
      contacts: sql<number>`(select count(*)::int from membership m where m.client_id = ${s.client.id} and m.active)`,
    })
    .from(s.client)
    .leftJoin(s.project, and(eq(s.project.clientId, s.client.id), isNull(s.project.deletedAt), sc))
    .where(and(eq(s.client.workspaceId, me.workspaceId), isNull(s.client.deletedAt)))
    .groupBy(s.client.id, s.client.name)
    .orderBy(asc(s.client.name));
  return all ? rows : rows.filter((r) => r.projects + r.done > 0);
}

export async function getClient(me: CurrentMember, id: string) {
  const [c] = await db.select({ id: s.client.id, name: s.client.name }).from(s.client).where(and(eq(s.client.id, id), eq(s.client.workspaceId, me.workspaceId), isNull(s.client.deletedAt)));
  if (!c) return null;
  const sc = scopeProjects(me);
  const projects = await db
    .select({ id: s.project.id, name: s.project.name, completedAt: s.project.completedAt, dueDate: s.project.dueDate })
    .from(s.project)
    .where(and(eq(s.project.clientId, id), isNull(s.project.deletedAt), sc))
    .orderBy(asc(s.project.completedAt), asc(s.project.name));
  if (!projects.length && !can(me, "project:view_all")) return null;
  const ids = projects.map((p) => p.id);
  const none = sql`false`;
  const [contacts, invites, approvals, requests, incidents] = await Promise.all([
    db
      .select({ id: s.user.id, name: s.user.name, email: s.user.email, image: s.user.image })
      .from(s.membership)
      .innerJoin(s.user, eq(s.user.id, s.membership.userId))
      .where(and(eq(s.membership.clientId, id), eq(s.membership.active, true))),
    db
      .select({ id: s.invite.id, email: s.invite.email, expiresAt: s.invite.expiresAt })
      .from(s.invite)
      .where(and(eq(s.invite.clientId, id), isNull(s.invite.acceptedAt))),
    db
      .select({ id: s.approval.id, title: s.approval.title, status: s.approval.status, link: s.approval.link, createdAt: s.approval.createdAt, respondedAt: s.approval.respondedAt, comment: s.approval.responseComment, projectName: s.project.name, by: s.user.name })
      .from(s.approval)
      .innerJoin(s.project, eq(s.project.id, s.approval.projectId))
      .leftJoin(s.user, eq(s.user.id, s.approval.requestedBy))
      .where(ids.length ? inArray(s.approval.projectId, ids) : none)
      .orderBy(desc(s.approval.createdAt))
      .limit(30),
    db
      .select({ id: s.clientRequest.id, kind: s.clientRequest.kind, title: s.clientRequest.title, createdAt: s.clientRequest.createdAt, taskId: s.clientRequest.taskId, projectId: s.clientRequest.projectId, status: s.status.name, by: s.user.name })
      .from(s.clientRequest)
      .leftJoin(s.task, eq(s.task.id, s.clientRequest.taskId))
      .leftJoin(s.status, eq(s.status.id, s.task.statusId))
      .leftJoin(s.user, eq(s.user.id, s.clientRequest.createdBy))
      .where(ids.length ? inArray(s.clientRequest.projectId, ids) : none)
      .orderBy(desc(s.clientRequest.createdAt))
      .limit(30),
    db
      .select({ id: s.incident.id, title: s.incident.title, status: s.incident.status, shared: s.incident.shareWithClient })
      .from(s.incident)
      .where(and(eq(s.incident.workspaceId, me.workspaceId), sql`${s.incident.status} <> 'resolved'`, sql`(${s.incident.clientId} = ${id} or ${ids.length ? inArray(s.incident.projectId, ids) : none})`)),
  ]);
  return { ...c, projects, contacts, invites, approvals, requests, incidents };
}
