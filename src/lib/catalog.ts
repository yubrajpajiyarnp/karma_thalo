// Client-safe catalogues shared by settings pages and server code.

/** Notification kinds people can tune. In-app is always on; urgent ones always email. */
export const NOTIFICATION_KINDS = [
  { kind: "assigned", label: "Assigned to me", hint: "A task or bug is given to you" },
  { kind: "mentioned", label: "@mentions", hint: "Someone mentions you in a comment or chat" },
  { kind: "dm", label: "Direct messages and threads", hint: "New DMs and replies in threads you're in" },
  { kind: "step_owner", label: "Project steps", hint: "You become the owner of a project step" },
  { kind: "meeting", label: "Meetings", hint: "Invites, changes and cancellations" },
  { kind: "meeting_reminder", label: "Meeting reminders", hint: "15 minutes before a meeting starts" },
  { kind: "lead", label: "Client leads", hint: "Leads assigned to you or changing status" },
  { kind: "lead_followup", label: "Lead follow-ups", hint: "When a follow-up you set is due" },
  { kind: "bug", label: "Bugs", hint: "Bugs you reported or own change" },
  { kind: "critical_bug", label: "Critical bugs", hint: "A critical bug lands in your project" },
  { kind: "critical_project", label: "Projects at risk", hint: "A project you lead turns critical" },
  { kind: "approval", label: "Client approvals", hint: "A client approves or asks for changes" },
  { kind: "client_request", label: "Client requests", hint: "A client reports a bug, asks for a change or shares an idea" },
  { kind: "incident", label: "Emergencies", hint: "Always delivered, even in do-not-disturb" },
  { kind: "automation", label: "Automations", hint: "Messages sent by workspace automations" },
] as const;

/** Kinds that email by default; the rest are in-app + push until someone opts in. */
export const EMAIL_DEFAULT = new Set<string>(["assigned", "mentioned", "step_owner", "meeting", "lead_followup", "critical_bug", "incident", "approval"]);

export const BUG_STATUSES = ["open", "in_progress", "fixed", "verified", "closed"] as const;
export const SEVERITY_VALUES = ["critical", "high", "medium", "low"] as const;
export const LEAD_STATUSES = ["willing", "satisfied", "not_satisfied"] as const;

export type TriggerType =
  | "task.created"
  | "task.status_changed"
  | "task.assigned"
  | "bug.created"
  | "bug.severity_changed"
  | "bug.status_changed"
  | "lead.created"
  | "lead.status_changed"
  | "incident.raised"
  | "incident.resolved";

type Field = { key: string; label: string; values?: readonly string[] };
export const TRIGGERS: { value: TriggerType; label: string; fields: Field[] }[] = [
  { value: "bug.created", label: "A bug is reported", fields: [{ key: "severity", label: "Severity", values: SEVERITY_VALUES }] },
  {
    value: "bug.severity_changed",
    label: "A bug's severity changes",
    fields: [
      { key: "severity", label: "Severity", values: SEVERITY_VALUES },
      { key: "status", label: "Status", values: BUG_STATUSES },
    ],
  },
  {
    value: "bug.status_changed",
    label: "A bug's status changes",
    fields: [
      { key: "status", label: "Status", values: BUG_STATUSES },
      { key: "severity", label: "Severity", values: SEVERITY_VALUES },
    ],
  },
  { value: "lead.created", label: "A client lead is added", fields: [{ key: "status", label: "Status", values: LEAD_STATUSES }] },
  { value: "lead.status_changed", label: "A client lead's status changes", fields: [{ key: "status", label: "Status", values: LEAD_STATUSES }] },
  { value: "task.created", label: "A task is created", fields: [] },
  { value: "task.status_changed", label: "A task moves to another column", fields: [{ key: "status", label: "Column name" }] },
  { value: "task.assigned", label: "A task is assigned", fields: [] },
  { value: "incident.raised", label: "An emergency is raised", fields: [{ key: "severity", label: "Severity", values: ["sev1", "sev2", "sev3"] }] },
  { value: "incident.resolved", label: "An emergency is resolved", fields: [] },
];

export type ActionType = "notify_project_lead" | "notify_role" | "notify_lead_owner" | "notify_assignee" | "post_incident_room" | "post_channel";
export const ACTIONS: { value: ActionType; label: string; param?: { key: string; label: string; placeholder: string } }[] = [
  { value: "notify_project_lead", label: "Notify the project lead" },
  { value: "notify_assignee", label: "Notify the assignee" },
  { value: "notify_role", label: "Notify everyone with a role", param: { key: "role", label: "Role", placeholder: "admin" } },
  { value: "notify_lead_owner", label: "Notify the lead's owner" },
  { value: "post_incident_room", label: "Post in #incident-room" },
  { value: "post_channel", label: "Post in a channel", param: { key: "channel", label: "Channel", placeholder: "general" } },
];

export function humanize(v: string) {
  return v.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}

/** Pure condition check, exported for tests. */
export function matches(conditions: { field: string; op: "eq" | "neq"; value: string }[], data: Record<string, unknown>) {
  return conditions.every((c) => {
    const v = String(data[c.field] ?? "").toLowerCase();
    const want = c.value.toLowerCase();
    return c.op === "eq" ? v === want : v !== want;
  });
}
