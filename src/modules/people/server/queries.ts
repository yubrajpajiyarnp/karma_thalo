import "server-only";
import { and, asc, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import { db, schema as s } from "@/server/db";
import { ensureSystemRoles } from "@/server/rbac/bootstrap";
import { can } from "@/server/rbac/can";
import type { CurrentMember } from "@/server/session";

export async function listPeople(me: CurrentMember, opts: { includeInactive?: boolean } = {}) {
  const showPhone = can(me, "people:view_phone");
  const rows = await db
    .select({
      id: s.user.id,
      name: s.user.name,
      email: s.user.email,
      image: s.user.image,
      phone: s.user.phone,
      skills: s.user.skills,
      timezone: s.user.timezone,
      workingHours: s.user.workingHours,
      title: s.membership.title,
      presence: s.membership.presence,
      active: s.membership.active,
      startDate: s.membership.startDate,
      roleId: s.role.id,
      roleKey: s.role.key,
      roleName: s.role.name,
    })
    .from(s.membership)
    .innerJoin(s.user, eq(s.user.id, s.membership.userId))
    .innerJoin(s.role, eq(s.role.id, s.membership.roleId))
    .where(and(eq(s.membership.workspaceId, me.workspaceId), opts.includeInactive ? undefined : eq(s.membership.active, true)))
    .orderBy(asc(s.user.name));

  const ids = rows.map((r) => r.id);
  const [workload, teams] = ids.length
    ? await Promise.all([
        db
          .select({ userId: s.task.assigneeId, open: sql<number>`count(*)::int` })
          .from(s.task)
          .innerJoin(s.status, eq(s.status.id, s.task.statusId))
          .where(and(eq(s.task.workspaceId, me.workspaceId), inArray(s.task.assigneeId, ids), eq(s.status.isDone, false), isNull(s.task.deletedAt)))
          .groupBy(s.task.assigneeId),
        db
          .select({ userId: s.teamMember.userId, name: s.team.name })
          .from(s.teamMember)
          .innerJoin(s.team, eq(s.team.id, s.teamMember.teamId))
          .where(and(eq(s.team.workspaceId, me.workspaceId), inArray(s.teamMember.userId, ids))),
      ])
    : [[], []];

  return rows.map((r) => ({
    ...r,
    phone: showPhone || r.id === me.userId ? r.phone : null,
    openTasks: workload.find((w) => w.userId === r.id)?.open ?? 0,
    teams: teams.filter((t) => t.userId === r.id).map((t) => t.name),
  }));
}

export async function listRolesAndTeams(workspaceId: string) {
  await ensureSystemRoles(db, workspaceId);
  const [roles, teams] = await Promise.all([
    db.select({ id: s.role.id, key: s.role.key, name: s.role.name }).from(s.role).where(eq(s.role.workspaceId, workspaceId)).orderBy(asc(s.role.name)),
    db.select({ id: s.team.id, name: s.team.name }).from(s.team).where(eq(s.team.workspaceId, workspaceId)).orderBy(asc(s.team.name)),
  ]);
  return { roles, teams };
}

export async function listPendingInvites(workspaceId: string) {
  return db
    .select({ id: s.invite.id, email: s.invite.email, token: s.invite.token, roleName: s.role.name, expiresAt: s.invite.expiresAt, createdAt: s.invite.createdAt })
    .from(s.invite)
    .innerJoin(s.role, eq(s.role.id, s.invite.roleId))
    .where(and(eq(s.invite.workspaceId, workspaceId), isNull(s.invite.acceptedAt), gt(s.invite.expiresAt, new Date())))
    .orderBy(asc(s.invite.createdAt));
}

export async function getMyProfile(me: CurrentMember) {
  const [row] = await db
    .select({
      name: s.user.name,
      image: s.user.image,
      phone: s.user.phone,
      timezone: s.user.timezone,
      workingHours: s.user.workingHours,
      skills: s.user.skills,
      title: s.membership.title,
      presence: s.membership.presence,
      checklist: s.membership.checklist,
      onboardedAt: s.membership.onboardedAt,
    })
    .from(s.user)
    .innerJoin(s.membership, and(eq(s.membership.userId, s.user.id), eq(s.membership.workspaceId, me.workspaceId)))
    .where(eq(s.user.id, me.userId))
    .limit(1);
  return row!;
}

/** Teams with their members, plus the active people who could be added. */
export async function listTeamsWithMembers(workspaceId: string) {
  const [teams, members, people] = await Promise.all([
    db.select({ id: s.team.id, name: s.team.name }).from(s.team).where(eq(s.team.workspaceId, workspaceId)).orderBy(asc(s.team.name)),
    db
      .select({ teamId: s.teamMember.teamId, userId: s.user.id, name: s.user.name })
      .from(s.teamMember)
      .innerJoin(s.team, eq(s.team.id, s.teamMember.teamId))
      .innerJoin(s.user, eq(s.user.id, s.teamMember.userId))
      .where(eq(s.team.workspaceId, workspaceId))
      .orderBy(asc(s.user.name)),
    db
      .select({ id: s.user.id, name: s.user.name })
      .from(s.membership)
      .innerJoin(s.user, eq(s.user.id, s.membership.userId))
      .where(and(eq(s.membership.workspaceId, workspaceId), eq(s.membership.active, true)))
      .orderBy(asc(s.user.name)),
  ]);
  return { teams: teams.map((t) => ({ ...t, members: members.filter((m) => m.teamId === t.id).map(({ userId, name }) => ({ id: userId, name })) })), people };
}
