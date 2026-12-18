import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { matches, type TriggerType } from "@/lib/catalog";
import { db, schema as s } from "./db";
import { notify } from "./activity";
import { publish } from "./realtime";

/** Domain events. Automations ("when → if → then") subscribe to these by trigger name. */
export type DomainEvent =
  | { type: "task.created" | "task.status_changed" | "task.assigned"; workspaceId: string; actorId: string; data: { taskId: string; title: string; projectId: string | null; status?: string; assigneeId?: string | null } }
  | { type: "bug.created" | "bug.severity_changed" | "bug.status_changed"; workspaceId: string; actorId: string; data: { bugId: string; number: number; title: string; severity: string; status: string; projectId: string | null } }
  | { type: "lead.status_changed" | "lead.created"; workspaceId: string; actorId: string; data: { leadId: string; businessName: string; status: string; ownerId: string | null } }
  | { type: "incident.raised" | "incident.resolved"; workspaceId: string; actorId: string; data: { incidentId: string; title: string; severity: string } };

// Keep the catalogue (src/lib/catalog.ts) and the event union in step.
type _Check = DomainEvent["type"] extends TriggerType ? (TriggerType extends DomainEvent["type"] ? true : never) : never;
export const _triggersInSync: _Check = true;

export async function emit(e: DomainEvent) {
  publish(`ws:${e.workspaceId}`, { type: e.type, id: Object.values(e.data)[0] });
  try {
    await runAutomations(e);
  } catch (err) {
    console.error("[automations]", err);
  }
}

export function describe(e: DomainEvent) {
  switch (e.type) {
    case "bug.created":
      return `BUG-${e.data.number} reported (${e.data.severity}): ${e.data.title}`;
    case "bug.severity_changed":
      return `BUG-${e.data.number} is now ${e.data.severity}: ${e.data.title}`;
    case "bug.status_changed":
      return `BUG-${e.data.number} moved to ${e.data.status.replace("_", " ")}: ${e.data.title}`;
    case "lead.created":
      return `New lead: ${e.data.businessName}`;
    case "lead.status_changed":
      return `${e.data.businessName} is now ${e.data.status.replace("_", " ")}`;
    case "task.created":
      return `New task: ${e.data.title}`;
    case "task.status_changed":
      return `“${e.data.title}” moved to ${e.data.status ?? "another column"}`;
    case "task.assigned":
      return `“${e.data.title}” was assigned`;
    case "incident.raised":
      return `Emergency raised: ${e.data.title}`;
    case "incident.resolved":
      return `Emergency resolved: ${e.data.title}`;
  }
}

export function hrefFor(e: DomainEvent) {
  if ("bugId" in e.data) return `/bugs?bug=${e.data.bugId}`;
  if ("leadId" in e.data) return `/calendar/leads/${e.data.leadId}`;
  if ("incidentId" in e.data) return "/chat/incident-room";
  if ("projectId" in e.data && e.data.projectId) return `/projects/${e.data.projectId}?task=${e.data.taskId}`;
  return "/my-work";
}

async function runAutomations(e: DomainEvent) {
  const rules = await db
    .select()
    .from(s.automation)
    .where(and(eq(s.automation.workspaceId, e.workspaceId), eq(s.automation.trigger, e.type), eq(s.automation.enabled, true)));
  for (const r of rules) {
    if (!matches(r.conditions, e.data as Record<string, unknown>)) continue;
    const title = describe(e);
    const body = `Sent by the automation “${r.name}”.`;
    const href = hrefFor(e);
    const send = (userIds: (string | null | undefined)[]) => notify({ workspaceId: e.workspaceId, userIds: userIds.filter((u): u is string => !!u), kind: "automation", title, body, href });
    for (const a of r.actions) {
      if (a.type === "notify_project_lead" && "projectId" in e.data && e.data.projectId) {
        const [p] = await db.select({ leadId: s.project.leadId }).from(s.project).where(eq(s.project.id, e.data.projectId));
        await send([p?.leadId]);
      } else if (a.type === "notify_assignee") {
        if ("assigneeId" in e.data) await send([e.data.assigneeId]);
        else if ("bugId" in e.data) {
          const [b] = await db.select({ a: s.bug.assigneeId }).from(s.bug).where(eq(s.bug.id, e.data.bugId));
          await send([b?.a]);
        }
      } else if (a.type === "notify_lead_owner" && "ownerId" in e.data) {
        await send([e.data.ownerId]);
      } else if (a.type === "notify_role" && a.params.role) {
        const users = await db
          .select({ id: s.membership.userId })
          .from(s.membership)
          .innerJoin(s.role, eq(s.role.id, s.membership.roleId))
          .where(and(eq(s.membership.workspaceId, e.workspaceId), eq(s.role.key, a.params.role), eq(s.membership.active, true)));
        await send(users.map((u) => u.id));
      } else if (a.type === "post_incident_room" || a.type === "post_channel") {
        const name = a.type === "post_incident_room" ? "incident-room" : (a.params.channel ?? "general").replace(/^#/, "");
        const { postSystemMessage } = await import("@/modules/chat/server/system");
        await postSystemMessage(e.workspaceId, name, `${title} · ${body}`);
      }
    }
    await db
      .update(s.automation)
      .set({ runCount: sql`${s.automation.runCount} + 1`, lastRunAt: new Date() })
      .where(eq(s.automation.id, r.id));
  }
}
