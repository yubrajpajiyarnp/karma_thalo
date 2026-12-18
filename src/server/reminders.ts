import "server-only";
import { and, desc, eq, gt, inArray, isNotNull, isNull, lte, or } from "drizzle-orm";
import { digestDue } from "@/lib/schedule";
import { occurrences } from "@/modules/calendar/range";
import { notify } from "./activity";
import { db, schema as s } from "./db";
import { sendEmail } from "./email";
import { defineJob } from "./jobs";

const LEAD_MIN = 15;
const APP_URL = process.env.BETTER_AUTH_URL ?? "http://localhost:3000";

/** Notify attendees 15 minutes before each meeting (recurring ones per occurrence). Deduped by href. */
export async function sendMeetingReminders(now = new Date()) {
  const until = new Date(now.getTime() + LEAD_MIN * 60_000);
  const rows = await db
    .select({ id: s.meeting.id, workspaceId: s.meeting.workspaceId, title: s.meeting.title, startsAt: s.meeting.startsAt, endsAt: s.meeting.endsAt, recurrence: s.meeting.recurrence, createdBy: s.meeting.createdBy, location: s.meeting.location })
    .from(s.meeting)
    .where(or(and(gt(s.meeting.startsAt, now), lte(s.meeting.startsAt, until)), and(isNotNull(s.meeting.recurrence), lte(s.meeting.startsAt, until))));
  let sent = 0;
  for (const m of rows) {
    const starts = occurrences(m.startsAt, m.endsAt, m.recurrence, now, until).filter((d) => d > now && d <= until);
    if (!starts.length) continue;
    const at = starts[0]!;
    const href = `/calendar/meetings/${m.id}?at=${at.toISOString()}`;
    const attendees = await db.select({ id: s.meetingAttendee.userId }).from(s.meetingAttendee).where(eq(s.meetingAttendee.meetingId, m.id));
    const ids = [...new Set([...attendees.map((a) => a.id), ...(m.createdBy ? [m.createdBy] : [])])];
    if (!ids.length) continue;
    const already = await db
      .select({ u: s.notification.userId })
      .from(s.notification)
      .where(and(eq(s.notification.kind, "meeting_reminder"), eq(s.notification.href, href), inArray(s.notification.userId, ids)));
    const todo = ids.filter((id) => !already.some((a) => a.u === id));
    if (!todo.length) continue;
    const mins = Math.max(1, Math.round((at.getTime() - now.getTime()) / 60_000));
    await notify({ workspaceId: m.workspaceId, userIds: todo, kind: "meeting_reminder", title: `${m.title} starts in ${mins} min`, body: m.location ?? undefined, href });
    sent += todo.length;
  }
  return sent;
}

/** Remind a lead's owner when its follow-up time arrives (once per follow-up time). */
export async function sendLeadFollowUps(now = new Date()) {
  const rows = await db
    .select({ id: s.clientLead.id, workspaceId: s.clientLead.workspaceId, businessName: s.clientLead.businessName, contactName: s.clientLead.contactName, ownerId: s.clientLead.ownerId, followUpAt: s.clientLead.followUpAt })
    .from(s.clientLead)
    .where(and(isNotNull(s.clientLead.ownerId), lte(s.clientLead.followUpAt, now), gt(s.clientLead.followUpAt, new Date(now.getTime() - 86_400_000)), isNull(s.clientLead.convertedClientId)));
  let sent = 0;
  for (const l of rows) {
    const href = `/calendar/leads/${l.id}?f=${l.followUpAt!.toISOString()}`;
    const [done] = await db.select({ id: s.notification.id }).from(s.notification).where(and(eq(s.notification.kind, "lead_followup"), eq(s.notification.href, href))).limit(1);
    if (done) continue;
    await notify({ workspaceId: l.workspaceId, userIds: [l.ownerId!], kind: "lead_followup", title: `Follow up with ${l.contactName} (${l.businessName})`, body: "The follow-up you set is due now.", href });
    sent++;
  }
  return sent;
}

/** Email a digest of unread notifications at 8am in each person's own time zone. */
export async function sendDigests(now = new Date()) {
  const people = await db
    .selectDistinctOn([s.user.id], { userId: s.user.id, email: s.user.email, name: s.user.name, tz: s.user.timezone, workspaceId: s.membership.workspaceId, digest: s.notificationPreference.digest, lastDigestAt: s.notificationPreference.lastDigestAt, dndUntil: s.notificationPreference.dndUntil })
    .from(s.user)
    .innerJoin(s.membership, and(eq(s.membership.userId, s.user.id), eq(s.membership.active, true)))
    .leftJoin(s.notificationPreference, eq(s.notificationPreference.userId, s.user.id));
  let sent = 0;
  for (const p of people) {
    const digest = p.digest ?? "daily";
    if (!digestDue({ digest, tz: p.tz, lastDigestAt: p.lastDigestAt, dndUntil: p.dndUntil }, now)) continue;
    const since = new Date(now.getTime() - (digest === "weekly" ? 7 : 1) * 86_400_000);
    const items = await db
      .select({ title: s.notification.title, href: s.notification.href })
      .from(s.notification)
      .where(and(eq(s.notification.userId, p.userId), isNull(s.notification.readAt), isNull(s.notification.archivedAt), gt(s.notification.createdAt, since)))
      .orderBy(desc(s.notification.createdAt))
      .limit(30);
    await db
      .insert(s.notificationPreference)
      .values({ userId: p.userId, lastDigestAt: now })
      .onConflictDoUpdate({ target: s.notificationPreference.userId, set: { lastDigestAt: now } });
    if (!items.length) continue;
    const lines = items.map((i) => `• ${i.title}${i.href ? `\n  ${APP_URL}${i.href}` : ""}`).join("\n");
    await sendEmail({
      to: p.email,
      subject: `Your ${digest} digest: ${items.length} unread`,
      text: `Hi ${p.name.split(" ")[0]},\n\nHere's what's waiting in your inbox:\n\n${lines}\n\nOpen your inbox: ${APP_URL}/inbox\nChange or stop these emails: ${APP_URL}/settings/notifications`,
    });
    sent++;
  }
  return sent;
}

defineJob({ name: "meeting-reminders", everyMs: 60_000, lockId: 73102, run: async () => void (await sendMeetingReminders()) });
defineJob({ name: "lead-follow-ups", everyMs: 60_000, lockId: 73103, run: async () => void (await sendLeadFollowUps()) });
defineJob({ name: "digests", everyMs: 10 * 60_000, lockId: 73104, run: async () => void (await sendDigests()) });

