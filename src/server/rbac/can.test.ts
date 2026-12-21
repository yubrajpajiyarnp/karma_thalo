import { describe, expect, it } from "vitest";
import { can, assertCan, ForbiddenError, type Actor } from "./can";
import { DEFAULT_ROLES, PERMISSIONS, SYSTEM_ROLES, type SystemRoleKey } from "./permissions";

const WS = "ws-1";
const OTHER_WS = "ws-2";

function actor(role: SystemRoleKey, extra: Partial<Actor> = {}): Actor {
  return {
    userId: `u-${role}`,
    workspaceId: WS,
    permissions: new Set(DEFAULT_ROLES[role].permissions),
    projectIds: new Set(["p-mine"]),
    clientId: role === "client" ? "c-mine" : null,
    ...extra,
  };
}

// Expected default matrix for the permissions the brief calls out explicitly.
const MATRIX: Record<string, SystemRoleKey[]> = {
  "workspace:billing": ["owner"],
  "workspace:delete": ["owner"],
  "people:invite": ["owner", "admin"],
  "role:manage": ["owner", "admin"],
  "project:view_value": ["owner", "admin", "pm", "sales"],
  "project:manage_stages": ["owner", "admin", "pm"],
  "lead:edit": ["owner", "admin", "sales"],
  "lead:view_phone": ["owner", "admin", "sales"],
  "bug:change_severity": ["owner", "admin", "qa"],
  "test:manage": ["owner", "admin", "qa"],
  "incident:raise": ["owner", "admin", "pm", "sales", "developer", "member", "qa"],
  "incident:settings": ["owner", "admin"],
  "task:create": ["owner", "admin", "pm", "sales", "developer", "member", "qa"],
  "task:view": ["owner", "admin", "pm", "sales", "developer", "member", "qa", "viewer"],
  "bug:edit": ["owner", "admin", "pm", "developer", "qa"],
  "approval:respond": ["owner", "admin", "client"],
  "comment:view_internal": ["owner", "admin", "pm", "sales", "developer", "member", "qa"],
};

describe("default permission matrix", () => {
  for (const [perm, allowed] of Object.entries(MATRIX)) {
    for (const role of SYSTEM_ROLES) {
      const expected = allowed.includes(role);
      it(`${role} ${expected ? "can" : "cannot"} ${perm}`, () => {
        expect(can(actor(role), perm as never)).toBe(expected);
      });
    }
  }

  it("every default role only uses catalogued permissions", () => {
    const known = new Set<string>(PERMISSIONS);
    for (const r of SYSTEM_ROLES) for (const p of DEFAULT_ROLES[r].permissions) expect(known.has(p)).toBe(true);
  });

  it("viewer is read-only", () => {
    const writes = DEFAULT_ROLES.viewer.permissions.filter((p) => !p.endsWith(":view"));
    expect(writes).toEqual([]);
  });
});

describe("tenant isolation", () => {
  it.each(SYSTEM_ROLES)("%s cannot read another workspace's data", (role) => {
    const a = actor(role);
    for (const p of PERMISSIONS) {
      expect(can(a, p, { workspaceId: OTHER_WS })).toBe(false);
      expect(can(a, p, { workspaceId: OTHER_WS, projectId: "p-mine", clientId: "c-mine" })).toBe(false);
    }
  });

  it("assertCan throws ForbiddenError across workspaces", () => {
    expect(() => assertCan(actor("owner"), "project:view", { workspaceId: OTHER_WS })).toThrow(ForbiddenError);
  });
});

describe("project scoping", () => {
  it("member sees own project only", () => {
    expect(can(actor("member"), "task:view", { workspaceId: WS, projectId: "p-mine" })).toBe(true);
    expect(can(actor("member"), "task:view", { workspaceId: WS, projectId: "p-other" })).toBe(false);
  });
  it("admin sees all projects", () => {
    expect(can(actor("admin"), "task:view", { workspaceId: WS, projectId: "p-other" })).toBe(true);
  });
  it("sales reads progress of any project", () => {
    expect(can(actor("sales"), "project:view", { workspaceId: WS, projectId: "p-other" })).toBe(true);
  });
});

describe("client guests", () => {
  it("see only their own client's resources", () => {
    const c = actor("client");
    expect(can(c, "client_portal:view", { workspaceId: WS, clientId: "c-mine" })).toBe(true);
    expect(can(c, "client_portal:view", { workspaceId: WS, clientId: "c-other" })).toBe(false);
    expect(can(c, "client_portal:view", { workspaceId: WS })).toBe(false);
  });
  it("never see internal comments or money", () => {
    const c = actor("client");
    expect(can(c, "comment:view_internal")).toBe(false);
    expect(can(c, "project:view_value")).toBe(false);
  });
});
