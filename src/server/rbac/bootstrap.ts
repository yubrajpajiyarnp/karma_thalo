// Seeds the default roles + permissions for a workspace. Used by the seed script and,
// later, by workspace creation. No "server-only" import so scripts can use it.
import { eq } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as s from "../db/schema";
import { DEFAULT_ROLES, SYSTEM_ROLES, type SystemRoleKey } from "./permissions";

export async function seedDefaultRoles(db: PostgresJsDatabase<typeof s>, workspaceId: string) {
  const ids = {} as Record<SystemRoleKey, string>;
  for (const key of SYSTEM_ROLES) {
    const [r] = await db
      .insert(s.role)
      .values({ workspaceId, key, name: DEFAULT_ROLES[key].name, isSystem: true })
      .returning({ id: s.role.id });
    ids[key] = r!.id;
    await db.insert(s.rolePermission).values(DEFAULT_ROLES[key].permissions.map((permission) => ({ roleId: r!.id, permission })));
  }
  return ids;
}

const complete = new Set<string>();

/**
 * Adds any system role a workspace is missing (e.g. Developer, which arrived after some workspaces
 * were created), with its default permissions. Roles that exist are left exactly as they are.
 */
export async function ensureSystemRoles(db: PostgresJsDatabase<typeof s>, workspaceId: string) {
  if (complete.has(workspaceId)) return;
  const have = new Set((await db.select({ key: s.role.key }).from(s.role).where(eq(s.role.workspaceId, workspaceId))).map((r) => r.key));
  for (const key of SYSTEM_ROLES) {
    if (have.has(key)) continue;
    const [r] = await db
      .insert(s.role)
      .values({ workspaceId, key, name: DEFAULT_ROLES[key].name, isSystem: true })
      .onConflictDoNothing()
      .returning({ id: s.role.id });
    if (r) await db.insert(s.rolePermission).values(DEFAULT_ROLES[key].permissions.map((permission) => ({ roleId: r.id, permission }))).onConflictDoNothing();
  }
  complete.add(workspaceId);
}
