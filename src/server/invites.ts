import "server-only";
import { and, eq, gt, isNull } from "drizzle-orm";
import { db, schema as s } from "./db";

/** A pending, unexpired invite by token, or null. */
export async function findOpenInvite(token: string) {
  const [row] = await db
    .select({
      id: s.invite.id,
      email: s.invite.email,
      workspaceId: s.invite.workspaceId,
      workspaceName: s.workspace.name,
      roleId: s.invite.roleId,
      roleName: s.role.name,
      teamId: s.invite.teamId,
      clientId: s.invite.clientId,
      startDate: s.invite.startDate,
    })
    .from(s.invite)
    .innerJoin(s.workspace, eq(s.workspace.id, s.invite.workspaceId))
    .innerJoin(s.role, eq(s.role.id, s.invite.roleId))
    .where(and(eq(s.invite.token, token), isNull(s.invite.acceptedAt), gt(s.invite.expiresAt, new Date())))
    .limit(1);
  return row ?? null;
}

/** Turns an invite into a membership for `userId`, once. Idempotent on (workspace, user). */
export async function acceptInvite(inv: NonNullable<Awaited<ReturnType<typeof findOpenInvite>>>, userId: string) {
  await db.transaction(async (tx) => {
    await tx
      .insert(s.membership)
      .values({ workspaceId: inv.workspaceId, userId, roleId: inv.roleId, clientId: inv.clientId ?? null, startDate: inv.startDate ?? new Date() })
      .onConflictDoNothing();
    if (inv.teamId) await tx.insert(s.teamMember).values({ teamId: inv.teamId, userId }).onConflictDoNothing();
    await tx.update(s.invite).set({ acceptedAt: new Date() }).where(eq(s.invite.id, inv.id));
    await tx.insert(s.activityLog).values({
      workspaceId: inv.workspaceId,
      actorId: userId,
      entityType: "membership",
      entityId: userId,
      action: "invite.accepted",
      after: { roleId: inv.roleId, teamId: inv.teamId },
    });
  });
}
