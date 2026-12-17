// Pure permission check: no I/O, so it is easy to test exhaustively.
import type { Permission } from "./permissions";

export type Actor = {
  userId: string;
  workspaceId: string;
  permissions: ReadonlySet<string>;
  /** Projects the actor belongs to (for project-scoped checks). */
  projectIds?: ReadonlySet<string>;
  /** Set when the actor is a client guest. */
  clientId?: string | null;
};

export type Resource = {
  workspaceId: string;
  projectId?: string | null;
  clientId?: string | null;
};

/**
 * Can `actor` perform `action` on `resource`?
 * 1. Tenant isolation first: a resource in another workspace is always denied.
 * 2. The actor's role must hold the permission.
 * 3. Project-scoped resources need membership unless the role has project:view_all
 *    (owners/admins get it through the full permission set).
 * 4. Client guests only ever see resources of their own client.
 */
export function can(actor: Actor, action: Permission, resource?: Resource): boolean {
  if (resource && resource.workspaceId !== actor.workspaceId) return false;
  if (!actor.permissions.has(action)) return false;
  if (!resource) return true;

  if (actor.clientId) {
    return resource.clientId != null && resource.clientId === actor.clientId;
  }

  if (resource.projectId && !actor.permissions.has("project:view_all")) {
    return actor.projectIds?.has(resource.projectId) ?? false;
  }
  return true;
}

export class ForbiddenError extends Error {
  constructor(action: string) {
    super(`Forbidden: ${action}`);
    this.name = "ForbiddenError";
  }
}

export function assertCan(actor: Actor, action: Permission, resource?: Resource): void {
  if (!can(actor, action, resource)) throw new ForbiddenError(action);
}
