// Tables for phases 2-10. Every table carries workspace_id (tenant isolation).
import { boolean, index, integer, jsonb, pgEnum, pgTable, primaryKey, text, uniqueIndex } from "drizzle-orm/pg-core";
import { user } from "./auth";
import { workspace } from "./core";
import { id, timestamps, ts } from "./helpers";
import { bug, client, clientLead, incident, meeting, project, task } from "./work";

const ws = () =>
  text("workspace_id")
    .notNull()
    .references(() => workspace.id, { onDelete: "cascade" });

// ---------- Phase 2: tasks ----------
export const taskDependency = pgTable(
  "task_dependency",
  {
    taskId: text("task_id")
      .notNull()
      .references(() => task.id, { onDelete: "cascade" }),
    dependsOnId: text("depends_on_id")
      .notNull()
      .references(() => task.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.taskId, t.dependsOnId] })],
);

export const label = pgTable("label", { id: id(), workspaceId: ws(), name: text("name").notNull(), color: text("color").notNull(), ...timestamps });

export const taskLabel = pgTable(
  "task_label",
  {
    taskId: text("task_id")
      .notNull()
      .references(() => task.id, { onDelete: "cascade" }),
    labelId: text("label_id")
      .notNull()
      .references(() => label.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.taskId, t.labelId] })],
);

/** Comments on any entity (task, bug, approval…). `internal` comments never reach clients. */
export const comment = pgTable(
  "comment",
  {
    id: id(),
    workspaceId: ws(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull(),
    authorId: text("author_id").references(() => user.id),
    body: text("body").notNull(),
    internal: boolean("internal").notNull().default(true),
    ...timestamps,
  },
  (t) => [index("comment_entity").on(t.entityType, t.entityId)],
);

export const attachment = pgTable("attachment", {
  id: id(),
  workspaceId: ws(),
  entityType: text("entity_type").notNull(),
  entityId: text("entity_id").notNull(),
  key: text("key").notNull(),
  name: text("name").notNull(),
  size: integer("size").notNull(),
  contentType: text("content_type").notNull(),
  uploadedBy: text("uploaded_by").references(() => user.id),
  version: integer("version").notNull().default(1),
  projectId: text("project_id").references(() => project.id, { onDelete: "cascade" }),
  clientVisible: boolean("client_visible").notNull().default(false),
  ...timestamps,
});

export const timeEntry = pgTable("time_entry", {
  id: id(),
  workspaceId: ws(),
  taskId: text("task_id").references(() => task.id, { onDelete: "cascade" }),
  projectId: text("project_id").references(() => project.id, { onDelete: "cascade" }),
  userId: text("user_id")
    .notNull()
    .references(() => user.id),
  minutes: integer("minutes").notNull(),
  startedAt: ts("started_at").notNull(),
  note: text("note"),
  ...timestamps,
});

export const savedView = pgTable("saved_view", {
  id: id(),
  workspaceId: ws(),
  userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
  projectId: text("project_id").references(() => project.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  view: text("view").notNull(), // board | list | table | timeline | calendar
  filters: jsonb("filters").$type<Record<string, unknown>>().notNull().default({}),
  ...timestamps,
});

// ---------- Phase 4: calendar, leads, bookings ----------
export const calendarEventKind = pgEnum("calendar_event_kind", ["leave", "holiday", "milestone", "other"]);
export const calendarEvent = pgTable("calendar_event", {
  id: id(),
  workspaceId: ws(),
  kind: calendarEventKind("kind").notNull(),
  title: text("title").notNull(),
  userId: text("user_id").references(() => user.id, { onDelete: "cascade" }), // leave
  projectId: text("project_id").references(() => project.id, { onDelete: "cascade" }), // milestone
  startsAt: ts("starts_at").notNull(),
  endsAt: ts("ends_at").notNull(),
  ...timestamps,
});

export const leadEvent = pgTable("lead_event", {
  id: id(),
  workspaceId: ws(),
  leadId: text("lead_id")
    .notNull()
    .references(() => clientLead.id, { onDelete: "cascade" }),
  actorId: text("actor_id").references(() => user.id),
  kind: text("kind").notNull(), // status | note | created | converted
  text: text("text").notNull(),
  ...timestamps,
});

export const bookingLink = pgTable(
  "booking_link",
  {
    id: id(),
    workspaceId: ws(),
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    description: text("description"),
    durationMin: integer("duration_min").notNull().default(30),
    hostIds: jsonb("host_ids").$type<string[]>().notNull(),
    mode: text("mode").notNull().default("round_robin"), // round_robin | everyone
    bufferMin: integer("buffer_min").notNull().default(10),
    minNoticeHours: integer("min_notice_hours").notNull().default(4),
    daysAhead: integer("days_ahead").notNull().default(14),
    active: boolean("active").notNull().default(true),
    ...timestamps,
  },
  (t) => [uniqueIndex("booking_slug").on(t.slug)],
);

export const booking = pgTable("booking", {
  id: id(),
  workspaceId: ws(),
  bookingLinkId: text("booking_link_id")
    .notNull()
    .references(() => bookingLink.id, { onDelete: "cascade" }),
  meetingId: text("meeting_id").references(() => meeting.id, { onDelete: "set null" }),
  name: text("name").notNull(),
  email: text("email").notNull(),
  note: text("note"),
  ...timestamps,
});

// ---------- Phase 5: chat + emergency room ----------
export const channelKind = pgEnum("channel_kind", ["public", "private", "dm", "project", "incident", "announcements"]);
export const channel = pgTable(
  "channel",
  {
    id: id(),
    workspaceId: ws(),
    name: text("name").notNull(),
    kind: channelKind("kind").notNull().default("public"),
    isPrivate: boolean("is_private").notNull().default(false),
    projectId: text("project_id").references(() => project.id, { onDelete: "cascade" }),
    topic: text("topic"),
    ...timestamps,
  },
  (t) => [uniqueIndex("channel_ws_name").on(t.workspaceId, t.name)],
);

export const channelMember = pgTable(
  "channel_member",
  {
    channelId: text("channel_id")
      .notNull()
      .references(() => channel.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    lastReadAt: ts("last_read_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.channelId, t.userId] })],
);

export const message = pgTable(
  "message",
  {
    id: id(),
    workspaceId: ws(),
    channelId: text("channel_id")
      .notNull()
      .references(() => channel.id, { onDelete: "cascade" }),
    authorId: text("author_id").references(() => user.id),
    parentId: text("parent_id"), // thread root
    body: text("body").notNull(),
    urgent: boolean("urgent").notNull().default(false),
    system: boolean("system").notNull().default(false),
    taskId: text("task_id").references(() => task.id, { onDelete: "set null" }),
    editedAt: ts("edited_at"),
    ...timestamps,
  },
  (t) => [index("message_channel").on(t.channelId, t.createdAt)],
);

export const messageReaction = pgTable(
  "message_reaction",
  {
    messageId: text("message_id")
      .notNull()
      .references(() => message.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    emoji: text("emoji").notNull(),
  },
  (t) => [primaryKey({ columns: [t.messageId, t.userId, t.emoji] })],
);

export const alertState = pgEnum("alert_state", ["sent", "seen", "sms_sent", "calling", "no_answer"]);
export const incidentAlert = pgTable(
  "incident_alert",
  {
    id: id(),
    workspaceId: ws(),
    incidentId: text("incident_id")
      .notNull()
      .references(() => incident.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    state: alertState("state").notNull().default("sent"),
    sentAt: ts("sent_at").notNull().defaultNow(),
    ackAt: ts("ack_at"),
    escalatedAt: ts("escalated_at"),
    ...timestamps,
  },
  (t) => [uniqueIndex("alert_incident_user").on(t.incidentId, t.userId)],
);

export const onCallShift = pgTable("on_call_shift", {
  id: id(),
  workspaceId: ws(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  startsAt: ts("starts_at").notNull(),
  endsAt: ts("ends_at").notNull(),
  ...timestamps,
});

// ---------- Phase 6: QA ----------
export const testCase = pgTable("test_case", {
  id: id(),
  workspaceId: ws(),
  projectId: text("project_id").references(() => project.id, { onDelete: "cascade" }),
  suite: text("suite").notNull().default("General"),
  title: text("title").notNull(),
  steps: text("steps").notNull().default(""),
  expected: text("expected").notNull().default(""),
  ...timestamps,
});

export const testRun = pgTable("test_run", {
  id: id(),
  workspaceId: ws(),
  projectId: text("project_id").references(() => project.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  environment: text("environment"),
  createdBy: text("created_by").references(() => user.id),
  ...timestamps,
});

export const testResultStatus = pgEnum("test_result_status", ["untested", "passed", "failed", "blocked"]);
export const testResult = pgTable(
  "test_result",
  {
    id: id(),
    workspaceId: ws(),
    runId: text("run_id")
      .notNull()
      .references(() => testRun.id, { onDelete: "cascade" }),
    caseId: text("case_id")
      .notNull()
      .references(() => testCase.id, { onDelete: "cascade" }),
    status: testResultStatus("status").notNull().default("untested"),
    note: text("note"),
    bugId: text("bug_id").references(() => bug.id, { onDelete: "set null" }),
    testedBy: text("tested_by").references(() => user.id),
    ...timestamps,
  },
  (t) => [uniqueIndex("result_run_case").on(t.runId, t.caseId)],
);

// ---------- Phase 7: automations, webhooks ----------
export const automation = pgTable("automation", {
  id: id(),
  workspaceId: ws(),
  name: text("name").notNull(),
  trigger: text("trigger").notNull(), // bug.severity_changed | lead.status_changed | task.status_changed | ...
  conditions: jsonb("conditions").$type<{ field: string; op: "eq" | "neq"; value: string }[]>().notNull().default([]),
  actions: jsonb("actions").$type<{ type: string; params: Record<string, string> }[]>().notNull().default([]),
  enabled: boolean("enabled").notNull().default(true),
  runCount: integer("run_count").notNull().default(0),
  lastRunAt: ts("last_run_at"),
  createdBy: text("created_by").references(() => user.id),
  ...timestamps,
});

export const webhook = pgTable("webhook", {
  id: id(),
  workspaceId: ws(),
  url: text("url").notNull(),
  events: jsonb("events").$type<string[]>().notNull().default([]),
  secret: text("secret").notNull(),
  active: boolean("active").notNull().default(true),
  ...timestamps,
});

// ---------- Phase 8: whiteboards, docs ----------
export const whiteboard = pgTable("whiteboard", {
  id: id(),
  workspaceId: ws(),
  title: text("title").notNull(),
  projectId: text("project_id").references(() => project.id, { onDelete: "cascade" }),
  clientId: text("client_id").references(() => client.id, { onDelete: "cascade" }),
  scene: jsonb("scene").$type<{ elements: unknown[]; files?: Record<string, unknown>; skeleton?: unknown[] }>().notNull().default({ elements: [] }),
  version: integer("version").notNull().default(0),
  shareToken: text("share_token"),
  clientVisible: boolean("client_visible").notNull().default(false),
  createdBy: text("created_by").references(() => user.id),
  ...timestamps,
});

export const doc = pgTable("doc", {
  id: id(),
  workspaceId: ws(),
  title: text("title").notNull(),
  projectId: text("project_id").references(() => project.id, { onDelete: "cascade" }),
  content: jsonb("content").$type<Record<string, unknown>>().notNull().default({ type: "doc", content: [] }),
  version: integer("version").notNull().default(0),
  createdBy: text("created_by").references(() => user.id),
  updatedBy: text("updated_by").references(() => user.id),
  ...timestamps,
});

/** Snapshots of a doc, taken on save at most every 10 minutes per editor, and before a restore. */
export const docRevision = pgTable(
  "doc_revision",
  {
    id: id(),
    docId: text("doc_id")
      .notNull()
      .references(() => doc.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    title: text("title").notNull(),
    content: jsonb("content").$type<Record<string, unknown>>().notNull(),
    createdBy: text("created_by").references(() => user.id),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("doc_revision_doc").on(t.docId, t.createdAt)],
);

/** A sticky on a whiteboard turned into a task. */
export const whiteboardLink = pgTable(
  "whiteboard_link",
  {
    boardId: text("board_id")
      .notNull()
      .references(() => whiteboard.id, { onDelete: "cascade" }),
    elementId: text("element_id").notNull(),
    taskId: text("task_id")
      .notNull()
      .references(() => task.id, { onDelete: "cascade" }),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.boardId, t.elementId] })],
);

// ---------- Phase 9: client portal ----------
export const approvalStatus = pgEnum("approval_status", ["pending", "approved", "changes_requested"]);
export const approval = pgTable("approval", {
  id: id(),
  workspaceId: ws(),
  projectId: text("project_id")
    .notNull()
    .references(() => project.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  description: text("description"),
  link: text("link"),
  status: approvalStatus("status").notNull().default("pending"),
  requestedBy: text("requested_by").references(() => user.id),
  respondedBy: text("responded_by").references(() => user.id),
  respondedAt: ts("responded_at"),
  responseComment: text("response_comment"),
  ...timestamps,
});

export const clientRequest = pgTable("client_request", {
  id: id(),
  workspaceId: ws(),
  projectId: text("project_id")
    .notNull()
    .references(() => project.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(), // bug | change | idea
  title: text("title").notNull(),
  body: text("body"),
  createdBy: text("created_by").references(() => user.id),
  taskId: text("task_id").references(() => task.id, { onDelete: "set null" }),
  ...timestamps,
});

export const incidentUpdate = pgTable("incident_update", {
  id: id(),
  workspaceId: ws(),
  incidentId: text("incident_id")
    .notNull()
    .references(() => incident.id, { onDelete: "cascade" }),
  clientId: text("client_id").references(() => client.id, { onDelete: "cascade" }),
  body: text("body").notNull(),
  authorId: text("author_id").references(() => user.id),
  ...timestamps,
});

// ---------- Phase 10: ideas ----------
export const ideaStatus = pgEnum("idea_status", ["new", "under_review", "planned", "shipped", "parked"]);
export const idea = pgTable("idea", {
  id: id(),
  workspaceId: ws(),
  title: text("title").notNull(),
  body: text("body"),
  status: ideaStatus("status").notNull().default("new"),
  authorId: text("author_id").references(() => user.id),
  taskId: text("task_id").references(() => task.id, { onDelete: "set null" }),
  projectId: text("project_id").references(() => project.id, { onDelete: "set null" }),
  ...timestamps,
});

export const ideaVote = pgTable(
  "idea_vote",
  {
    ideaId: text("idea_id")
      .notNull()
      .references(() => idea.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.ideaId, t.userId] })],
);
