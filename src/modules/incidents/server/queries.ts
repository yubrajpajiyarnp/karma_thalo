import "server-only";
import { and, asc, desc, eq, gte, inArray, isNull, lte, ne } from "drizzle-orm";
import { db, schema as s } from "@/server/db";
import { escalationLive } from "@/server/notifier";
import type { CurrentMember } from "@/server/session";

export const SEV_LABEL = { sev1: "SEV-1 Critical", sev2: "SEV-2 Major", sev3: "SEV-3 Minor" } as const;

/** Who is on call right now (first matching shift). */
export async function onCallNow(workspaceId: string, at = new Date()) {
  const [r] = await db
    .select({ id: s.user.id, name: s.user.name, image: s.user.image })
    .from(s.onCallShift)
    .innerJoin(s.user, eq(s.user.id, s.onCallShift.userId))
    .where(and(eq(s.onCallShift.workspaceId, workspaceId), lte(s.onCallShift.startsAt, at), gte(s.onCallShift.endsAt, at)))
    .orderBy(asc(s.onCallShift.startsAt))
    .limit(1);
  return r ?? null;
}

export async function listOnCall(workspaceId: string, from: Date) {
  return db
    .select({ id: s.onCallShift.id, userId: s.user.id, name: s.user.name, image: s.user.image, startsAt: s.onCallShift.startsAt, endsAt: s.onCallShift.endsAt })
    .from(s.onCallShift)
    .innerJoin(s.user, eq(s.user.id, s.onCallShift.userId))
    .where(and(eq(s.onCallShift.workspaceId, workspaceId), gte(s.onCallShift.endsAt, from)))
    .orderBy(asc(s.onCallShift.startsAt));
}

async function decorate(rows: (typeof s.incident.$inferSelect)[]) {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const [alerts, people, clients, bugs, projects] = await Promise.all([
    db
      .select({ incidentId: s.incidentAlert.incidentId, userId: s.user.id, name: s.user.name, image: s.user.image, state: s.incidentAlert.state, ackAt: s.incidentAlert.ackAt, sentAt: s.incidentAlert.sentAt, escalatedAt: s.incidentAlert.escalatedAt })
      .from(s.incidentAlert)
      .innerJoin(s.user, eq(s.user.id, s.incidentAlert.userId))
      .where(inArray(s.incidentAlert.incidentId, ids))
      .orderBy(asc(s.user.name)),
    db.select({ id: s.user.id, name: s.user.name, image: s.user.image }).from(s.user).where(inArray(s.user.id, rows.flatMap((r) => [r.leadId, r.raisedBy]).filter((x): x is string => !!x).concat("-"))),
    db.select({ id: s.client.id, name: s.client.name }).from(s.client).where(inArray(s.client.id, rows.map((r) => r.clientId).filter((x): x is string => !!x).concat("-"))),
    db.select({ id: s.bug.id, number: s.bug.number }).from(s.bug).where(inArray(s.bug.id, rows.map((r) => r.bugId).filter((x): x is string => !!x).concat("-"))),
    db.select({ id: s.project.id, name: s.project.name }).from(s.project).where(inArray(s.project.id, rows.map((r) => r.projectId).filter((x): x is string => !!x).concat("-"))),
  ]);
  return rows.map((r) => {
    const a = alerts.filter((x) => x.incidentId === r.id);
    return {
      ...r,
      lead: people.find((p) => p.id === r.leadId) ?? null,
      raiser: people.find((p) => p.id === r.raisedBy) ?? null,
      clientName: clients.find((c) => c.id === r.clientId)?.name ?? null,
      bugNumber: bugs.find((b) => b.id === r.bugId)?.number ?? null,
      projectName: projects.find((p) => p.id === r.projectId)?.name ?? null,
      alerts: a,
      seen: a.filter((x) => x.ackAt).length,
      escalationLive,
    };
  });
}

export type IncidentView = Awaited<ReturnType<typeof decorate>>[number];

export async function getOpenIncidents(me: CurrentMember) {
  const rows = await db
    .select()
    .from(s.incident)
    .where(and(eq(s.incident.workspaceId, me.workspaceId), ne(s.incident.status, "resolved")))
    .orderBy(desc(s.incident.startedAt));
  return decorate(rows);
}

export async function getIncident(me: CurrentMember, id: string) {
  const rows = await db
    .select()
    .from(s.incident)
    .where(and(eq(s.incident.workspaceId, me.workspaceId), eq(s.incident.id, id)));
  return (await decorate(rows))[0] ?? null;
}

export async function listIncidents(me: CurrentMember) {
  return db
    .select({ i: s.incident, leadName: s.user.name })
    .from(s.incident)
    .leftJoin(s.user, eq(s.user.id, s.incident.leadId))
    .where(eq(s.incident.workspaceId, me.workspaceId))
    .orderBy(desc(s.incident.startedAt))
    .limit(50);
}

/** Emergencies I haven't acknowledged yet (drives the full-screen alert). */
export async function myPendingAlerts(me: CurrentMember) {
  return db
    .select({ incidentId: s.incident.id, title: s.incident.title, severity: s.incident.severity, startedAt: s.incident.startedAt })
    .from(s.incidentAlert)
    .innerJoin(s.incident, eq(s.incident.id, s.incidentAlert.incidentId))
    .where(and(eq(s.incidentAlert.userId, me.userId), isNull(s.incidentAlert.ackAt), ne(s.incident.status, "resolved"), eq(s.incident.workspaceId, me.workspaceId)));
}
