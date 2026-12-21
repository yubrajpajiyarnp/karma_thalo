import "server-only";
import { and, asc, desc, eq, gt, inArray, isNull, ne, sql } from "drizzle-orm";
import { db, schema as s } from "@/server/db";
import { can, ForbiddenError } from "@/server/rbac/can";
import type { CurrentMember } from "@/server/session";

type Channel = typeof s.channel.$inferSelect;

export const dmName = (a: string, b: string) => `dm-${[a, b].sort().join("-")}`;

/** Can this member read the channel? Private and DM channels need membership; project channels need the project. */
export async function canReadChannel(me: CurrentMember, c: Channel) {
  if (c.workspaceId !== me.workspaceId || !can(me, "chat:use")) return false;
  if (c.kind === "project" && c.projectId) return can(me, "project:view", { workspaceId: me.workspaceId, projectId: c.projectId });
  if (c.isPrivate || c.kind === "dm" || c.kind === "private") {
    const [m] = await db
      .select({ u: s.channelMember.userId })
      .from(s.channelMember)
      .where(and(eq(s.channelMember.channelId, c.id), eq(s.channelMember.userId, me.userId)));
    return !!m;
  }
  return true;
}

export function canPost(me: CurrentMember, c: Channel) {
  return c.kind === "announcements" ? can(me, "announcement:create") : can(me, "chat:use");
}

export async function loadChannel(me: CurrentMember, idOrName: string) {
  const [c] = await db
    .select()
    .from(s.channel)
    .where(and(eq(s.channel.workspaceId, me.workspaceId), sql`(${s.channel.id} = ${idOrName} or ${s.channel.name} = ${idOrName})`));
  if (!c || !(await canReadChannel(me, c))) throw new ForbiddenError("chat:use");
  return c;
}

/** Sidebar: channels I can see, with unread counts for the ones I've joined; DMs with the other person. */
export async function listChannels(me: CurrentMember) {
  const rows = await db
    .select({
      c: s.channel,
      lastReadAt: s.channelMember.lastReadAt,
      joined: sql<boolean>`${s.channelMember.userId} is not null`,
      unread: sql<number>`(
        select count(*)::int from ${s.message} m
        where m.channel_id = ${s.channel.id} and m.parent_id is null
          and m.created_at > ${s.channelMember.lastReadAt}
          and (m.author_id is null or m.author_id <> ${me.userId})
      )`,
      urgentUnread: sql<number>`(
        select count(*)::int from ${s.message} m
        where m.channel_id = ${s.channel.id} and m.urgent
          and m.created_at > ${s.channelMember.lastReadAt}
          and (m.author_id is null or m.author_id <> ${me.userId})
      )`,
    })
    .from(s.channel)
    .leftJoin(s.channelMember, and(eq(s.channelMember.channelId, s.channel.id), eq(s.channelMember.userId, me.userId)))
    .where(eq(s.channel.workspaceId, me.workspaceId))
    .orderBy(asc(s.channel.name));

  const visible = [];
  for (const r of rows) {
    const c = r.c;
    if (c.kind === "dm" || c.isPrivate || c.kind === "private") {
      if (!r.joined) continue;
    } else if (c.kind === "project" && c.projectId && !can(me, "project:view", { workspaceId: me.workspaceId, projectId: c.projectId })) continue;
    visible.push({ ...c, joined: r.joined, unread: r.joined ? r.unread : 0, urgentUnread: r.joined ? r.urgentUnread : 0 });
  }

  const dmIds = visible.filter((c) => c.kind === "dm").map((c) => c.id);
  const others = dmIds.length
    ? await db
        .select({ channelId: s.channelMember.channelId, id: s.user.id, name: s.user.name, image: s.user.image, presence: s.membership.presence })
        .from(s.channelMember)
        .innerJoin(s.user, eq(s.user.id, s.channelMember.userId))
        .leftJoin(s.membership, and(eq(s.membership.userId, s.user.id), eq(s.membership.workspaceId, me.workspaceId)))
        .where(and(inArray(s.channelMember.channelId, dmIds), ne(s.channelMember.userId, me.userId)))
    : [];
  return visible.map((c) => ({ ...c, dmWith: c.kind === "dm" ? (others.find((o) => o.channelId === c.id) ?? null) : null }));
}

export type ChannelListItem = Awaited<ReturnType<typeof listChannels>>[number];

const authorCols = { authorName: s.user.name, authorImage: s.user.image };

async function decorate(me: CurrentMember, rows: { m: typeof s.message.$inferSelect; authorName: string | null; authorImage: string | null }[]) {
  const ids = rows.map((r) => r.m.id);
  if (!ids.length) return [];
  const [reactions, replies, tasks] = await Promise.all([
    db
      .select({ messageId: s.messageReaction.messageId, emoji: s.messageReaction.emoji, userId: s.messageReaction.userId, name: s.user.name })
      .from(s.messageReaction)
      .innerJoin(s.user, eq(s.user.id, s.messageReaction.userId))
      .where(inArray(s.messageReaction.messageId, ids)),
    db
      .select({ parentId: s.message.parentId, n: sql<number>`count(*)::int`, last: sql<Date>`max(${s.message.createdAt})` })
      .from(s.message)
      .where(inArray(s.message.parentId, ids))
      .groupBy(s.message.parentId),
    db
      .select({ id: s.task.id, number: s.task.number, projectId: s.task.projectId })
      .from(s.task)
      .where(inArray(s.task.id, rows.map((r) => r.m.taskId).filter((x): x is string => !!x).concat(["-"]))),
  ]);
  return rows.map(({ m, authorName, authorImage }) => {
    const rs = reactions.filter((r) => r.messageId === m.id);
    const grouped = [...new Set(rs.map((r) => r.emoji))].map((emoji) => {
      const who = rs.filter((r) => r.emoji === emoji);
      return { emoji, count: who.length, mine: who.some((w) => w.userId === me.userId), names: who.map((w) => w.name.split(" ")[0]) };
    });
    const rp = replies.find((r) => r.parentId === m.id);
    const t = tasks.find((x) => x.id === m.taskId);
    return {
      id: m.id,
      body: m.body,
      authorId: m.authorId,
      authorName: authorName ?? "कर्म थलो",
      authorImage,
      createdAt: m.createdAt,
      editedAt: m.editedAt,
      urgent: m.urgent,
      system: m.system,
      parentId: m.parentId,
      reactions: grouped,
      replyCount: rp?.n ?? 0,
      lastReplyAt: rp?.last ? new Date(rp.last) : null,
      task: t ? { id: t.id, number: t.number, projectId: t.projectId } : null,
      mine: m.authorId === me.userId,
    };
  });
}

export type ChatMessage = Awaited<ReturnType<typeof decorate>>[number];

export async function getMessages(me: CurrentMember, channelId: string, limit = 150) {
  const rows = await db
    .select({ m: s.message, ...authorCols })
    .from(s.message)
    .leftJoin(s.user, eq(s.user.id, s.message.authorId))
    .where(and(eq(s.message.channelId, channelId), isNull(s.message.parentId)))
    .orderBy(desc(s.message.createdAt))
    .limit(limit);
  return decorate(me, rows.reverse());
}

/** New top-level messages after `after` (oldest first): what a live chat appends. */
export async function getMessagesAfter(me: CurrentMember, channelId: string, after: Date) {
  const rows = await db
    .select({ m: s.message, ...authorCols })
    .from(s.message)
    .leftJoin(s.user, eq(s.user.id, s.message.authorId))
    .where(and(eq(s.message.channelId, channelId), isNull(s.message.parentId), gt(s.message.createdAt, after)))
    .orderBy(asc(s.message.createdAt))
    .limit(150);
  return decorate(me, rows);
}

/** Unread counts per joined channel, for the live sidebar. */
export async function unreadByChannel(me: CurrentMember) {
  const rows = await listChannels(me);
  return Object.fromEntries(rows.map((c) => [c.id, { unread: c.unread, urgentUnread: c.urgentUnread }]));
}

export async function getThread(me: CurrentMember, channelId: string, parentId: string) {
  const rows = await db
    .select({ m: s.message, ...authorCols })
    .from(s.message)
    .leftJoin(s.user, eq(s.user.id, s.message.authorId))
    .where(and(eq(s.message.channelId, channelId), sql`(${s.message.id} = ${parentId} or ${s.message.parentId} = ${parentId})`))
    .orderBy(asc(s.message.createdAt));
  return decorate(me, rows);
}

export async function channelMembers(channelId: string, workspaceId: string, kind: string) {
  if (kind === "public" || kind === "announcements" || kind === "incident") {
    return db
      .select({ id: s.user.id, name: s.user.name, image: s.user.image, presence: s.membership.presence })
      .from(s.membership)
      .innerJoin(s.user, eq(s.user.id, s.membership.userId))
      .innerJoin(s.role, eq(s.role.id, s.membership.roleId))
      .where(and(eq(s.membership.workspaceId, workspaceId), eq(s.membership.active, true), sql`${s.role.key} <> 'client'`))
      .orderBy(asc(s.user.name));
  }
  return db
    .select({ id: s.user.id, name: s.user.name, image: s.user.image, presence: s.membership.presence })
    .from(s.channelMember)
    .innerJoin(s.user, eq(s.user.id, s.channelMember.userId))
    .leftJoin(s.membership, and(eq(s.membership.userId, s.user.id), eq(s.membership.workspaceId, workspaceId)))
    .where(eq(s.channelMember.channelId, channelId))
    .orderBy(asc(s.user.name));
}

export async function chatUnreadTotal(me: CurrentMember) {
  const [r] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(s.message)
    .innerJoin(s.channelMember, and(eq(s.channelMember.channelId, s.message.channelId), eq(s.channelMember.userId, me.userId)))
    .where(and(isNull(s.message.parentId), sql`${s.message.createdAt} > ${s.channelMember.lastReadAt}`, sql`(${s.message.authorId} is null or ${s.message.authorId} <> ${me.userId})`));
  return r?.n ?? 0;
}
