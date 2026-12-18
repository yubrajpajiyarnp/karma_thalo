"use server";
import { and, eq, isNull, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ensureChannel, postSystemMessage } from "@/modules/chat/server/system";
import { rateLimit, run, UserError } from "@/server/action";
import { logActivity, notify } from "@/server/activity";
import { db, schema as s } from "@/server/db";
import { emit } from "@/server/events";
import { ensureJobs } from "@/server/jobs";
import { escalation } from "@/server/notifier";
import { publish } from "@/server/realtime";
import { can, ForbiddenError } from "@/server/rbac/can";
import { getCurrentMember, requirePermission, type CurrentMember } from "@/server/session";
import { onCallNow, SEV_LABEL } from "./queries";

const ROOM = "incident-room";

function changed(workspaceId: string, incidentId: string) {
  publish(`ws:${workspaceId}`, { type: "incident.changed", id: incidentId });
  publish(`incident:${incidentId}`, { type: "incident.changed" });
  revalidatePath("/", "layout");
}

async function addTimeline(incidentId: string, by: string, text: string) {
  const entry = JSON.stringify([{ at: new Date().toISOString(), by, text }]);
  await db
    .update(s.incident)
    .set({ timeline: sql`${s.incident.timeline} || ${entry}::jsonb`, updatedAt: new Date() })
    .where(eq(s.incident.id, incidentId));
}

async function loadIncident(me: CurrentMember, id: string) {
  const [i] = await db.select().from(s.incident).where(and(eq(s.incident.id, id), eq(s.incident.workspaceId, me.workspaceId)));
  if (!i) throw new UserError("Emergency not found.");
  return i;
}

/** Leads and anyone with incident:manage can steer; everyone on staff can tick the checklist. */
function canManage(me: CurrentMember, i: { leadId: string | null }) {
  return can(me, "incident:manage") || i.leadId === me.userId;
}

async function staffIds(workspaceId: string) {
  const rows = await db
    .select({ id: s.membership.userId })
    .from(s.membership)
    .innerJoin(s.role, eq(s.role.id, s.membership.roleId))
    .where(and(eq(s.membership.workspaceId, workspaceId), eq(s.membership.active, true), sql`${s.role.key} not in ('client', 'viewer')`));
  return rows.map((r) => r.id);
}

const RaiseInput = z.object({
  title: z.string().trim().min(4, "Say what's wrong in a few words.").max(160),
  severity: z.enum(["sev1", "sev2", "sev3"]).default("sev1"),
  description: z.string().trim().max(4000).optional().nullable(),
  projectId: z.string().optional().nullable(),
  bugId: z.string().optional().nullable(),
  clientId: z.string().optional().nullable(),
});

export async function raiseEmergency(input: z.input<typeof RaiseInput>) {
  return run(async () => {
    const me = await requirePermission("incident:raise");
    // 5 per 10 min in production; looser locally so repeated e2e runs don't trip it (DECISIONS #20).
    rateLimit(`incident:${me.userId}`, process.env.NODE_ENV === "production" ? 5 : 50, 10 * 60_000);
    const r = RaiseInput.parse(input);
    void ensureJobs();
    let clientId = r.clientId || null;
    if (r.projectId) {
      const [p] = await db.select({ clientId: s.project.clientId }).from(s.project).where(and(eq(s.project.id, r.projectId), eq(s.project.workspaceId, me.workspaceId)));
      if (!p) throw new UserError("Unknown project.");
      clientId ??= p.clientId;
    }
    const room = await ensureChannel(me.workspaceId, ROOM, "incident", "Emergencies. Everyone gets an alert.");
    const onCall = await onCallNow(me.workspaceId);
    const now = new Date();
    const [inc] = await db
      .insert(s.incident)
      .values({
        workspaceId: me.workspaceId,
        title: r.title,
        severity: r.severity,
        description: r.description || null,
        projectId: r.projectId || null,
        bugId: r.bugId || null,
        clientId,
        leadId: onCall?.id ?? me.userId,
        raisedBy: me.userId,
        channelId: room.id,
        startedAt: now,
        timeline: [{ at: now.toISOString(), by: me.name, text: "Emergency raised" }],
      })
      .returning();
    const people = await staffIds(me.workspaceId);
    await db.insert(s.incidentAlert).values(
      people.map((userId) => ({ workspaceId: me.workspaceId, incidentId: inc!.id, userId, state: userId === me.userId ? ("seen" as const) : ("sent" as const), ackAt: userId === me.userId ? now : null, sentAt: now })),
    );
    const bugRef = r.bugId ? (await db.select({ n: s.bug.number }).from(s.bug).where(eq(s.bug.id, r.bugId)))[0] : null;
    await db.insert(s.message).values({
      workspaceId: me.workspaceId,
      channelId: room.id,
      authorId: me.userId,
      urgent: true,
      body: `@here ${SEV_LABEL[r.severity]}: ${r.title}${r.description ? `\n${r.description}` : ""}${bugRef ? `\nLinked to BUG-${bugRef.n}.` : ""}${onCall ? `\nOn call: @${onCall.name.split(" ")[0]}` : ""}`,
    });
    await notify({
      workspaceId: me.workspaceId,
      userIds: people,
      exceptUserId: me.userId,
      kind: "incident",
      title: `EMERGENCY · ${r.title}`,
      body: `${SEV_LABEL[r.severity]} raised by ${me.name}. Open #incident-room and tap "I've seen this".`,
      href: `/chat/${ROOM}`,
      urgent: true,
    });
    await logActivity({ workspaceId: me.workspaceId, actorId: me.userId, entityType: "incident", entityId: inc!.id, action: "incident.raised", after: { title: r.title, severity: r.severity } });
    await emit({ type: "incident.raised", workspaceId: me.workspaceId, actorId: me.userId, data: { incidentId: inc!.id, title: r.title, severity: r.severity } });
    publish(`channel:${room.id}`, { type: "message" });
    changed(me.workspaceId, inc!.id);
    return inc!.id;
  });
}

/** "I've seen this": stops escalation for me. */
export async function acknowledgeIncident(incidentId: string) {
  return run(async () => {
    const me = await getCurrentMember();
    const i = await loadIncident(me, incidentId);
    const now = new Date();
    const updated = await db
      .update(s.incidentAlert)
      .set({ state: "seen", ackAt: now, updatedAt: now })
      .where(and(eq(s.incidentAlert.incidentId, i.id), eq(s.incidentAlert.userId, me.userId), isNull(s.incidentAlert.ackAt)))
      .returning();
    if (!updated.length) {
      await db
        .insert(s.incidentAlert)
        .values({ workspaceId: me.workspaceId, incidentId: i.id, userId: me.userId, state: "seen", ackAt: now })
        .onConflictDoNothing();
    }
    changed(me.workspaceId, i.id);
  });
}

const Patch = z.object({
  status: z.enum(["open", "mitigated", "resolved"]).optional(),
  severity: z.enum(["sev1", "sev2", "sev3"]).optional(),
  leadId: z.string().optional(),
  shareWithClient: z.boolean().optional(),
});

export async function updateIncident(incidentId: string, patch: z.input<typeof Patch>) {
  return run(async () => {
    const me = await getCurrentMember();
    const i = await loadIncident(me, incidentId);
    if (!canManage(me, i)) throw new ForbiddenError("incident:manage");
    const p = Patch.parse(patch);
    const now = new Date();
    const set: Partial<typeof s.incident.$inferInsert> = { updatedAt: now };
    const notes: string[] = [];
    if (p.severity && p.severity !== i.severity) {
      set.severity = p.severity;
      notes.push(`Severity → ${SEV_LABEL[p.severity]}`);
    }
    if (p.leadId && p.leadId !== i.leadId) {
      const [u] = await db.select({ name: s.user.name }).from(s.user).where(eq(s.user.id, p.leadId));
      if (!u) throw new UserError("Unknown person.");
      set.leadId = p.leadId;
      notes.push(`${u.name} is now leading`);
      await notify({ workspaceId: me.workspaceId, userIds: [p.leadId], exceptUserId: me.userId, kind: "incident", title: `You're leading: ${i.title}`, href: `/chat/${ROOM}`, urgent: true });
    }
    if (p.shareWithClient !== undefined && p.shareWithClient !== i.shareWithClient) {
      set.shareWithClient = p.shareWithClient;
      notes.push(p.shareWithClient ? "Shared with the client portal" : "Hidden from the client portal");
    }
    let postmortemId: string | null = null;
    if (p.status && p.status !== i.status) {
      set.status = p.status;
      if (p.status === "resolved") {
        set.resolvedAt = now;
        postmortemId = await draftPostmortem(me, { ...i, ...set } as typeof i);
        set.postmortemDocId = postmortemId;
      } else if (i.status === "resolved") set.resolvedAt = null;
      notes.push(p.status === "resolved" ? "Resolved" : p.status === "mitigated" ? "Mitigated: damage stopped" : "Reopened");
    }
    await db.update(s.incident).set(set).where(eq(s.incident.id, i.id));
    for (const n of notes) await addTimeline(i.id, me.name, n);
    if (notes.length) {
      const mins = Math.round((now.getTime() - i.startedAt.getTime()) / 60_000);
      const body = p.status === "resolved" ? `Resolved "${i.title}" after ${mins} min. Post-mortem draft is ready.` : `${me.name.split(" ")[0]}: ${notes.join(" · ")}`;
      await postSystemMessage(me.workspaceId, ROOM, body);
    }
    await logActivity({ workspaceId: me.workspaceId, actorId: me.userId, entityType: "incident", entityId: i.id, action: "incident.updated", before: { status: i.status, severity: i.severity }, after: p });
    if (p.status === "resolved") await emit({ type: "incident.resolved", workspaceId: me.workspaceId, actorId: me.userId, data: { incidentId: i.id, title: i.title, severity: p.severity ?? i.severity } });
    changed(me.workspaceId, i.id);
    return { postmortemId };
  });
}

async function draftPostmortem(me: CurrentMember, i: typeof s.incident.$inferSelect) {
  const mins = Math.round(((i.resolvedAt ?? new Date()).getTime() - i.startedAt.getTime()) / 60_000);
  const p = (text: string) => ({ type: "paragraph", content: text ? [{ type: "text", text }] : [] });
  const h = (text: string, level = 2) => ({ type: "heading", attrs: { level }, content: [{ type: "text", text }] });
  const list = (items: string[]) => ({ type: "bulletList", content: items.map((t) => ({ type: "listItem", content: [p(t)] })) });
  const time = (iso: string) => new Date(iso).toISOString().slice(11, 16);
  const content = {
    type: "doc",
    content: [
      h(`Post-mortem: ${i.title}`, 1),
      p(`${SEV_LABEL[i.severity]} · open for ${mins} minutes · drafted automatically when it was resolved. Edit freely.`),
      h("What happened"),
      p(i.description ?? ""),
      h("Timeline (UTC)"),
      list(i.timeline.map((t) => `${time(t.at)} · ${t.by}: ${t.text}`)),
      h("Impact"),
      p("Who was affected, and how many?"),
      h("Root cause"),
      p(""),
      h("What went well"),
      p(""),
      h("What we'll change"),
      list(["Action, owner, due date"]),
    ],
  };
  const [d] = await db.insert(s.doc).values({ workspaceId: me.workspaceId, title: `Post-mortem: ${i.title}`, projectId: i.projectId, content, createdBy: me.userId, updatedBy: me.userId }).returning({ id: s.doc.id });
  return d!.id;
}

export async function toggleIncidentChecklist(incidentId: string, itemId: string) {
  return run(async () => {
    const me = await requirePermission("incident:raise");
    const i = await loadIncident(me, incidentId);
    const item = i.checklist.find((c) => c.id === itemId);
    if (!item) throw new UserError("Checklist item not found.");
    const checklist = i.checklist.map((c) => (c.id === itemId ? { ...c, done: !c.done } : c));
    await db.update(s.incident).set({ checklist, updatedAt: new Date() }).where(eq(s.incident.id, i.id));
    if (!item.done) await addTimeline(i.id, me.name, `Done: ${item.text}`);
    changed(me.workspaceId, i.id);
  });
}

export async function addIncidentChecklistItem(incidentId: string, text: string) {
  return run(async () => {
    const me = await requirePermission("incident:raise");
    const t = z.string().trim().min(1).max(160).parse(text);
    const i = await loadIncident(me, incidentId);
    await db
      .update(s.incident)
      .set({ checklist: [...i.checklist, { id: crypto.randomUUID().slice(0, 8), text: t, done: false }], updatedAt: new Date() })
      .where(eq(s.incident.id, i.id));
    changed(me.workspaceId, i.id);
  });
}

/** Page someone directly: fresh urgent alert plus an SMS straight away (if Twilio is configured). */
export async function pageSomeone(incidentId: string, userId: string) {
  return run(async () => {
    const me = await requirePermission("incident:raise");
    rateLimit(`page:${me.userId}`, 10, 10 * 60_000);
    const i = await loadIncident(me, incidentId);
    const [u] = await db
      .select({ id: s.user.id, name: s.user.name, phone: s.user.phone })
      .from(s.user)
      .innerJoin(s.membership, and(eq(s.membership.userId, s.user.id), eq(s.membership.workspaceId, me.workspaceId)))
      .where(eq(s.user.id, userId));
    if (!u) throw new UserError("Unknown person.");
    const now = new Date();
    await db
      .insert(s.incidentAlert)
      .values({ workspaceId: me.workspaceId, incidentId: i.id, userId: u.id, state: "sms_sent", sentAt: now, escalatedAt: now })
      .onConflictDoUpdate({ target: [s.incidentAlert.incidentId, s.incidentAlert.userId], set: { state: "sms_sent", ackAt: null, sentAt: now, escalatedAt: now } });
    await notify({ workspaceId: me.workspaceId, userIds: [u.id], kind: "incident", title: `${me.name} is paging you: ${i.title}`, href: `/chat/${ROOM}`, urgent: true });
    if (u.phone) await escalation.sms(u.phone, `[कर्म थलो] ${me.name} is paging you: ${i.title}. Open #incident-room.`);
    await addTimeline(i.id, me.name, `Paged ${u.name}`);
    await postSystemMessage(me.workspaceId, ROOM, `${me.name.split(" ")[0]} paged ${u.name}.`);
    changed(me.workspaceId, i.id);
  });
}

// ---------------- On-call rota ----------------

export async function addOnCallShift(input: { userId: string; startsAt: string; endsAt: string }) {
  return run(async () => {
    const me = await requirePermission("incident:settings");
    const v = z.object({ userId: z.string(), startsAt: z.coerce.date(), endsAt: z.coerce.date() }).parse(input);
    if (v.endsAt <= v.startsAt) throw new UserError("The shift must end after it starts.");
    const [m] = await db.select({ id: s.membership.userId }).from(s.membership).where(and(eq(s.membership.workspaceId, me.workspaceId), eq(s.membership.userId, v.userId)));
    if (!m) throw new UserError("Unknown person.");
    await db.insert(s.onCallShift).values({ workspaceId: me.workspaceId, ...v });
    await logActivity({ workspaceId: me.workspaceId, actorId: me.userId, entityType: "on_call", entityId: v.userId, action: "on_call.added", after: v });
    revalidatePath("/chat/on-call");
  });
}

export async function deleteOnCallShift(id: string) {
  return run(async () => {
    const me = await requirePermission("incident:settings");
    await db.delete(s.onCallShift).where(and(eq(s.onCallShift.id, id), eq(s.onCallShift.workspaceId, me.workspaceId)));
    revalidatePath("/chat/on-call");
  });
}

export async function setAckEscalationMinutes(minutes: number) {
  return run(async () => {
    const me = await requirePermission("incident:settings");
    const n = z.coerce.number().int().min(1).max(60).parse(minutes);
    const [w] = await db.select({ settings: s.workspace.settings }).from(s.workspace).where(eq(s.workspace.id, me.workspaceId));
    await db.update(s.workspace).set({ settings: { ...w!.settings, ackEscalationMinutes: n } }).where(eq(s.workspace.id, me.workspaceId));
    revalidatePath("/chat/on-call");
  });
}
