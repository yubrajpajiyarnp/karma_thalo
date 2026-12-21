// Catalogue of every permission (resource:action). Which role holds which is data
// (role_permission rows); DEFAULT_ROLES below is only what new workspaces are seeded with.

export const PERMISSIONS = [
  "workspace:manage",
  "workspace:billing",
  "workspace:delete",
  "workspace:transfer",
  "people:view",
  "people:invite",
  "people:manage",
  "people:view_phone",
  "role:manage",
  "module:manage",
  "project:view",
  "project:view_all",
  "project:create",
  "project:edit",
  "project:view_value",
  "project:manage_stages",
  "project:invite_client",
  "task:view",
  "task:create",
  "task:edit",
  "task:assign",
  "comment:create",
  "comment:view_internal",
  "whiteboard:edit",
  "doc:edit",
  "time:log",
  "chat:use",
  "meeting:schedule",
  "booking:manage",
  "lead:view",
  "lead:edit",
  "lead:view_phone",
  "bug:view",
  "bug:create",
  "bug:edit",
  "bug:change_severity",
  "test:manage",
  "incident:raise",
  "incident:manage",
  "incident:settings",
  "announcement:create",
  "report:view",
  "audit:view",
  "client_portal:view",
  "approval:respond",
  "request:create",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export const SYSTEM_ROLES = ["owner", "admin", "pm", "sales", "developer", "member", "qa", "client", "viewer"] as const;
export type SystemRoleKey = (typeof SYSTEM_ROLES)[number];

const MEMBER: Permission[] = [
  "people:view",
  "project:view",
  "task:view",
  "task:create",
  "task:edit",
  "comment:create",
  "comment:view_internal",
  "whiteboard:edit",
  "doc:edit",
  "time:log",
  "chat:use",
  "bug:view",
  "bug:create",
  "incident:raise",
];

const ALL = [...PERMISSIONS];
const OWNER_ONLY: Permission[] = ["workspace:billing", "workspace:delete", "workspace:transfer"];

export const DEFAULT_ROLES: Record<SystemRoleKey, { name: string; permissions: Permission[] }> = {
  owner: { name: "Owner", permissions: ALL },
  admin: { name: "Admin", permissions: ALL.filter((p) => !OWNER_ONLY.includes(p)) },
  pm: {
    name: "Project Manager",
    permissions: [
      ...MEMBER,
      "project:create",
      "project:edit",
      "project:view_value",
      "project:manage_stages",
      "project:invite_client",
      "task:assign",
      "meeting:schedule",
      "people:view_phone",
      "bug:edit",
      "incident:manage",
      "announcement:create",
      "report:view",
    ],
  },
  sales: {
    name: "Sales / Account Manager",
    permissions: [
      ...MEMBER,
      "project:view_all",
      "project:view_value",
      "lead:view",
      "lead:edit",
      "lead:view_phone",
      "booking:manage",
      "meeting:schedule",
      "report:view",
    ],
  },
  // Builds and fixes: everything a member does, plus moving bugs along (status, fix notes).
  developer: { name: "Developer", permissions: [...MEMBER, "bug:edit"] },
  member: { name: "Member", permissions: MEMBER },
  qa: {
    name: "QA / Tester",
    permissions: [...MEMBER, "bug:edit", "bug:change_severity", "test:manage"],
  },
  client: {
    name: "Client (guest)",
    permissions: ["client_portal:view", "approval:respond", "request:create"],
  },
  viewer: { name: "Viewer", permissions: ["project:view", "task:view", "bug:view"] },
};
