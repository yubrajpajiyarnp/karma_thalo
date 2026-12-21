"use server";
import { and, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createTask } from "@/modules/projects/server/actions";
import { rateLimit, run, UserError } from "@/server/action";
import { logActivity, notify } from "@/server/activity";
import { db, schema as s } from "@/server/db";
import { later } from "@/server/later";
import { mentionsEveryone, resolveMentions } from "@/server/mentions";
import { publish } from "@/server/realtime";
import { ForbiddenError } from "@/server/rbac/can";
import { requirePermission } from "@/server/session";
import { canPost, channelMembers, dmName, loadChannel } from "./queries";

function changed(workspaceId: string, channelId: string, extra: Record<string, unknown> = {}) {
  publish(`channel:${channelId}`, { type: "message", ...extra });
  publish(`ws:${workspaceId}`, { type: "chat.unread", channelId });
}

async function join(channelId: string, userId: string) {
  await db.insert(s.channelMember).values({ channelId, userId }).onConflictDoNothing();
}

const SendInput = z.object({
  channelId: z.string().min(1),
  body: z.string().trim().min(1, "Write something first.").max(8000),
  parentId: z.string().optional().nullable(),
  urgent: z.boolean().optional(),
});

export async function sendMessage(input: z.input<typeof SendInput>) {
  return run(async () => {
    const me = await requirePermission("chat:use");
    const m = SendInput.parse(input);
    rateLimit(`chat:${me.userId}`, 30, 60_000);
    const c = await loadChannel(me, m.channelId);
    if (!canPost(me, c)) throw new ForbiddenError("announcement:create");
    if (m.parentId) {
      const [p] = await db.select({ id: s.message.id }).from(s.message).where(and(eq(s.message.id, m.parentId), eq(s.message.channelId, c.id)));
      if (!p) throw new UserError("That thread no longer exists.");
    }
    await join(c.id, me.userId);
    const [row] = await db
      .insert(s.message)
      .values({ workspaceId: me.workspaceId, channelId: c.id, authorId: me.userId, body: m.body, parentId: m.parentId ?? null, urgent: !!m.urgent })
      .returning();
    await db.update(s.channelMember).set({ lastReadAt: row!.createdAt }).where(and(eq(s.channelMember.channelId, c.id), eq(s.channelMember.userId, me.userId)));

    // Everyone sees the message now; working out who to notify (mentions, @here, DM, thread)
    // and emailing them happens after the response.
    changed(me.workspaceId, c.id, { id: row!.id, parentId: m.parentId ?? null });
    later(async () => {
      // Notify: @mentions, @here (everyone in the channel), DMs, and thread participants.
      const href = `/chat/${c.name}${m.parentId ? `?thread=${m.parentId}` : ""}`;
      const label = c.kind === "dm" ? `${me.name}` : `${me.name.split(" ")[0]} in #${c.name}`;
      const mentioned = await resolveMentions(me.workspaceId, m.body);
      const everyone = mentionsEveryone(m.body) ? (await channelMembers(c.id, me.workspaceId, c.kind)).map((u) => u.id) : [];
      const dmOther = c.kind === "dm" ? (await channelMembers(c.id, me.workspaceId, c.kind)).map((u) => u.id) : [];
      let threadPeople: string[] = [];
      if (m.parentId) {
        const rows = await db
          .select({ a: s.message.authorId })
          .from(s.message)
          .where(and(eq(s.message.channelId, c.id), inArray(s.message.id, [m.parentId])));
        const replies = await db.select({ a: s.message.authorId }).from(s.message).where(eq(s.message.parentId, m.parentId));
        threadPeople = [...rows, ...replies].map((r) => r.a).filter((x): x is string => !!x);
      }
      const ids = [...new Set([...mentioned, ...everyone, ...dmOther, ...threadPeople])];
      if (ids.length)
        await notify({
          workspaceId: me.workspaceId,
          userIds: ids,
          exceptUserId: me.userId,
          kind: mentioned.length || everyone.length ? "mentioned" : "chat",
          title: m.urgent ? `URGENT · ${label}` : label,
          body: m.body.slice(0, 200),
          href,
          urgent: !!m.urgent,
        });
    });
    return { id: row!.id, createdAt: row!.createdAt };
  });
}

export async function editMessage(id: string, body: string) {
  return run(async () => {
    const me = await requirePermission("chat:use");
    const text = z.string().trim().min(1).max(8000).parse(body);
    const [m] = await db.select().from(s.message).where(and(eq(s.message.id, id), eq(s.message.workspaceId, me.workspaceId)));
    if (!m || m.authorId !== me.userId) throw new ForbiddenError("chat:use");
    await db.update(s.message).set({ body: text, editedAt: new Date() }).where(eq(s.message.id, id));
    changed(me.workspaceId, m.channelId);
  });
}

export async function deleteMessage(id: string) {
  return run(async () => {
    const me = await requirePermission("chat:use");
    const [m] = await db.select().from(s.message).where(and(eq(s.message.id, id), eq(s.message.workspaceId, me.workspaceId)));
    if (!m) return;
    if (m.authorId !== me.userId && me.roleKey !== "owner" && me.roleKey !== "admin") throw new ForbiddenError("chat:use");
    await db.delete(s.message).where(eq(s.message.parentId, id));
    await db.delete(s.message).where(eq(s.message.id, id));
    await logActivity({ workspaceId: me.workspaceId, actorId: me.userId, entityType: "message", entityId: id, action: "message.deleted" });
    changed(me.workspaceId, m.channelId);
  });
}

export async function toggleReaction(messageId: string, emoji: string) {
  return run(async () => {
    const me = await requirePermission("chat:use");
    const e = z.string().min(1).max(16).parse(emoji);
    const [m] = await db.select().from(s.message).where(and(eq(s.message.id, messageId), eq(s.message.workspaceId, me.workspaceId)));
    if (!m) throw new UserError("Message not found.");
    await loadChannel(me, m.channelId);
    const del = await db
      .delete(s.messageReaction)
      .where(and(eq(s.messageReaction.messageId, messageId), eq(s.messageReaction.userId, me.userId), eq(s.messageReaction.emoji, e)))
      .returning();
    if (!del.length) await db.insert(s.messageReaction).values({ messageId, userId: me.userId, emoji: e });
    publish(`channel:${m.channelId}`, { type: "reaction" });
  });
}

export async function markRead(channelId: string) {
  return run(async () => {
    const me = await requirePermission("chat:use");
    const c = await loadChannel(me, channelId);
    await db
      .insert(s.channelMember)
      .values({ channelId: c.id, userId: me.userId, lastReadAt: new Date() })
      .onConflictDoUpdate({ target: [s.channelMember.channelId, s.channelMember.userId], set: { lastReadAt: new Date() } });
    publish(`user:${me.userId}`, { type: "chat.read", channelId: c.id });
  });
}

const ChannelInput = z.object({
  name: z
    .string()
    .trim()
    .toLowerCase()
    .min(2)
    .max(40)
    .regex(/^[\p{L}\p{N}][\p{L}\p{N}_-]*$/u, "Use letters, numbers, dashes or underscores."),
  topic: z.string().trim().max(200).optional().nullable(),
  isPrivate: z.boolean().default(false),
  memberIds: z.array(z.string()).max(200).default([]),
});

export async function createChannel(input: z.input<typeof ChannelInput>) {
  return run(async () => {
    const me = await requirePermission("chat:use");
    const c = ChannelInput.parse(input);
    if (c.name.startsWith("dm-") || c.name === "on-call") throw new UserError("Pick another name.");
    const [exists] = await db.select({ id: s.channel.id }).from(s.channel).where(and(eq(s.channel.workspaceId, me.workspaceId), eq(s.channel.name, c.name)));
    if (exists) throw new UserError(`#${c.name} already exists.`);
    const [row] = await db
      .insert(s.channel)
      .values({ workspaceId: me.workspaceId, name: c.name, topic: c.topic || null, isPrivate: c.isPrivate, kind: c.isPrivate ? "private" : "public" })
      .returning();
    const valid = await db
      .select({ id: s.membership.userId })
      .from(s.membership)
      .where(and(eq(s.membership.workspaceId, me.workspaceId), inArray(s.membership.userId, [me.userId, ...c.memberIds])));
    await db.insert(s.channelMember).values(valid.map((v) => ({ channelId: row!.id, userId: v.id }))).onConflictDoNothing();
    await db.insert(s.message).values({ workspaceId: me.workspaceId, channelId: row!.id, body: `${me.name} created #${c.name}${c.topic ? `: ${c.topic}` : ""}`, system: true });
    await logActivity({ workspaceId: me.workspaceId, actorId: me.userId, entityType: "channel", entityId: row!.id, action: "channel.created", after: { name: c.name, isPrivate: c.isPrivate } });
    publish(`ws:${me.workspaceId}`, { type: "chat.unread", channelId: row!.id });
    revalidatePath("/chat", "layout");
    return row!.name;
  });
}

export async function leaveChannel(channelId: string) {
  return run(async () => {
    const me = await requirePermission("chat:use");
    await db.delete(s.channelMember).where(and(eq(s.channelMember.channelId, channelId), eq(s.channelMember.userId, me.userId)));
    revalidatePath("/chat", "layout");
  });
}

/** Find or open the DM channel with someone. Returns the channel name for /chat/[name]. */
export async function openDm(userId: string) {
  return run(async () => {
    const me = await requirePermission("chat:use");
    const [other] = await db
      .select({ id: s.membership.userId })
      .from(s.membership)
      .where(and(eq(s.membership.workspaceId, me.workspaceId), eq(s.membership.userId, userId), eq(s.membership.active, true)));
    if (!other) throw new UserError("That person isn't in this workspace.");
    const name = dmName(me.userId, userId);
    let [c] = await db.select().from(s.channel).where(and(eq(s.channel.workspaceId, me.workspaceId), eq(s.channel.name, name)));
    if (!c) {
      [c] = await db.insert(s.channel).values({ workspaceId: me.workspaceId, name, kind: "dm", isPrivate: true }).onConflictDoNothing().returning();
      c ??= (await db.select().from(s.channel).where(and(eq(s.channel.workspaceId, me.workspaceId), eq(s.channel.name, name))))[0]!;
      await db
        .insert(s.channelMember)
        .values([...new Set([me.userId, userId])].map((u) => ({ channelId: c!.id, userId: u })))
        .onConflictDoNothing();
    }
    revalidatePath("/chat", "layout");
    return name;
  });
}

/** Turn a chat message into a task (keeps a link back from the message). */
export async function messageToTask(messageId: string, projectId: string | null) {
  return run(async () => {
    const me = await requirePermission("task:create");
    const [m] = await db.select().from(s.message).where(and(eq(s.message.id, messageId), eq(s.message.workspaceId, me.workspaceId)));
    if (!m) throw new UserError("Message not found.");
    const c = await loadChannel(me, m.channelId);
    if (m.taskId) throw new UserError("This message already has a task.");
    const title = m.body.replace(/\s+/g, " ").slice(0, 120);
    const r = await createTask({ projectId: projectId ?? c.projectId ?? null, title, description: `From #${c.name}:\n\n${m.body}` });
    if (!r.ok) throw new UserError(r.error);
    await db.update(s.message).set({ taskId: r.data!.id }).where(eq(s.message.id, messageId));
    changed(me.workspaceId, c.id);
    return r.data!;
  });
}
