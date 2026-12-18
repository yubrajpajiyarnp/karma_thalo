import "server-only";
import { and, asc, desc, eq, gte, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { db, schema as s } from "@/server/db";
import type { PortalViewer } from "./viewer";

/** The client's projects with progress. Only what a client may see: no money, no internal notes. */
export async function clientProjects(v: Pick<PortalViewer, "workspaceId" | "clientId">) {
  const rows = await db
    .select({ id: s.project.id, name: s.project.name, dueDate: s.project.dueDate, completedAt: s.project.completedAt, override: s.project.completionOverride })
    .from(s.project)
    .where(and(eq(s.project.workspaceId, v.workspaceId), eq(s.project.clientId, v.clientId), isNull(s.project.deletedAt)))
    .orderBy(asc(s.project.completedAt), asc(s.project.dueDate));
  if (!rows.length) return [];
  const counts = await db
    .select({ projectId: s.task.projectId, total: sql<number>`count(*)::int`, done: sql<number>`count(*) filter (where ${s.status.isDone})::int` })
    .from(s.task)
    .innerJoin(s.status, eq(s.status.id, s.task.statusId))
    .where(and(inArray(s.task.projectId, rows.map((r) => r.id)), isNull(s.task.deletedAt), isNull(s.task.parentId)))
    .groupBy(s.task.projectId);
  return rows.map((r) => {
    const c = counts.find((x) => x.projectId === r.id);
    return { ...r, completion: r.completedAt ? 100 : (r.override ?? (c?.total ? Math.round((c.done / c.total) * 100) : 0)) };
  });
}

export async function portalHome(v: PortalViewer, projectId?: string | null) {
  const projects = await clientProjects(v);
  const ids = projects.map((p) => p.id);
  const project = projects.find((p) => p.id === projectId) ?? projects.find((p) => !p.completedAt) ?? projects[0] ?? null;
  if (!ids.length) return { projects, project: null, stages: [], approvals: [], nextMeeting: null, updates: [], incidents: [] };
  const now = new Date();
  const [stages, approvals, meetings, incidents] = await Promise.all([
    project
      ? db
          .select({ id: s.projectStage.id, name: s.projectStage.name, status: s.projectStage.status, dueDate: s.projectStage.dueDate })
          .from(s.projectStage)
          .where(eq(s.projectStage.projectId, project.id))
          .orderBy(asc(s.projectStage.order))
      : Promise.resolve([]),
    db
      .select({ id: s.approval.id, title: s.approval.title, description: s.approval.description, link: s.approval.link, createdAt: s.approval.createdAt, by: s.user.name, projectName: s.project.name })
      .from(s.approval)
      .innerJoin(s.project, eq(s.project.id, s.approval.projectId))
      .leftJoin(s.user, eq(s.user.id, s.approval.requestedBy))
      .where(and(inArray(s.approval.projectId, ids), eq(s.approval.status, "pending")))
      .orderBy(asc(s.approval.createdAt)),
    db
      .select({ id: s.meeting.id, title: s.meeting.title, startsAt: s.meeting.startsAt, endsAt: s.meeting.endsAt, location: s.meeting.location, videoUrl: s.meeting.videoUrl })
      .from(s.meeting)
      .where(and(eq(s.meeting.workspaceId, v.workspaceId), eq(s.meeting.clientId, v.clientId), gte(s.meeting.endsAt, now)))
      .orderBy(asc(s.meeting.startsAt))
      .limit(1),
    sharedIncidents(v, ids),
  ]);
  return { projects, project, stages, approvals, nextMeeting: meetings[0] ?? null, updates: await recentUpdates(v, ids), incidents };
}

/** Open emergencies the team chose to share, with the updates written for this client. */
export async function sharedIncidents(v: Pick<PortalViewer, "workspaceId" | "clientId">, projectIds: string[]) {
  const rows = await db
    .select({ id: s.incident.id, title: s.incident.title, status: s.incident.status, startedAt: s.incident.createdAt })
    .from(s.incident)
    .where(
      and(
        eq(s.incident.workspaceId, v.workspaceId),
        eq(s.incident.shareWithClient, true),
        ne(s.incident.status, "resolved"),
        or(eq(s.incident.clientId, v.clientId), projectIds.length ? inArray(s.incident.projectId, projectIds) : sql`false`),
      ),
    );
  if (!rows.length) return [];
  const ups = await db
    .select({ incidentId: s.incidentUpdate.incidentId, body: s.incidentUpdate.body, createdAt: s.incidentUpdate.createdAt })
    .from(s.incidentUpdate)
    .where(and(inArray(s.incidentUpdate.incidentId, rows.map((r) => r.id)), or(isNull(s.incidentUpdate.clientId), eq(s.incidentUpdate.clientId, v.clientId))))
    .orderBy(desc(s.incidentUpdate.createdAt));
  return rows.map((r) => ({ ...r, updates: ups.filter((u) => u.incidentId === r.id) }));
}

/** What changed lately that the client is allowed to see. */
export async function recentUpdates(v: Pick<PortalViewer, "workspaceId" | "clientId">, ids: string[]) {
  const since = new Date(Date.now() - 30 * 86_400_000);
  const [decided, done, files, requests] = await Promise.all([
    db
      .select({ title: s.approval.title, status: s.approval.status, at: s.approval.respondedAt })
      .from(s.approval)
      .where(and(inArray(s.approval.projectId, ids), ne(s.approval.status, "pending"), gte(s.approval.respondedAt, since))),
    db
      .select({ title: s.task.title, at: s.task.completedAt })
      .from(s.task)
      .where(and(inArray(s.task.projectId, ids), eq(s.task.clientVisible, true), gte(s.task.completedAt, since), isNull(s.task.deletedAt))),
    db
      .select({ name: s.attachment.name, version: s.attachment.version, at: s.attachment.createdAt })
      .from(s.attachment)
      .where(and(inArray(s.attachment.projectId, ids), eq(s.attachment.clientVisible, true), gte(s.attachment.createdAt, since))),
    db
      .select({ title: s.clientRequest.title, kind: s.clientRequest.kind, at: s.clientRequest.createdAt, status: s.status.name, isDone: s.status.isDone })
      .from(s.clientRequest)
      .leftJoin(s.task, eq(s.task.id, s.clientRequest.taskId))
      .leftJoin(s.status, eq(s.status.id, s.task.statusId))
      .where(and(inArray(s.clientRequest.projectId, ids), gte(s.clientRequest.createdAt, since))),
  ]);
  const out: { text: string; at: Date; tone: "success" | "accent" | "marigold" | "tint" }[] = [
    ...decided.map((d) => ({ text: d.status === "approved" ? `You approved “${d.title}”.` : `You asked for changes to “${d.title}”.`, at: d.at!, tone: (d.status === "approved" ? "success" : "marigold") as "success" | "marigold" })),
    ...done.map((t) => ({ text: `Done: ${t.title}`, at: t.at!, tone: "success" as const })),
    ...files.map((f) => ({ text: `New file: ${f.name}${f.version > 1 ? ` (v${f.version})` : ""}`, at: f.at, tone: "accent" as const })),
    ...requests.map((r) => ({ text: `Your ${r.kind === "bug" ? "bug report" : r.kind === "idea" ? "idea" : "change request"} “${r.title}” is ${r.isDone ? "done" : `in ${r.status ?? "triage"}`}.`, at: r.at, tone: "tint" as const })),
  ];
  return out.sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, 8);
}

export async function portalFiles(v: PortalViewer) {
  const ids = (await clientProjects(v)).map((p) => p.id);
  if (!ids.length) return { files: [], boards: [] };
  const [files, boards] = await Promise.all([
    db
      .select({ id: s.attachment.id, name: s.attachment.name, key: s.attachment.key, size: s.attachment.size, version: s.attachment.version, createdAt: s.attachment.createdAt, projectName: s.project.name })
      .from(s.attachment)
      .innerJoin(s.project, eq(s.project.id, s.attachment.projectId))
      .where(and(inArray(s.attachment.projectId, ids), eq(s.attachment.clientVisible, true)))
      .orderBy(desc(s.attachment.createdAt)),
    db
      .select({ id: s.whiteboard.id, title: s.whiteboard.title, updatedAt: s.whiteboard.updatedAt, projectName: s.project.name })
      .from(s.whiteboard)
      .innerJoin(s.project, eq(s.project.id, s.whiteboard.projectId))
      .where(and(inArray(s.whiteboard.projectId, ids), eq(s.whiteboard.clientVisible, true)))
      .orderBy(desc(s.whiteboard.updatedAt)),
  ]);
  return { files, boards };
}

export async function portalBoard(v: PortalViewer, id: string) {
  const ids = (await clientProjects(v)).map((p) => p.id);
  if (!ids.length) return null;
  const [b] = await db
    .select({ id: s.whiteboard.id, title: s.whiteboard.title, scene: s.whiteboard.scene, projectName: s.project.name })
    .from(s.whiteboard)
    .innerJoin(s.project, eq(s.project.id, s.whiteboard.projectId))
    .where(and(eq(s.whiteboard.id, id), inArray(s.whiteboard.projectId, ids), eq(s.whiteboard.clientVisible, true)));
  return b ?? null;
}

export async function portalMeetings(v: PortalViewer) {
  const since = new Date(Date.now() - 30 * 86_400_000);
  return db
    .select({ id: s.meeting.id, title: s.meeting.title, startsAt: s.meeting.startsAt, endsAt: s.meeting.endsAt, location: s.meeting.location, videoUrl: s.meeting.videoUrl, agenda: s.meeting.agenda })
    .from(s.meeting)
    .where(and(eq(s.meeting.workspaceId, v.workspaceId), eq(s.meeting.clientId, v.clientId), gte(s.meeting.startsAt, since)))
    .orderBy(asc(s.meeting.startsAt));
}

/** Booking link to offer clients: the first active one. */
export async function bookingSlug(workspaceId: string) {
  const [b] = await db.select({ slug: s.bookingLink.slug }).from(s.bookingLink).where(and(eq(s.bookingLink.workspaceId, workspaceId), eq(s.bookingLink.active, true))).limit(1);
  return b?.slug ?? null;
}
