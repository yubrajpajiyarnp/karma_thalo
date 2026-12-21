"use server";
import { and, eq, gte, inArray, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { buildIcs, type IcsEvent } from "@/lib/ics";
import { createProject } from "@/modules/projects/server/actions";
import { rateLimit, run, UserError } from "@/server/action";
import { logActivity, notify } from "@/server/activity";
import { db, schema as s } from "@/server/db";
import { sendEmail } from "@/server/email";
import { later } from "@/server/later";
import { emit } from "@/server/events";
import { can, ForbiddenError } from "@/server/rbac/can";
import { getCurrentMember, requirePermission } from "@/server/session";
import { computeSlots, pickHost } from "../slots";
import { hostAvailability } from "./availability";

const APP_URL = () => process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
const date = z.coerce.date();

function refresh() {
  revalidatePath("/calendar", "layout");
  revalidatePath("/");
}

// ---------------- Meetings ----------------
// Reminders 15 min before meetings and lead follow-ups run as jobs in src/server/reminders.ts.

const MeetingInput = z
  .object({
    title: z.string().trim().min(2).max(160),
    kind: z.enum(["internal", "client", "onboarding"]).default("internal"),
    startsAt: date,
    endsAt: date,
    location: z.string().trim().max(200).optional().nullable(),
    videoUrl: z
      .string()
      .trim()
      .url()
      .max(500)
      .optional()
      .nullable()
      .or(z.literal("").transform(() => null)),
    clientId: z.string().optional().nullable(),
    agenda: z.string().max(5000).optional().nullable(),
    recurrence: z.enum(["daily", "weekdays", "weekly"]).optional().nullable(),
    attendeeIds: z.array(z.string()).max(100).default([]),
    external: z
      .array(z.object({ name: z.string().trim().min(1).max(120), email: z.string().trim().email() }))
      .max(50)
      .default([]),
  })
  .refine((m) => m.endsAt > m.startsAt, { message: "The meeting must end after it starts.", path: ["endsAt"] });

async function inviteEmails(meetingId: string, method: "REQUEST" | "CANCEL", sequence = 0) {
  const [m] = await db.select().from(s.meeting).where(eq(s.meeting.id, meetingId));
  if (!m) return;
  const people = await db
    .select({ name: s.user.name, email: s.user.email })
    .from(s.meetingAttendee)
    .innerJoin(s.user, eq(s.user.id, s.meetingAttendee.userId))
    .where(eq(s.meetingAttendee.meetingId, meetingId));
  const [org] = m.createdBy
    ? await db.select({ name: s.user.name, email: s.user.email }).from(s.user).where(eq(s.user.id, m.createdBy))
    : [];
  const all = [...people, ...m.externalAttendees];
  const ev: IcsEvent = {
    uid: `${m.id}@karmathalo`,
    start: m.startsAt,
    end: m.endsAt,
    title: m.title,
    description: [m.agenda, m.videoUrl].filter(Boolean).join("\n\n") || null,
    location: m.location ?? m.videoUrl,
    url: `${APP_URL()}/calendar/meetings/${m.id}`,
    organizer: org ?? null,
    attendees: all,
    sequence,
    cancelled: method === "CANCEL",
  };
  const content = buildIcs([ev], { method });
  const when = new Intl.DateTimeFormat("en-GB", { dateStyle: "full", timeStyle: "short", timeZone: "UTC" }).format(m.startsAt);
  // One email per attendee: sent after the response so saving a meeting stays instant.
  later(() =>
    Promise.all(
      all.map((a) =>
        sendEmail({
          to: a.email,
          subject: method === "CANCEL" ? `Cancelled: ${m.title}` : `Invitation: ${m.title}`,
          text: `${method === "CANCEL" ? "This meeting was cancelled" : "You're invited"}: ${m.title}\n${when} (UTC)\n${m.location ?? m.videoUrl ?? ""}\n\n${m.agenda ?? ""}`,
          ics: { method, content },
        }),
      ),
    ),
  );
}

export async function createMeeting(input: z.input<typeof MeetingInput>) {
  return run(async () => {
    const me = await requirePermission("meeting:schedule");
    const m = MeetingInput.parse(input);
    const attendees = [...new Set([me.userId, ...m.attendeeIds])];
    const valid = await db
      .select({ id: s.membership.userId })
      .from(s.membership)
      .where(and(eq(s.membership.workspaceId, me.workspaceId), inArray(s.membership.userId, attendees)));
    const [row] = await db
      .insert(s.meeting)
      .values({
        workspaceId: me.workspaceId,
        title: m.title,
        kind: m.kind,
        startsAt: m.startsAt,
        endsAt: m.endsAt,
        location: m.location || null,
        videoUrl: m.videoUrl || null,
        clientId: m.clientId || null,
        agenda: m.agenda || null,
        recurrence: m.recurrence || null,
        createdBy: me.userId,
        externalAttendees: m.external,
      })
      .returning();
    if (valid.length) await db.insert(s.meetingAttendee).values(valid.map((v) => ({ meetingId: row!.id, userId: v.id })));
    await logActivity({
      workspaceId: me.workspaceId,
      actorId: me.userId,
      entityType: "meeting",
      entityId: row!.id,
      action: "meeting.created",
      after: { title: m.title },
    });
    await notify({
      workspaceId: me.workspaceId,
      userIds: valid.map((v) => v.id),
      exceptUserId: me.userId,
      kind: "meeting",
      title: `${me.name.split(" ")[0]} invited you: ${m.title}`,
      href: `/calendar/meetings/${row!.id}`,
    });
    await inviteEmails(row!.id, "REQUEST");
    refresh();
    return row!.id;
  });
}

async function loadMeetingForEdit(id: string) {
  const me = await getCurrentMember();
  const [m] = await db
    .select()
    .from(s.meeting)
    .where(and(eq(s.meeting.id, id), eq(s.meeting.workspaceId, me.workspaceId)));
  if (!m) throw new ForbiddenError("meeting:schedule");
  if (m.createdBy !== me.userId && !can(me, "meeting:schedule") && !can(me, "workspace:manage"))
    throw new ForbiddenError("meeting:schedule");
  return { me, m };
}

export async function updateMeetingNotes(id: string, patch: { notes?: string; agenda?: string }) {
  return run(async () => {
    const { me, m } = await loadMeetingForEdit(id);
    const p = z.object({ notes: z.string().max(20_000).optional(), agenda: z.string().max(5000).optional() }).parse(patch);
    await db
      .update(s.meeting)
      .set({ ...p, updatedAt: new Date() })
      .where(eq(s.meeting.id, m.id));
    await logActivity({ workspaceId: me.workspaceId, actorId: me.userId, entityType: "meeting", entityId: m.id, action: "meeting.notes" });
    revalidatePath(`/calendar/meetings/${id}`);
  });
}

export async function rescheduleMeeting(id: string, startsAt: string, endsAt: string) {
  return run(async () => {
    const { me, m } = await loadMeetingForEdit(id);
    const st = new Date(startsAt);
    const en = new Date(endsAt);
    if (!(en > st)) throw new UserError("The meeting must end after it starts.");
    await db.update(s.meeting).set({ startsAt: st, endsAt: en, updatedAt: new Date() }).where(eq(s.meeting.id, m.id));
    await logActivity({
      workspaceId: me.workspaceId,
      actorId: me.userId,
      entityType: "meeting",
      entityId: m.id,
      action: "meeting.rescheduled",
      before: { startsAt: m.startsAt },
      after: { startsAt: st },
    });
    const att = await db.select({ id: s.meetingAttendee.userId }).from(s.meetingAttendee).where(eq(s.meetingAttendee.meetingId, m.id));
    await notify({
      workspaceId: me.workspaceId,
      userIds: att.map((a) => a.id),
      exceptUserId: me.userId,
      kind: "meeting",
      title: `Moved: ${m.title}`,
      href: `/calendar/meetings/${m.id}`,
    });
    await inviteEmails(m.id, "REQUEST", 1);
    refresh();
  });
}

export async function cancelMeeting(id: string) {
  return run(async () => {
    const { me, m } = await loadMeetingForEdit(id);
    await inviteEmails(m.id, "CANCEL", 2);
    const att = await db.select({ id: s.meetingAttendee.userId }).from(s.meetingAttendee).where(eq(s.meetingAttendee.meetingId, m.id));
    await db.delete(s.meeting).where(eq(s.meeting.id, m.id));
    await logActivity({
      workspaceId: me.workspaceId,
      actorId: me.userId,
      entityType: "meeting",
      entityId: m.id,
      action: "meeting.cancelled",
      before: { title: m.title },
    });
    await notify({
      workspaceId: me.workspaceId,
      userIds: att.map((a) => a.id),
      exceptUserId: me.userId,
      kind: "meeting",
      title: `Cancelled: ${m.title}`,
      href: "/calendar",
    });
    refresh();
  });
}

// ---------------- Leave, holidays, milestones ----------------

const EventInput = z.object({
  kind: z.enum(["leave", "holiday", "milestone", "other"]),
  title: z.string().trim().min(1).max(160),
  startsAt: date,
  endsAt: date,
  projectId: z.string().optional().nullable(),
});

export async function createCalendarEvent(input: z.input<typeof EventInput>) {
  return run(async () => {
    const me = await getCurrentMember();
    const e = EventInput.parse(input);
    if (e.endsAt < e.startsAt) throw new UserError("End date is before the start date.");
    if (e.kind === "holiday" && !can(me, "workspace:manage")) throw new ForbiddenError("workspace:manage");
    if (
      e.kind === "milestone" &&
      !can(me, "project:edit", e.projectId ? { workspaceId: me.workspaceId, projectId: e.projectId } : undefined)
    )
      throw new ForbiddenError("project:edit");
    const [row] = await db
      .insert(s.calendarEvent)
      .values({
        workspaceId: me.workspaceId,
        kind: e.kind,
        title: e.title,
        userId: e.kind === "leave" ? me.userId : null,
        projectId: e.projectId || null,
        startsAt: e.startsAt,
        endsAt: e.endsAt,
      })
      .returning();
    await logActivity({
      workspaceId: me.workspaceId,
      actorId: me.userId,
      entityType: "calendar_event",
      entityId: row!.id,
      action: `${e.kind}.created`,
      after: e,
    });
    refresh();
  });
}

export async function deleteCalendarEvent(id: string) {
  return run(async () => {
    const me = await getCurrentMember();
    const [e] = await db
      .select()
      .from(s.calendarEvent)
      .where(and(eq(s.calendarEvent.id, id), eq(s.calendarEvent.workspaceId, me.workspaceId)));
    if (!e) throw new UserError("Already removed.");
    if (e.userId !== me.userId && !can(me, "workspace:manage")) throw new ForbiddenError("workspace:manage");
    await db.delete(s.calendarEvent).where(eq(s.calendarEvent.id, id));
    refresh();
  });
}

// ---------------- Client leads ----------------

const LeadInput = z.object({
  contactName: z.string().trim().min(1, "Add the client's name.").max(120),
  businessName: z.string().trim().min(1, "Add the business name.").max(160),
  phone: z
    .string()
    .trim()
    .min(5, "Add a phone number.")
    .max(32)
    .regex(/^[+\d][\d\s().-]+$/, "That doesn't look like a phone number."),
  email: z
    .string()
    .trim()
    .email()
    .optional()
    .nullable()
    .or(z.literal("").transform(() => null)),
  ownerId: z.string().optional().nullable(),
  followUpAt: date.optional().nullable(),
  status: z.enum(["not_satisfied", "satisfied", "willing"]).default("willing"),
  source: z.string().trim().max(80).optional().nullable(),
  notes: z.string().max(5000).optional().nullable(),
});

const STATUS_LABEL = { not_satisfied: "Not satisfied", satisfied: "Satisfied", willing: "Willing" } as const;

export async function createLead(input: z.input<typeof LeadInput>) {
  return run(async () => {
    const me = await requirePermission("lead:edit");
    const l = LeadInput.parse(input);
    const [row] = await db
      .insert(s.clientLead)
      .values({
        workspaceId: me.workspaceId,
        ...l,
        email: l.email || null,
        ownerId: l.ownerId || me.userId,
        followUpAt: l.followUpAt ?? null,
      })
      .returning();
    await db
      .insert(s.leadEvent)
      .values({
        workspaceId: me.workspaceId,
        leadId: row!.id,
        actorId: me.userId,
        kind: "created",
        text: `Added as ${STATUS_LABEL[l.status]}`,
      });
    await logActivity({
      workspaceId: me.workspaceId,
      actorId: me.userId,
      entityType: "lead",
      entityId: row!.id,
      action: "lead.created",
      after: { businessName: l.businessName, status: l.status },
    });
    if (row!.ownerId && row!.ownerId !== me.userId)
      await notify({
        workspaceId: me.workspaceId,
        userIds: [row!.ownerId],
        kind: "lead",
        title: `New lead for you: ${l.businessName}`,
        href: `/calendar/leads/${row!.id}`,
      });
    await emit({
      type: "lead.created",
      workspaceId: me.workspaceId,
      actorId: me.userId,
      data: { leadId: row!.id, businessName: l.businessName, status: l.status, ownerId: row!.ownerId },
    });
    refresh();
    return row!.id;
  });
}

const LeadPatch = LeadInput.partial();

export async function updateLead(id: string, patch: z.input<typeof LeadPatch>) {
  return run(async () => {
    const me = await requirePermission("lead:edit");
    const p = LeadPatch.parse(patch);
    const [before] = await db
      .select()
      .from(s.clientLead)
      .where(and(eq(s.clientLead.id, id), eq(s.clientLead.workspaceId, me.workspaceId)));
    if (!before) throw new UserError("Lead not found.");
    await db
      .update(s.clientLead)
      .set({ ...p, updatedAt: new Date() })
      .where(eq(s.clientLead.id, id));
    const events: string[] = [];
    if (p.status && p.status !== before.status) events.push(`Status: ${STATUS_LABEL[before.status]} → ${STATUS_LABEL[p.status]}`);
    if (p.followUpAt !== undefined && p.followUpAt?.getTime() !== before.followUpAt?.getTime())
      events.push(
        p.followUpAt
          ? `Follow-up moved to ${new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" }).format(p.followUpAt)}`
          : "Follow-up cleared",
      );
    if (p.ownerId && p.ownerId !== before.ownerId) events.push("Owner changed");
    if (events.length)
      await db
        .insert(s.leadEvent)
        .values(
          events.map((text) => ({
            workspaceId: me.workspaceId,
            leadId: id,
            actorId: me.userId,
            kind: text.startsWith("Status") ? "status" : "update",
            text,
          })),
        );
    await logActivity({
      workspaceId: me.workspaceId,
      actorId: me.userId,
      entityType: "lead",
      entityId: id,
      action: "lead.updated",
      before: { status: before.status },
      after: p,
    });
    if (p.ownerId && p.ownerId !== before.ownerId)
      await notify({
        workspaceId: me.workspaceId,
        userIds: [p.ownerId],
        exceptUserId: me.userId,
        kind: "lead",
        title: `Lead handed to you: ${before.businessName}`,
        href: `/calendar/leads/${id}`,
      });
    if (p.status && p.status !== before.status)
      await emit({
        type: "lead.status_changed",
        workspaceId: me.workspaceId,
        actorId: me.userId,
        data: { leadId: id, businessName: before.businessName, status: p.status, ownerId: p.ownerId ?? before.ownerId },
      });
    refresh();
    revalidatePath(`/calendar/leads/${id}`);
  });
}

export async function addLeadNote(id: string, text: string) {
  return run(async () => {
    const me = await requirePermission("lead:edit");
    const t = z.string().trim().min(1).max(2000).parse(text);
    const [l] = await db
      .select({ id: s.clientLead.id })
      .from(s.clientLead)
      .where(and(eq(s.clientLead.id, id), eq(s.clientLead.workspaceId, me.workspaceId)));
    if (!l) throw new UserError("Lead not found.");
    await db.insert(s.leadEvent).values({ workspaceId: me.workspaceId, leadId: id, actorId: me.userId, kind: "note", text: t });
    revalidatePath(`/calendar/leads/${id}`);
  });
}

/** Lead → client (+ optional project from a template). */
export async function convertLead(id: string, project: { name?: string; template?: string } = {}) {
  return run(async () => {
    const me = await requirePermission("lead:edit");
    const [l] = await db
      .select()
      .from(s.clientLead)
      .where(and(eq(s.clientLead.id, id), eq(s.clientLead.workspaceId, me.workspaceId)));
    if (!l) throw new UserError("Lead not found.");
    if (l.convertedClientId) throw new UserError("This lead is already a client.");
    const [c] = await db.insert(s.client).values({ workspaceId: me.workspaceId, name: l.businessName }).returning();
    await db
      .update(s.clientLead)
      .set({ convertedClientId: c!.id, status: "satisfied", updatedAt: new Date() })
      .where(eq(s.clientLead.id, id));
    let projectId: string | null = null;
    if (project.name && can(me, "project:create")) {
      const r = await createProject({ name: project.name, clientId: c!.id, template: (project.template ?? "blank") as "blank" });
      if (r.ok) projectId = r.data ?? null;
    }
    await db
      .insert(s.leadEvent)
      .values({
        workspaceId: me.workspaceId,
        leadId: id,
        actorId: me.userId,
        kind: "converted",
        text: projectId ? `Converted to a client with project "${project.name}"` : "Converted to a client",
      });
    await logActivity({
      workspaceId: me.workspaceId,
      actorId: me.userId,
      entityType: "lead",
      entityId: id,
      action: "lead.converted",
      after: { clientId: c!.id, projectId },
    });
    refresh();
    revalidatePath("/projects");
    return { clientId: c!.id, projectId };
  });
}

export async function deleteLead(id: string) {
  return run(async () => {
    const me = await requirePermission("lead:edit");
    await db.delete(s.clientLead).where(and(eq(s.clientLead.id, id), eq(s.clientLead.workspaceId, me.workspaceId)));
    await logActivity({ workspaceId: me.workspaceId, actorId: me.userId, entityType: "lead", entityId: id, action: "lead.deleted" });
    refresh();
  });
}

// ---------------- Booking links ----------------

const LinkInput = z.object({
  title: z.string().trim().min(2).max(120),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(3)
    .max(60)
    .regex(/^[a-z0-9][a-z0-9-]*$/, "Use lowercase letters, numbers and dashes."),
  description: z.string().max(1000).optional().nullable(),
  durationMin: z.coerce.number().int().min(10).max(240).default(30),
  hostIds: z.array(z.string()).min(1, "Pick at least one host.").max(20),
  mode: z.enum(["round_robin", "everyone"]).default("round_robin"),
  bufferMin: z.coerce.number().int().min(0).max(120).default(10),
  minNoticeHours: z.coerce
    .number()
    .int()
    .min(0)
    .max(24 * 14)
    .default(4),
  daysAhead: z.coerce.number().int().min(1).max(60).default(14),
});

export async function createBookingLink(input: z.input<typeof LinkInput>) {
  return run(async () => {
    const me = await requirePermission("booking:manage");
    const l = LinkInput.parse(input);
    const [taken] = await db.select({ id: s.bookingLink.id }).from(s.bookingLink).where(eq(s.bookingLink.slug, l.slug));
    if (taken) throw new UserError("That link name is taken. Try another.");
    const hosts = await db
      .select({ id: s.membership.userId })
      .from(s.membership)
      .where(and(eq(s.membership.workspaceId, me.workspaceId), inArray(s.membership.userId, l.hostIds)));
    await db.insert(s.bookingLink).values({ workspaceId: me.workspaceId, ...l, hostIds: hosts.map((h) => h.id) });
    await logActivity({
      workspaceId: me.workspaceId,
      actorId: me.userId,
      entityType: "booking_link",
      entityId: l.slug,
      action: "booking_link.created",
    });
    revalidatePath("/calendar/booking");
  });
}

export async function setBookingLinkActive(id: string, active: boolean) {
  return run(async () => {
    const me = await requirePermission("booking:manage");
    await db
      .update(s.bookingLink)
      .set({ active, updatedAt: new Date() })
      .where(and(eq(s.bookingLink.id, id), eq(s.bookingLink.workspaceId, me.workspaceId)));
    revalidatePath("/calendar/booking");
  });
}

export async function deleteBookingLink(id: string) {
  return run(async () => {
    const me = await requirePermission("booking:manage");
    await db.delete(s.bookingLink).where(and(eq(s.bookingLink.id, id), eq(s.bookingLink.workspaceId, me.workspaceId)));
    revalidatePath("/calendar/booking");
  });
}

// ---------------- Public booking (no sign-in) ----------------

const BookInput = z.object({
  slug: z.string().min(1).max(60),
  start: date,
  name: z.string().trim().min(1, "Add your name.").max(120),
  email: z.string().trim().email("Add a valid email."),
  note: z.string().max(2000).optional().nullable(),
});

export async function bookSlot(input: z.input<typeof BookInput>) {
  return run(async () => {
    const b = BookInput.parse(input);
    const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
    rateLimit(`book:${ip}`, 5, 10 * 60_000);
    const [link] = await db
      .select()
      .from(s.bookingLink)
      .where(and(eq(s.bookingLink.slug, b.slug), eq(s.bookingLink.active, true)));
    if (!link) throw new UserError("This booking link is no longer active.");
    const now = new Date();
    const to = new Date(now.getTime() + (link.daysAhead + 1) * 86_400_000);
    const { hosts, busy } = await hostAvailability(link.workspaceId, link.hostIds, now, to);
    const slot = computeSlots(link, hosts, busy, now).find((x) => x.start.getTime() === b.start.getTime());
    if (!slot) throw new UserError("Sorry, that time was just taken. Please pick another.");

    let attendees = slot.hostIds;
    if (link.mode === "round_robin") {
      const counts = await db
        .select({ userId: s.meetingAttendee.userId, n: sql<number>`count(*)::int` })
        .from(s.booking)
        .innerJoin(s.meetingAttendee, eq(s.meetingAttendee.meetingId, s.booking.meetingId))
        .where(and(eq(s.booking.bookingLinkId, link.id), gte(s.booking.createdAt, new Date(now.getTime() - 30 * 86_400_000))))
        .groupBy(s.meetingAttendee.userId);
      const host = pickHost(slot.hostIds, new Map(counts.map((c) => [c.userId, c.n])));
      attendees = host ? [host] : [];
    }
    const [m] = await db
      .insert(s.meeting)
      .values({
        workspaceId: link.workspaceId,
        title: `${link.title} · ${b.name}`,
        kind: "booking",
        startsAt: slot.start,
        endsAt: slot.end,
        agenda: b.note || null,
        createdBy: attendees[0] ?? null,
        externalAttendees: [{ name: b.name, email: b.email }],
      })
      .returning();
    await db.insert(s.meetingAttendee).values(attendees.map((userId) => ({ meetingId: m!.id, userId })));
    await db
      .insert(s.booking)
      .values({
        workspaceId: link.workspaceId,
        bookingLinkId: link.id,
        meetingId: m!.id,
        name: b.name,
        email: b.email,
        note: b.note || null,
      });
    await notify({
      workspaceId: link.workspaceId,
      userIds: attendees,
      kind: "meeting",
      title: `New booking: ${b.name} (${link.title})`,
      href: `/calendar/meetings/${m!.id}`,
    });
    await inviteEmails(m!.id, "REQUEST");
    refresh();
    return { start: slot.start.toISOString(), end: slot.end.toISOString() };
  });
}
