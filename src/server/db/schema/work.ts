// Domain tables needed by Phase 0 (shell, seed, dashboard). Later phases add more.
import { boolean, index, integer, jsonb, pgEnum, pgTable, primaryKey, text } from "drizzle-orm/pg-core";
import { user } from "./auth";
import { workspace } from "./core";
import { id, timestamps, ts } from "./helpers";

const ws = () =>
  text("workspace_id")
    .notNull()
    .references(() => workspace.id, { onDelete: "cascade" });

export const client = pgTable("client", {
  id: id(),
  workspaceId: ws(),
  name: text("name").notNull(),
  logoUrl: text("logo_url"),
  deletedAt: ts("deleted_at"),
  ...timestamps,
});

export const projectStateEnum = pgEnum("project_state", ["on_track", "at_risk", "critical", "on_hold", "done"]);

export const project = pgTable(
  "project",
  {
    id: id(),
    workspaceId: ws(),
    name: text("name").notNull(),
    clientId: text("client_id").references(() => client.id),
    leadId: text("lead_id").references(() => user.id),
    valueCents: integer("value_cents"), // null = internal / no value
    currency: text("currency").notNull().default("USD"),
    startDate: ts("start_date"),
    dueDate: ts("due_date"),
    state: projectStateEnum("state").notNull().default("on_track"),
    completionOverride: integer("completion_override"), // 0-100; null = computed from tasks
    completedAt: ts("completed_at"),
    deletedAt: ts("deleted_at"),
    ...timestamps,
  },
  (t) => [index("project_ws").on(t.workspaceId)],
);

export const stageStatusEnum = pgEnum("stage_status", ["todo", "in_progress", "done", "blocked"]);

export const projectStage = pgTable(
  "project_stage",
  {
    id: id(),
    workspaceId: ws(),
    projectId: text("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    order: integer("order").notNull(),
    ownerId: text("owner_id").references(() => user.id),
    status: stageStatusEnum("status").notNull().default("todo"),
    dueDate: ts("due_date"),
    note: text("note"),
    ...timestamps,
  },
  (t) => [index("stage_project").on(t.projectId)],
);

export const projectMember = pgTable(
  "project_member",
  {
    projectId: text("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.projectId, t.userId] })],
);

// Configurable task statuses (principle 4)
export const status = pgTable("status", {
  id: id(),
  workspaceId: ws(),
  name: text("name").notNull(),
  order: integer("order").notNull(),
  isDone: boolean("is_done").notNull().default(false),
  wipLimit: integer("wip_limit"),
  ...timestamps,
});

export const priorityEnum = pgEnum("priority", ["high", "medium", "low"]);

export const task = pgTable(
  "task",
  {
    id: id(),
    workspaceId: ws(),
    projectId: text("project_id").references(() => project.id, { onDelete: "cascade" }),
    statusId: text("status_id")
      .notNull()
      .references(() => status.id),
    title: text("title").notNull(),
    description: text("description"),
    assigneeId: text("assignee_id").references(() => user.id),
    priority: priorityEnum("priority").notNull().default("medium"),
    dueAt: ts("due_at"),
    clientVisible: boolean("client_visible").notNull().default(false),
    position: integer("position").notNull().default(0),
    number: integer("number"), // human id per workspace (T-12)
    parentId: text("parent_id"), // subtasks
    startAt: ts("start_at"),
    estimateMin: integer("estimate_min"),
    checklist: jsonb("checklist").$type<{ id: string; text: string; done: boolean }[]>().notNull().default([]),
    recurrence: text("recurrence"), // daily | weekly | monthly
    customFields: jsonb("custom_fields").$type<Record<string, string>>().notNull().default({}),
    completedAt: ts("completed_at"),
    createdBy: text("created_by"),
    deletedAt: ts("deleted_at"),
    ...timestamps,
  },
  (t) => [index("task_ws_project").on(t.workspaceId, t.projectId), index("task_assignee").on(t.assigneeId)],
);

export const severityEnum = pgEnum("bug_severity", ["critical", "high", "medium", "low"]);
export const bugStatusEnum = pgEnum("bug_status", ["open", "in_progress", "fixed", "verified", "closed"]);

export const bug = pgTable(
  "bug",
  {
    id: id(),
    workspaceId: ws(),
    number: integer("number").notNull(), // BUG-142
    title: text("title").notNull(),
    severity: severityEnum("severity").notNull(),
    priority: integer("priority").notNull(), // 1..4 => P1..P4
    status: bugStatusEnum("status").notNull().default("open"),
    projectId: text("project_id").references(() => project.id),
    reporterId: text("reporter_id").references(() => user.id),
    assigneeId: text("assignee_id").references(() => user.id),
    environment: text("environment"),
    steps: text("steps"),
    expected: text("expected"),
    actual: text("actual"),
    fixBy: ts("fix_by"),
    linkedTaskId: text("linked_task_id").references(() => task.id),
    ...timestamps,
  },
  (t) => [index("bug_ws").on(t.workspaceId)],
);

export const leadStatusEnum = pgEnum("lead_status", ["not_satisfied", "satisfied", "willing"]);

export const clientLead = pgTable("client_lead", {
  id: id(),
  workspaceId: ws(),
  contactName: text("contact_name").notNull(),
  businessName: text("business_name").notNull(),
  phone: text("phone").notNull(), // personal data
  email: text("email"),
  ownerId: text("owner_id").references(() => user.id),
  followUpAt: ts("follow_up_at"),
  status: leadStatusEnum("status").notNull().default("willing"),
  source: text("source"),
  notes: text("notes"),
  convertedClientId: text("converted_client_id").references(() => client.id),
  ...timestamps,
});

export const meeting = pgTable("meeting", {
  id: id(),
  workspaceId: ws(),
  title: text("title").notNull(),
  kind: text("kind").notNull().default("internal"), // internal | client | onboarding
  startsAt: ts("starts_at").notNull(),
  endsAt: ts("ends_at").notNull(),
  location: text("location"),
  videoUrl: text("video_url"),
  clientId: text("client_id").references(() => client.id),
  agenda: text("agenda"),
  notes: text("notes"),
  recurrence: text("recurrence"),
  createdBy: text("created_by"),
  externalAttendees: jsonb("external_attendees").$type<{ name: string; email: string }[]>().notNull().default([]),
  ...timestamps,
});

export const meetingAttendee = pgTable(
  "meeting_attendee",
  {
    meetingId: text("meeting_id")
      .notNull()
      .references(() => meeting.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.meetingId, t.userId] })],
);

export const incidentSeverityEnum = pgEnum("incident_severity", ["sev1", "sev2", "sev3"]);
export const incidentStatusEnum = pgEnum("incident_status", ["open", "mitigated", "resolved"]);

export const incident = pgTable("incident", {
  id: id(),
  workspaceId: ws(),
  title: text("title").notNull(),
  severity: incidentSeverityEnum("severity").notNull(),
  status: incidentStatusEnum("status").notNull().default("open"),
  leadId: text("lead_id").references(() => user.id),
  projectId: text("project_id").references(() => project.id),
  bugId: text("bug_id").references(() => bug.id),
  clientId: text("client_id").references(() => client.id),
  channelId: text("channel_id"),
  description: text("description"),
  checklist: jsonb("checklist")
    .$type<{ id: string; text: string; done: boolean }[]>()
    .notNull()
    .default([
      { id: "stop", text: "Stop the damage", done: false },
      { id: "client", text: "Tell the client", done: false },
      { id: "fix", text: "Fix the cause", done: false },
      { id: "pm", text: "Write the post-mortem", done: false },
    ]),
  postmortemDocId: text("postmortem_doc_id"),
  shareWithClient: boolean("share_with_client").notNull().default(false),
  raisedBy: text("raised_by"),
  timeline: jsonb("timeline").$type<{ at: string; by: string; text: string }[]>().notNull().default([]),
  startedAt: ts("started_at").notNull().defaultNow(),
  resolvedAt: ts("resolved_at"),
  ...timestamps,
});

export const announcement = pgTable("announcement", {
  id: id(),
  workspaceId: ws(),
  authorId: text("author_id").references(() => user.id),
  title: text("title").notNull(),
  body: text("body").notNull(),
  pinned: boolean("pinned").notNull().default(false),
  kudos: integer("kudos").notNull().default(0),
  ...timestamps,
});
