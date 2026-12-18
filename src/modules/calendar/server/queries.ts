import "server-only";
import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import { db, schema as s } from "@/server/db";
import { can, ForbiddenError } from "@/server/rbac/can";
import type { CurrentMember } from "@/server/session";
import { scopeProjects } from "@/modules/projects/server/queries";
import { occurrences, type CalEvent, type LayerKey } from "../range";

export type CalendarFilter = { from: Date; to: Date; layers: Set<LayerKey>; teamId?: string | null; projectId?: string | null };

const HOUR = 3_600_000;

export function maskPhone(phone: string) {
  return phone.replace(/\d(?=(?:\D*\d){2})/g, "•");
}

async function teamUserIds(workspaceId: string, teamId: string) {
  const rows = await db
    .select({ id: s.teamMember.userId })
    .from(s.teamMember)
    .innerJoin(s.team, eq(s.team.id, s.teamMember.teamId))
    .where(and(eq(s.team.id, teamId), eq(s.team.workspaceId, workspaceId)));
  return new Set(rows.map((r) => r.id));
}

/** Every visible event in [from, to), normalised for the calendar views. */
export async function getCalendar(me: CurrentMember, f: CalendarFilter): Promise<CalEvent[]> {
  const W = me.workspaceId;
  const out: CalEvent[] = [];
  const team = f.teamId ? await teamUserIds(W, f.teamId) : null;
  const project = f.projectId
    ? (await db.select().from(s.project).where(and(eq(s.project.id, f.projectId), eq(s.project.workspaceId, W), scopeProjects(me))))[0]
    : null;
  if (f.projectId && !project) throw new ForbiddenError("project:view");
  const seesAllMeetings = can(me, "project:view_all");

  if (f.layers.has("meetings")) {
    const rows = await db
      .select()
      .from(s.meeting)
      .where(
        and(
          eq(s.meeting.workspaceId, W),
          lt(s.meeting.startsAt, f.to),
          or(gte(s.meeting.endsAt, f.from), isNotNull(s.meeting.recurrence)),
          project ? (project.clientId ? eq(s.meeting.clientId, project.clientId) : sql`false`) : undefined,
        ),
      );
    const att = rows.length
      ? await db.select().from(s.meetingAttendee).where(inArray(s.meetingAttendee.meetingId, rows.map((r) => r.id)))
      : [];
    for (const m of rows) {
      const users = att.filter((a) => a.meetingId === m.id).map((a) => a.userId);
      if (!seesAllMeetings && !users.includes(me.userId) && m.createdBy !== me.userId) continue;
      const len = m.endsAt.getTime() - m.startsAt.getTime();
      for (const start of occurrences(m.startsAt, m.endsAt, m.recurrence, f.from, f.to)) {
        out.push({
          key: `m:${m.id}:${start.getTime()}`,
          id: m.id,
          kind: m.kind === "booking" ? "booking" : "meeting",
          title: m.title,
          start,
          end: new Date(start.getTime() + len),
          allDay: false,
          href: `/calendar/meetings/${m.id}`,
          userIds: users,
          projectId: null,
          meta: m.location ?? (m.videoUrl ? "Video call" : null),
          done: false,
          minutes: Math.round(len / 60_000),
        });
      }
    }
  }

  if (f.layers.has("tasks")) {
    const rows = await db
      .select({
        id: s.task.id,
        title: s.task.title,
        number: s.task.number,
        dueAt: s.task.dueAt,
        assigneeId: s.task.assigneeId,
        projectId: s.task.projectId,
        projectName: s.project.name,
        estimateMin: s.task.estimateMin,
        isDone: s.status.isDone,
        createdBy: s.task.createdBy,
      })
      .from(s.task)
      .innerJoin(s.status, eq(s.status.id, s.task.statusId))
      .leftJoin(s.project, eq(s.project.id, s.task.projectId))
      .where(
        and(
          eq(s.task.workspaceId, W),
          isNull(s.task.deletedAt),
          isNull(s.task.parentId),
          gte(s.task.dueAt, f.from),
          lt(s.task.dueAt, f.to),
          project ? eq(s.task.projectId, project.id) : undefined,
          or(
            and(isNotNull(s.task.projectId), scopeProjects(me) ?? sql`true`),
            and(isNull(s.task.projectId), or(eq(s.task.assigneeId, me.userId), eq(s.task.createdBy, me.userId))),
          ),
        ),
      );
    for (const t of rows) {
      out.push({
        key: `t:${t.id}`,
        id: t.id,
        kind: "task",
        title: t.title,
        start: t.dueAt!,
        end: t.dueAt!,
        allDay: true,
        href: t.projectId ? `/projects/${t.projectId}/board?task=${t.id}` : `/my-work?task=${t.id}`,
        userIds: t.assigneeId ? [t.assigneeId] : [],
        projectId: t.projectId,
        meta: t.projectName ? `T-${t.number} · ${t.projectName}` : `T-${t.number}`,
        done: t.isDone,
        minutes: t.estimateMin ?? 60,
      });
    }
  }

  if (f.layers.has("milestones")) {
    const [stages, projects, events] = await Promise.all([
      db
        .select({ id: s.projectStage.id, name: s.projectStage.name, dueDate: s.projectStage.dueDate, status: s.projectStage.status, ownerId: s.projectStage.ownerId, projectId: s.project.id, projectName: s.project.name })
        .from(s.projectStage)
        .innerJoin(s.project, eq(s.project.id, s.projectStage.projectId))
        .where(
          and(
            eq(s.project.workspaceId, W),
            isNull(s.project.deletedAt),
            gte(s.projectStage.dueDate, f.from),
            lt(s.projectStage.dueDate, f.to),
            project ? eq(s.project.id, project.id) : undefined,
            scopeProjects(me),
          ),
        ),
      db
        .select({ id: s.project.id, name: s.project.name, dueDate: s.project.dueDate, leadId: s.project.leadId })
        .from(s.project)
        .where(
          and(eq(s.project.workspaceId, W), isNull(s.project.deletedAt), gte(s.project.dueDate, f.from), lt(s.project.dueDate, f.to), project ? eq(s.project.id, project.id) : undefined, scopeProjects(me)),
        ),
      db
        .select()
        .from(s.calendarEvent)
        .where(and(eq(s.calendarEvent.workspaceId, W), eq(s.calendarEvent.kind, "milestone"), lt(s.calendarEvent.startsAt, f.to), gte(s.calendarEvent.endsAt, f.from), project ? eq(s.calendarEvent.projectId, project.id) : undefined)),
    ]);
    for (const st of stages)
      out.push({
        key: `st:${st.id}`,
        id: st.id,
        kind: "milestone",
        title: `${st.name} due`,
        start: st.dueDate!,
        end: st.dueDate!,
        allDay: true,
        href: `/projects/${st.projectId}`,
        userIds: st.ownerId ? [st.ownerId] : [],
        projectId: st.projectId,
        meta: st.projectName,
        done: st.status === "done",
        minutes: 0,
      });
    for (const p of projects)
      out.push({ key: `p:${p.id}`, id: p.id, kind: "milestone", title: `${p.name} launch`, start: p.dueDate!, end: p.dueDate!, allDay: true, href: `/projects/${p.id}`, userIds: p.leadId ? [p.leadId] : [], projectId: p.id, meta: "Project due", done: false, minutes: 0 });
    for (const e of events)
      out.push({ key: `ce:${e.id}`, id: e.id, kind: "milestone", title: e.title, start: e.startsAt, end: e.endsAt, allDay: true, href: e.projectId ? `/projects/${e.projectId}` : null, userIds: [], projectId: e.projectId, meta: null, done: false, minutes: 0 });
  }

  if (f.layers.has("leave")) {
    const rows = await db
      .select({ e: s.calendarEvent, name: s.user.name })
      .from(s.calendarEvent)
      .leftJoin(s.user, eq(s.user.id, s.calendarEvent.userId))
      .where(and(eq(s.calendarEvent.workspaceId, W), inArray(s.calendarEvent.kind, ["leave", "holiday", "other"]), lt(s.calendarEvent.startsAt, f.to), gte(s.calendarEvent.endsAt, f.from)));
    for (const { e, name } of rows)
      out.push({
        key: `ce:${e.id}`,
        id: e.id,
        kind: e.kind === "leave" ? "leave" : "holiday",
        title: e.kind === "leave" ? `${name ?? "Someone"} · ${e.title}` : e.title,
        start: e.startsAt,
        end: e.endsAt,
        allDay: true,
        href: null,
        userIds: e.userId ? [e.userId] : [],
        projectId: null,
        meta: e.kind,
        done: false,
        minutes: 0,
      });
  }

  if (f.layers.has("leads") && can(me, "lead:view") && !project) {
    const rows = await db
      .select({ l: s.clientLead, ownerName: s.user.name })
      .from(s.clientLead)
      .leftJoin(s.user, eq(s.user.id, s.clientLead.ownerId))
      .where(and(eq(s.clientLead.workspaceId, W), gte(s.clientLead.followUpAt, f.from), lt(s.clientLead.followUpAt, f.to)));
    for (const { l, ownerName } of rows)
      out.push({
        key: `l:${l.id}`,
        id: l.id,
        kind: "lead",
        title: l.businessName,
        start: l.followUpAt!,
        end: new Date(l.followUpAt!.getTime() + HOUR / 2),
        allDay: false,
        href: `/calendar/leads/${l.id}`,
        userIds: l.ownerId ? [l.ownerId] : [],
        projectId: null,
        meta: `${l.contactName}${ownerName ? ` · ${ownerName.split(" ")[0]}` : ""}`,
        done: !!l.convertedClientId,
        minutes: 30,
        status: l.status,
      });
  }

  // Team filter: keep events that involve someone in the team (workspace-wide ones stay).
  const kept = team ? out.filter((e) => e.userIds.length === 0 || e.userIds.some((u) => team.has(u))) : out;
  return kept.sort((a, b) => a.start.getTime() - b.start.getTime() || Number(b.allDay) - Number(a.allDay));
}

export async function getCalendarFilters(me: CurrentMember) {
  const [teams, projects, people] = await Promise.all([
    db.select({ id: s.team.id, name: s.team.name }).from(s.team).where(eq(s.team.workspaceId, me.workspaceId)).orderBy(asc(s.team.name)),
    db
      .select({ id: s.project.id, name: s.project.name, clientId: s.project.clientId })
      .from(s.project)
      .where(and(eq(s.project.workspaceId, me.workspaceId), isNull(s.project.deletedAt), scopeProjects(me)))
      .orderBy(asc(s.project.name)),
    listStaff(me.workspaceId),
  ]);
  return { teams, projects, people };
}

export async function listStaff(workspaceId: string, teamId?: string | null) {
  const rows = await db
    .select({ id: s.user.id, name: s.user.name, image: s.user.image, email: s.user.email, timezone: s.user.timezone, workingHours: s.user.workingHours, roleName: s.role.name, presence: s.membership.presence })
    .from(s.membership)
    .innerJoin(s.user, eq(s.user.id, s.membership.userId))
    .innerJoin(s.role, eq(s.role.id, s.membership.roleId))
    .where(and(eq(s.membership.workspaceId, workspaceId), eq(s.membership.active, true), sql`${s.role.key} <> 'client'`))
    .orderBy(asc(s.user.name));
  if (!teamId) return rows;
  const ids = await teamUserIds(workspaceId, teamId);
  return rows.filter((r) => ids.has(r.id));
}

// ---------------- Leads ----------------

export async function listLeads(me: CurrentMember, opts: { from?: Date; to?: Date; status?: string } = {}) {
  if (!can(me, "lead:view")) throw new ForbiddenError("lead:view");
  const seesPhone = can(me, "lead:view_phone");
  const rows = await db
    .select({ l: s.clientLead, ownerName: s.user.name, ownerImage: s.user.image })
    .from(s.clientLead)
    .leftJoin(s.user, eq(s.user.id, s.clientLead.ownerId))
    .where(
      and(
        eq(s.clientLead.workspaceId, me.workspaceId),
        opts.from ? gte(s.clientLead.followUpAt, opts.from) : undefined,
        opts.to ? lt(s.clientLead.followUpAt, opts.to) : undefined,
        opts.status ? eq(s.clientLead.status, opts.status as "willing") : undefined,
      ),
    )
    .orderBy(sql`${s.clientLead.followUpAt} asc nulls last`);
  return rows.map(({ l, ownerName, ownerImage }) => ({ ...l, phone: seesPhone ? l.phone : maskPhone(l.phone), seesPhone, ownerName, ownerImage }));
}

export type LeadRow = Awaited<ReturnType<typeof listLeads>>[number];

export async function getLead(me: CurrentMember, id: string) {
  if (!can(me, "lead:view")) throw new ForbiddenError("lead:view");
  const [row] = await db
    .select({ l: s.clientLead, ownerName: s.user.name, clientName: s.client.name })
    .from(s.clientLead)
    .leftJoin(s.user, eq(s.user.id, s.clientLead.ownerId))
    .leftJoin(s.client, eq(s.client.id, s.clientLead.convertedClientId))
    .where(and(eq(s.clientLead.id, id), eq(s.clientLead.workspaceId, me.workspaceId)));
  if (!row) return null;
  const history = await db
    .select({ e: s.leadEvent, actorName: s.user.name, actorImage: s.user.image })
    .from(s.leadEvent)
    .leftJoin(s.user, eq(s.user.id, s.leadEvent.actorId))
    .where(eq(s.leadEvent.leadId, id))
    .orderBy(desc(s.leadEvent.createdAt));
  const seesPhone = can(me, "lead:view_phone");
  return { ...row.l, phone: seesPhone ? row.l.phone : maskPhone(row.l.phone), seesPhone, ownerName: row.ownerName, clientName: row.clientName, history };
}

// ---------------- Meetings ----------------

export async function getMeeting(me: CurrentMember, id: string) {
  const [m] = await db
    .select({ m: s.meeting, clientName: s.client.name, creatorName: s.user.name })
    .from(s.meeting)
    .leftJoin(s.client, eq(s.client.id, s.meeting.clientId))
    .leftJoin(s.user, eq(s.user.id, s.meeting.createdBy))
    .where(and(eq(s.meeting.id, id), eq(s.meeting.workspaceId, me.workspaceId)));
  if (!m) return null;
  const attendees = await db
    .select({ id: s.user.id, name: s.user.name, image: s.user.image, email: s.user.email })
    .from(s.meetingAttendee)
    .innerJoin(s.user, eq(s.user.id, s.meetingAttendee.userId))
    .where(eq(s.meetingAttendee.meetingId, id));
  const isIn = attendees.some((a) => a.id === me.userId) || m.m.createdBy === me.userId;
  if (!isIn && !can(me, "project:view_all")) throw new ForbiddenError("meeting:schedule");
  return { ...m.m, clientName: m.clientName, creatorName: m.creatorName, attendees, canEdit: isIn && can(me, "meeting:schedule") || m.m.createdBy === me.userId || can(me, "workspace:manage") };
}

// ---------------- Booking links ----------------

export async function listBookingLinks(me: CurrentMember) {
  const links = await db.select().from(s.bookingLink).where(eq(s.bookingLink.workspaceId, me.workspaceId)).orderBy(asc(s.bookingLink.title));
  if (!links.length) return [];
  const counts = await db
    .select({ id: s.booking.bookingLinkId, n: sql<number>`count(*)::int` })
    .from(s.booking)
    .where(inArray(s.booking.bookingLinkId, links.map((l) => l.id)))
    .groupBy(s.booking.bookingLinkId);
  return links.map((l) => ({ ...l, bookings: counts.find((c) => c.id === l.id)?.n ?? 0 }));
}
