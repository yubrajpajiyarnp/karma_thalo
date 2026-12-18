import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db, schema as s } from "./db";
import { notify } from "./activity";
import { publish } from "./realtime";

/** Domain events. Automations ("when → if → then") subscribe to these by trigger name. */
export type DomainEvent =
  | { type: "task.created" | "task.status_changed" | "task.assigned"; workspaceId: string; actorId: string; data: { taskId: string; title: string; projectId: string | null; status?: string; assigneeId?: string | null } }
  | { type: "bug.created" | "bug.severity_changed" | "bug.status_changed"; workspaceId: string; actorId: string; data: { bugId: string; number: number; title: string; severity: string; status: string; projectId: string | null } }
  | { type: "lead.status_changed" | "lead.created"; workspaceId: string; actorId: string; data: { leadId: string; businessName: string; status: string; ownerId: string | null } }
  | { type: "incident.raised" | "incident.resolved"; workspaceId: string; actorId: string; data: { incidentId: string; title: string; severity: string } };

export const TRIGGERS: { value: DomainEvent["type"]; label: string; fields: string[] }[] = [
  { value: "bug.severity_changed", label: "A bug's severity changes", fields: ["severity", "status"] },
  { value: "bug.created", label: "A bug is reported", fields: ["severity"] },
  { value: "lead.status_changed", label: "A client lead's status changes", fields: ["status"] },
  { value: "task.status_changed", label: "A task moves to another column", fields: ["status"] },
  { value: "task.created", label: "A task is created", fields: [] },
  { value: "incident.raised", label: "An emergency is raised", fields: ["severity"] },
];

export const ACTIONS = [
  { value: "notify_project_lead", label: "Notify the project lead" },
  { value: "notify_role", label: "Notify everyone with a role (param: role key)" },
  { value: "notify_lead_owner", label: "Notify the lead owner / account manager" },
  { value: "post_incident_room", label: "Post in #incident-room" },
  { value: "post_channel", label: "Post in a channel (param: channel name)" },
] as const;

export async function emit(e: DomainEvent) {
  publish(`ws:${e.workspaceId}`, { type: e.type, id: Object.values(e.data)[0] });
  try {
    await runAutomations(e);
  } catch (err) {
    console.error("[automations]", err);
  }
}

async function runAutomations(e: DomainEvent) {
  const rules = await db
    .select()
    .from(s.automation)
    .where(and(eq(s.automation.workspaceId, e.workspaceId), eq(s.automation.trigger, e.type), eq(s.automation.enabled, true)));
  for (const r of rules) {
    const data = e.data as Record<string, unknown>;
    const ok = r.conditions.every((c) => (c.op === "eq" ? String(data[c.field]) === c.value : String(data[c.field]) !== c.value));
    if (!ok) continue;
    const label = "title" in e.data ? e.data.title : "businessName" in e.data ? e.data.businessName : "";
    const text = `Automation "${r.name}": ${e.type.replace(".", " ").replace("_", " ")} · ${label}`;
    for (const a of r.actions) {
      if (a.type === "notify_project_lead" && "projectId" in e.data && e.data.projectId) {
        const [p] = await db.select({ leadId: s.project.leadId }).from(s.project).where(eq(s.project.id, e.data.projectId));
        if (p?.leadId) await notify({ workspaceId: e.workspaceId, userIds: [p.leadId], kind: "automation", title: text, href: hrefFor(e) });
      } else if (a.type === "notify_lead_owner" && "ownerId" in e.data && e.data.ownerId) {
        await notify({ workspaceId: e.workspaceId, userIds: [e.data.ownerId], kind: "automation", title: text, href: hrefFor(e) });
      } else if (a.type === "notify_role" && a.params.role) {
        const users = await db
          .select({ id: s.membership.userId })
          .from(s.membership)
          .innerJoin(s.role, eq(s.role.id, s.membership.roleId))
          .where(and(eq(s.membership.workspaceId, e.workspaceId), eq(s.role.key, a.params.role), eq(s.membership.active, true)));
        await notify({ workspaceId: e.workspaceId, userIds: users.map((u) => u.id), kind: "automation", title: text, href: hrefFor(e) });
      } else if (a.type === "post_incident_room" || a.type === "post_channel") {
        const name = a.type === "post_incident_room" ? "incident-room" : (a.params.channel ?? "general").replace(/^#/, "");
        const { postSystemMessage } = await import("@/modules/chat/server/system");
        await postSystemMessage(e.workspaceId, name, text);
      }
    }
    await db
      .update(s.automation)
      .set({ runCount: sql`${s.automation.runCount} + 1` })
      .where(eq(s.automation.id, r.id));
  }
}

function hrefFor(e: DomainEvent) {
  if (e.type.startsWith("bug")) return "/bugs";
  if (e.type.startsWith("lead")) return "/calendar?layer=leads";
  if (e.type.startsWith("incident")) return "/chat";
  return "/my-work";
}
