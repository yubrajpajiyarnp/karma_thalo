"use server";
import { randomBytes } from "node:crypto";
import { and, eq, inArray, notInArray, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import sharp from "sharp";
import { z } from "zod";
import { run, rateLimit, UserError } from "@/server/action";
import { logActivity, notify } from "@/server/activity";
import { db, schema as s } from "@/server/db";
import { emailTransport } from "@/server/email";
import { type InviteSendOutcome, sendInviteEmail } from "./invite-email";
import { requirePermission, getCurrentMember } from "@/server/session";
import { ALLOWED_IMAGE_TYPES, MAX_UPLOAD_BYTES, putObject, wsKey } from "@/server/storage";

const InviteRow = z.object({
  email: z.string().trim().toLowerCase().email(),
  roleId: z.string().min(1),
  teamId: z.string().optional().nullable(),
  startDate: z.string().optional().nullable(),
});

/**
 * Single or bulk (CSV: email,role,team,start-date) invites. Max 50 per call; rate limited.
 * Each invite is saved first, then emailed. The result says, per person, whether the email
 * provider accepted the message; a failed email keeps the invite and returns its link as a fallback.
 */
export async function inviteMembers(rows: z.input<typeof InviteRow>[]) {
  return run(async () => {
    const me = await requirePermission("people:invite");
    const list = z.array(InviteRow).min(1).max(50).parse(rows);
    rateLimit(`invite:${me.userId}`, 10, 60_000);

    const roleIds = [...new Set(list.map((r) => r.roleId))];
    const roles = await db.select({ id: s.role.id, key: s.role.key }).from(s.role).where(and(eq(s.role.workspaceId, me.workspaceId), inArray(s.role.id, roleIds)));
    if (roles.length !== roleIds.length) throw new UserError("Unknown role.");
    if (roles.some((r) => r.key === "owner") && me.roleKey !== "owner") throw new UserError("Only the owner can invite another owner.");

    const results: InviteSendOutcome[] = [];
    for (const r of list) {
      const [row] = await db
        .insert(s.invite)
        .values({
          workspaceId: me.workspaceId,
          email: r.email,
          roleId: r.roleId,
          teamId: r.teamId || null,
          startDate: r.startDate ? new Date(r.startDate) : null,
          token: randomBytes(24).toString("base64url"),
          invitedBy: me.userId,
          expiresAt: new Date(Date.now() + 7 * 86_400_000),
        })
        .returning({ id: s.invite.id });
      results.push(await sendInviteEmail(me.workspaceId, row!.id, me.userId, "invite.sent"));
    }
    revalidatePath("/settings/people");
    return { results, transport: emailTransport().kind };
  });
}

/** Re-sends the same invite email (same link, same expiry) for a pending invite. */
export async function resendInvite(inviteId: string) {
  return run(async () => {
    const me = await requirePermission("people:invite");
    rateLimit(`invite-resend:${me.userId}`, 10, 60_000);
    const [inv] = await db
      .select({ id: s.invite.id, acceptedAt: s.invite.acceptedAt, expiresAt: s.invite.expiresAt })
      .from(s.invite)
      .where(and(eq(s.invite.id, z.string().parse(inviteId)), eq(s.invite.workspaceId, me.workspaceId)));
    if (!inv) throw new UserError("That invite no longer exists.");
    if (inv.acceptedAt) throw new UserError("This invite was already accepted.");
    if (inv.expiresAt <= new Date()) throw new UserError("This invite has expired. Revoke it and send a new one.");
    const result = await sendInviteEmail(me.workspaceId, inv.id, me.userId, "invite.resent");
    return { result, transport: emailTransport().kind };
  });
}

export async function revokeInvite(inviteId: string) {
  return run(async () => {
    const me = await requirePermission("people:invite");
    await db.delete(s.invite).where(and(eq(s.invite.id, z.string().parse(inviteId)), eq(s.invite.workspaceId, me.workspaceId)));
    revalidatePath("/settings/people");
  });
}

const Profile = z.object({
  name: z.string().trim().min(2).max(80),
  title: z.string().trim().max(80).optional().default(""),
  timezone: z.string().min(1).max(64),
  phone: z
    .string()
    .trim()
    .max(32)
    .regex(/^[+\d\s()-]*$/, "digits, spaces, + and - only")
    .optional()
    .default(""),
  workStart: z.string().regex(/^\d{2}:\d{2}$/),
  workEnd: z.string().regex(/^\d{2}:\d{2}$/),
  workDays: z.array(z.coerce.number().int().min(0).max(6)).min(1),
  skills: z.string().max(300).optional().default(""),
  presence: z.enum(["online", "in_meeting", "on_leave", "offline"]).optional(),
  finishOnboarding: z.boolean().optional(),
});

export async function updateProfile(input: z.input<typeof Profile>) {
  return run(async () => {
    const me = await getCurrentMember();
    const p = Profile.parse(input);
    Intl.DateTimeFormat(undefined, { timeZone: p.timezone }); // throws on unknown zones
    await db
      .update(s.user)
      .set({
        name: p.name,
        timezone: p.timezone,
        phone: p.phone || null,
        workingHours: { start: p.workStart, end: p.workEnd, days: p.workDays },
        skills: p.skills
          .split(",")
          .map((x) => x.trim())
          .filter(Boolean)
          .slice(0, 20),
      })
      .where(eq(s.user.id, me.userId));
    const [mem] = await db.select({ checklist: s.membership.checklist }).from(s.membership).where(and(eq(s.membership.userId, me.userId), eq(s.membership.workspaceId, me.workspaceId)));
    await db
      .update(s.membership)
      .set({
        title: p.title || null,
        ...(p.presence ? { presence: p.presence, presenceAuto: false } : {}),
        checklist: { ...mem?.checklist, profile: true, hours: true, ...(p.phone ? { phone: true } : {}) },
        ...(p.finishOnboarding ? { onboardedAt: new Date() } : {}),
      })
      .where(and(eq(s.membership.userId, me.userId), eq(s.membership.workspaceId, me.workspaceId)));
    revalidatePath("/", "layout");
  });
}

export async function setPresence(presence: "online" | "in_meeting" | "on_leave" | "offline") {
  return run(async () => {
    const me = await getCurrentMember();
    const p = z.enum(["online", "in_meeting", "on_leave", "offline"]).parse(presence);
    await db.update(s.membership).set({ presence: p, presenceAuto: false }).where(and(eq(s.membership.userId, me.userId), eq(s.membership.workspaceId, me.workspaceId)));
    revalidatePath("/", "layout");
  });
}

/** Upload a (client-cropped) photo; resized server-side to 64/128/256 webp. */
export async function uploadAvatar(form: FormData) {
  return run(async () => {
    const me = await getCurrentMember();
    const file = form.get("file");
    if (!(file instanceof File)) throw new UserError("Choose a photo first.");
    if (file.size > MAX_UPLOAD_BYTES) throw new UserError("Photo is larger than 10 MB.");
    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) throw new UserError("Use a PNG, JPG, WebP or GIF image.");
    const input = Buffer.from(await file.arrayBuffer());
    const v = Date.now();
    let url = "";
    for (const size of [64, 128, 256]) {
      const out = await sharp(input).rotate().resize(size, size, { fit: "cover" }).webp({ quality: 85 }).toBuffer();
      const key = wsKey(me.workspaceId, "avatars", me.userId, `${size}-${v}.webp`);
      await putObject(key, out, "image/webp");
      if (size === 256) url = `/api/files/${key}`;
    }
    await db.update(s.user).set({ image: url }).where(eq(s.user.id, me.userId));
    const [mem] = await db.select({ checklist: s.membership.checklist }).from(s.membership).where(and(eq(s.membership.userId, me.userId), eq(s.membership.workspaceId, me.workspaceId)));
    await db
      .update(s.membership)
      .set({ checklist: { ...mem?.checklist, photo: true } })
      .where(and(eq(s.membership.userId, me.userId), eq(s.membership.workspaceId, me.workspaceId)));
    revalidatePath("/", "layout");
    return url;
  });
}

export async function changeRole(userId: string, roleId: string) {
  return run(async () => {
    const me = await requirePermission("role:manage");
    const [role] = await db.select().from(s.role).where(and(eq(s.role.id, roleId), eq(s.role.workspaceId, me.workspaceId)));
    if (!role) throw new UserError("Unknown role.");
    if (role.key === "owner" && me.roleKey !== "owner") throw new UserError("Only the owner can make someone owner.");
    if (userId === me.userId) throw new UserError("Ask another admin to change your own role.");
    const [before] = await db.select({ roleId: s.membership.roleId }).from(s.membership).where(and(eq(s.membership.userId, userId), eq(s.membership.workspaceId, me.workspaceId)));
    if (!before) throw new UserError("Not a member.");
    await db.update(s.membership).set({ roleId }).where(and(eq(s.membership.userId, userId), eq(s.membership.workspaceId, me.workspaceId)));
    await logActivity({ workspaceId: me.workspaceId, actorId: me.userId, entityType: "membership", entityId: userId, action: "role.changed", before, after: { roleId } });
    revalidatePath("/people");
  });
}

/** Deactivate a person and hand all their open work to someone else, in one step. */
export async function deactivateMember(userId: string, reassignToId: string) {
  return run(async () => {
    const me = await requirePermission("people:manage");
    if (userId === me.userId) throw new UserError("You can't deactivate yourself.");
    if (userId === reassignToId) throw new UserError("Pick someone else to take over the work.");
    const ws = me.workspaceId;
    const [target, heir] = await Promise.all(
      [userId, reassignToId].map(async (u) => {
        const [m] = await db.select({ u: s.membership.userId, active: s.membership.active }).from(s.membership).where(and(eq(s.membership.userId, u), eq(s.membership.workspaceId, ws)));
        return m;
      }),
    );
    if (!target || !heir?.active) throw new UserError("Both people must be active members.");

    const moved = await db.transaction(async (tx) => {
      const done = await tx.select({ id: s.status.id }).from(s.status).where(and(eq(s.status.workspaceId, ws), eq(s.status.isDone, true)));
      const doneIds = done.map((d) => d.id);
      const tasks = await tx
        .update(s.task)
        .set({ assigneeId: reassignToId })
        .where(and(eq(s.task.workspaceId, ws), eq(s.task.assigneeId, userId), doneIds.length ? notInArray(s.task.statusId, doneIds) : undefined))
        .returning({ id: s.task.id });
      const bugs = await tx
        .update(s.bug)
        .set({ assigneeId: reassignToId })
        .where(and(eq(s.bug.workspaceId, ws), eq(s.bug.assigneeId, userId), inArray(s.bug.status, ["open", "in_progress"])))
        .returning({ id: s.bug.id });
      const stages = await tx
        .update(s.projectStage)
        .set({ ownerId: reassignToId })
        .where(and(eq(s.projectStage.workspaceId, ws), eq(s.projectStage.ownerId, userId)))
        .returning({ id: s.projectStage.id });
      const leads = await tx.update(s.clientLead).set({ ownerId: reassignToId }).where(and(eq(s.clientLead.workspaceId, ws), eq(s.clientLead.ownerId, userId))).returning({ id: s.clientLead.id });
      await tx.update(s.project).set({ leadId: reassignToId }).where(and(eq(s.project.workspaceId, ws), eq(s.project.leadId, userId)));
      await tx.update(s.membership).set({ active: false, presence: "offline" }).where(and(eq(s.membership.userId, userId), eq(s.membership.workspaceId, ws)));
      await tx.delete(s.session).where(eq(s.session.userId, userId));
      await logActivity(
        { workspaceId: ws, actorId: me.userId, entityType: "membership", entityId: userId, action: "member.deactivated", after: { reassignToId, tasks: tasks.length, bugs: bugs.length, stages: stages.length, leads: leads.length } },
        tx,
      );
      return { tasks: tasks.length, bugs: bugs.length, stages: stages.length, leads: leads.length };
    });
    await notify({
      workspaceId: ws,
      userIds: [reassignToId],
      kind: "assigned",
      title: `You've taken over work from a deactivated teammate`,
      body: `${moved.tasks} tasks, ${moved.bugs} bugs, ${moved.stages} project steps and ${moved.leads} leads are now yours.`,
      href: "/my-work",
    });
    revalidatePath("/people");
    return moved;
  });
}

export async function reactivateMember(userId: string) {
  return run(async () => {
    const me = await requirePermission("people:manage");
    await db.update(s.membership).set({ active: true }).where(and(eq(s.membership.userId, userId), eq(s.membership.workspaceId, me.workspaceId)));
    await logActivity({ workspaceId: me.workspaceId, actorId: me.userId, entityType: "membership", entityId: userId, action: "member.reactivated" });
    revalidatePath("/people");
  });
}


const TeamName = z.string().trim().min(1, "Give the team a name.").max(60);

/** Teams group people for invites, the dashboard and on-call. Anyone who can manage people can edit them. */
export async function createTeam(name: string) {
  return run(async () => {
    const me = await requirePermission("people:manage");
    const clean = TeamName.parse(name);
    const [dupe] = await db
      .select({ id: s.team.id })
      .from(s.team)
      .where(and(eq(s.team.workspaceId, me.workspaceId), sql`lower(${s.team.name}) = lower(${clean})`));
    if (dupe) throw new UserError("A team with that name already exists.");
    const [row] = await db.insert(s.team).values({ workspaceId: me.workspaceId, name: clean }).returning({ id: s.team.id });
    revalidatePath("/settings/people");
    revalidatePath("/people");
    return row!.id;
  });
}

export async function deleteTeam(teamId: string) {
  return run(async () => {
    const me = await requirePermission("people:manage");
    await db.delete(s.team).where(and(eq(s.team.id, z.string().parse(teamId)), eq(s.team.workspaceId, me.workspaceId)));
    revalidatePath("/settings/people");
    revalidatePath("/people");
  });
}

/** Adds (on=true) or removes a workspace member from a team. */
export async function setTeamMember(teamId: string, userId: string, on: boolean) {
  return run(async () => {
    const me = await requirePermission("people:manage");
    const [t] = await db
      .select({ id: s.team.id })
      .from(s.team)
      .where(and(eq(s.team.id, z.string().parse(teamId)), eq(s.team.workspaceId, me.workspaceId)));
    if (!t) throw new UserError("That team no longer exists.");
    const [m] = await db
      .select({ userId: s.membership.userId })
      .from(s.membership)
      .where(and(eq(s.membership.workspaceId, me.workspaceId), eq(s.membership.userId, z.string().parse(userId))));
    if (!m) throw new UserError("That person isn't in this workspace.");
    if (on) await db.insert(s.teamMember).values({ teamId, userId }).onConflictDoNothing();
    else await db.delete(s.teamMember).where(and(eq(s.teamMember.teamId, teamId), eq(s.teamMember.userId, userId)));
    revalidatePath("/settings/people");
    revalidatePath("/people");
  });
}
