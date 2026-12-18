// Workspace, people, roles and the audit trail.
import { boolean, index, jsonb, pgEnum, pgTable, primaryKey, text, uniqueIndex } from "drizzle-orm/pg-core";
import { user } from "./auth";
import { id, timestamps, ts } from "./helpers";

export const workspace = pgTable("workspace", {
  id: id(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  logoUrl: text("logo_url"),
  // Modules an admin can switch off (principle 3)
  modules: jsonb("modules").$type<Record<string, boolean>>().notNull().default({}),
  settings: jsonb("settings")
    .$type<{ ackEscalationMinutes: number; currency: string }>()
    .notNull()
    .default({ ackEscalationMinutes: 2, currency: "USD" }),
  ...timestamps,
});

export const role = pgTable(
  "role",
  {
    id: id(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    key: text("key").notNull(), // owner, admin, pm, sales, member, qa, client, viewer, or custom
    name: text("name").notNull(),
    isSystem: boolean("is_system").notNull().default(false),
    ...timestamps,
  },
  (t) => [uniqueIndex("role_ws_key").on(t.workspaceId, t.key)],
);

export const rolePermission = pgTable(
  "role_permission",
  {
    roleId: text("role_id")
      .notNull()
      .references(() => role.id, { onDelete: "cascade" }),
    permission: text("permission").notNull(),
  },
  (t) => [primaryKey({ columns: [t.roleId, t.permission] })],
);

export const presenceEnum = pgEnum("presence", ["online", "in_meeting", "on_leave", "offline"]);

export const membership = pgTable(
  "membership",
  {
    id: id(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    roleId: text("role_id")
      .notNull()
      .references(() => role.id),
    title: text("title"),
    startDate: ts("start_date"),
    presence: presenceEnum("presence").notNull().default("offline"),
    /** True when the calendar set `presence` (meeting or leave); a manual choice clears it. */
    presenceAuto: boolean("presence_auto").notNull().default(false),
    active: boolean("active").notNull().default(true),
    clientId: text("client_id"), // set for Client (guest) members; FK added in work.ts relations
    onboardedAt: ts("onboarded_at"),
    checklist: jsonb("checklist").$type<Record<string, boolean>>().notNull().default({}),
    ...timestamps,
  },
  (t) => [uniqueIndex("membership_ws_user").on(t.workspaceId, t.userId), index("membership_user").on(t.userId)],
);

export const team = pgTable("team", {
  id: id(),
  workspaceId: text("workspace_id")
    .notNull()
    .references(() => workspace.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  ...timestamps,
});

export const teamMember = pgTable(
  "team_member",
  {
    teamId: text("team_id")
      .notNull()
      .references(() => team.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.teamId, t.userId] })],
);

export const invite = pgTable(
  "invite",
  {
    id: id(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    roleId: text("role_id")
      .notNull()
      .references(() => role.id),
    teamId: text("team_id").references(() => team.id),
    /** Set when inviting a client contact: they join as a guest of this client. */
    clientId: text("client_id"),
    startDate: ts("start_date"),
    token: text("token").notNull().unique(),
    invitedBy: text("invited_by").references(() => user.id),
    expiresAt: ts("expires_at").notNull(),
    acceptedAt: ts("accepted_at"),
    ...timestamps,
  },
  (t) => [index("invite_ws").on(t.workspaceId)],
);

export const activityLog = pgTable(
  "activity_log",
  {
    id: id(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    actorId: text("actor_id").references(() => user.id),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull(),
    action: text("action").notNull(),
    before: jsonb("before"),
    after: jsonb("after"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("activity_ws_entity").on(t.workspaceId, t.entityType, t.entityId)],
);
