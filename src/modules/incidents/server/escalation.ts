import "server-only";
import { and, eq, inArray, ne } from "drizzle-orm";
import { postSystemMessage } from "@/modules/chat/server/system";
import { notify } from "@/server/activity";
import { db, schema as s } from "@/server/db";
import { defineJob } from "@/server/jobs";
import { escalation, escalationLive } from "@/server/notifier";
import { publish } from "@/server/realtime";

/**
 * Nobody acknowledged an emergency alert after N minutes (workspace setting)?
 *   sent → SMS → (N more) phone call → (N more) no answer, and the incident lead is told.
 * Twilio is optional: without keys the steps still happen and are logged, and the room says so.
 */
export async function escalateUnacknowledged(now = new Date()) {
  const rows = await db
    .select({
      alertId: s.incidentAlert.id,
      state: s.incidentAlert.state,
      sentAt: s.incidentAlert.sentAt,
      escalatedAt: s.incidentAlert.escalatedAt,
      userId: s.user.id,
      name: s.user.name,
      phone: s.user.phone,
      incidentId: s.incident.id,
      title: s.incident.title,
      leadId: s.incident.leadId,
      workspaceId: s.incident.workspaceId,
      settings: s.workspace.settings,
    })
    .from(s.incidentAlert)
    .innerJoin(s.incident, eq(s.incident.id, s.incidentAlert.incidentId))
    .innerJoin(s.workspace, eq(s.workspace.id, s.incident.workspaceId))
    .innerJoin(s.user, eq(s.user.id, s.incidentAlert.userId))
    .where(and(ne(s.incident.status, "resolved"), inArray(s.incidentAlert.state, ["sent", "sms_sent", "calling"])));

  const touched = new Set<string>();
  for (const r of rows) {
    const waitMs = Math.max(1, r.settings.ackEscalationMinutes ?? 2) * 60_000;
    const since = (r.state === "sent" ? r.sentAt : (r.escalatedAt ?? r.sentAt)).getTime();
    if (now.getTime() - since < waitMs) continue;
    const text = `[कर्म थलो] EMERGENCY: ${r.title}. Open #incident-room and tap "I've seen this".`;
    const note = escalationLive ? "" : " (Twilio is off, so this was logged, not sent)";
    if (r.state === "sent") {
      if (r.phone) await escalation.sms(r.phone, text);
      await db.update(s.incidentAlert).set({ state: "sms_sent", escalatedAt: now, updatedAt: now }).where(eq(s.incidentAlert.id, r.alertId));
      await postSystemMessage(r.workspaceId, "incident-room", r.phone ? `${r.name} hasn't seen it yet. SMS sent${note}.` : `${r.name} hasn't seen it yet and has no phone number on file.`);
    } else if (r.state === "sms_sent") {
      if (r.phone) await escalation.call(r.phone, `Emergency at the studio: ${r.title}. Please open the incident room.`);
      await db.update(s.incidentAlert).set({ state: "calling", escalatedAt: now, updatedAt: now }).where(eq(s.incidentAlert.id, r.alertId));
      await postSystemMessage(r.workspaceId, "incident-room", `Still nothing from ${r.name}. Calling${r.phone ? note : " skipped: no phone number"}.`);
    } else {
      await db.update(s.incidentAlert).set({ state: "no_answer", escalatedAt: now, updatedAt: now }).where(eq(s.incidentAlert.id, r.alertId));
      if (r.leadId)
        await notify({ workspaceId: r.workspaceId, userIds: [r.leadId], kind: "incident", title: `${r.name} didn't answer. Page someone else?`, href: "/chat/incident-room", urgent: true });
    }
    touched.add(`${r.workspaceId}|${r.incidentId}`);
  }
  for (const k of touched) {
    const [ws, id] = k.split("|");
    publish(`ws:${ws}`, { type: "incident.changed", id });
    publish(`incident:${id}`, { type: "incident.changed" });
  }
}

defineJob({ name: "incident-escalation", everyMs: 20_000, lockId: 73_101, run: () => escalateUnacknowledged() });
