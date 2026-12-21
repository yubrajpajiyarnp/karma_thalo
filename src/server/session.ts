import { asCurrency, type Currency } from "@/lib/currency";
import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { auth } from "./auth";
import { db, schema } from "./db";
import { assertCan, type Actor, type Resource } from "./rbac/can";
import type { Permission } from "./rbac/permissions";

export type CurrentMember = Actor & {
  name: string;
  email: string;
  image: string | null;
  roleKey: string;
  roleName: string;
  workspaceName: string;
  /** The workspace's default currency for project values. */
  currency: Currency;
};

/** The signed-in user's session, or null. Deduplicated per request. */
export const getSession = cache(async () => auth.api.getSession({ headers: await headers() }));

/**
 * The signed-in member of their (first active) workspace, with role permissions and
 * project memberships loaded. Redirects to /sign-in when there is no session.
 * Workspace switching arrives with multi-workspace support; until then each user has one.
 */
export const getCurrentMember = cache(async (): Promise<CurrentMember> => {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const [row] = await db
    .select({
      workspaceId: schema.membership.workspaceId,
      roleId: schema.membership.roleId,
      clientId: schema.membership.clientId,
      roleKey: schema.role.key,
      roleName: schema.role.name,
      workspaceName: schema.workspace.name,
      workspaceSettings: schema.workspace.settings,
      // From the database, not the session cookie: a changed name or photo shows at once.
      name: schema.user.name,
      email: schema.user.email,
      image: schema.user.image,
    })
    .from(schema.membership)
    .innerJoin(schema.user, eq(schema.user.id, schema.membership.userId))
    .innerJoin(schema.role, eq(schema.role.id, schema.membership.roleId))
    .innerJoin(schema.workspace, eq(schema.workspace.id, schema.membership.workspaceId))
    .where(and(eq(schema.membership.userId, session.user.id), eq(schema.membership.active, true)))
    .limit(1);
  if (!row) redirect("/no-workspace");

  const [perms, projects] = await Promise.all([
    db.select({ p: schema.rolePermission.permission }).from(schema.rolePermission).where(eq(schema.rolePermission.roleId, row.roleId)),
    db.select({ id: schema.projectMember.projectId }).from(schema.projectMember).where(eq(schema.projectMember.userId, session.user.id)),
  ]);

  return {
    userId: session.user.id,
    name: row.name,
    email: row.email,
    image: row.image ?? null,
    workspaceId: row.workspaceId,
    workspaceName: row.workspaceName,
    currency: asCurrency(row.workspaceSettings?.currency),
    roleKey: row.roleKey,
    roleName: row.roleName,
    clientId: row.clientId,
    permissions: new Set(perms.map((p) => p.p)),
    projectIds: new Set(projects.map((p) => p.id)),
  };
});

/** Use at the top of every server action / route handler. */
export async function requirePermission(action: Permission, resource?: Omit<Resource, "workspaceId"> & { workspaceId?: string }) {
  const me = await getCurrentMember();
  assertCan(me, action, resource ? { workspaceId: resource.workspaceId ?? me.workspaceId, ...resource } : undefined);
  return me;
}

/** For pages: redirect to /forbidden instead of throwing (error messages are hidden in production). */
export async function requirePagePermission(action: Permission) {
  const me = await getCurrentMember();
  if (!me.permissions.has(action)) redirect("/forbidden");
  return me;
}
