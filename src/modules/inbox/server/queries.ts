import "server-only";
import { and, desc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { db, schema as s } from "@/server/db";
import type { CurrentMember } from "@/server/session";

export type InboxView = "unread" | "all" | "archived";

export async function listNotifications(me: CurrentMember, view: InboxView, limit = 100) {
  const n = s.notification;
  return db
    .select({ id: n.id, kind: n.kind, title: n.title, body: n.body, href: n.href, urgent: n.urgent, readAt: n.readAt, archivedAt: n.archivedAt, createdAt: n.createdAt })
    .from(n)
    .where(
      and(
        eq(n.userId, me.userId),
        eq(n.workspaceId, me.workspaceId),
        view === "archived" ? isNotNull(n.archivedAt) : isNull(n.archivedAt),
        view === "unread" ? isNull(n.readAt) : undefined,
      ),
    )
    .orderBy(desc(n.createdAt))
    .limit(limit);
}

export async function inboxCounts(me: CurrentMember) {
  const n = s.notification;
  const [r] = await db
    .select({
      unread: sql<number>`count(*) filter (where ${n.readAt} is null and ${n.archivedAt} is null)::int`,
      all: sql<number>`count(*) filter (where ${n.archivedAt} is null)::int`,
    })
    .from(n)
    .where(and(eq(n.userId, me.userId), eq(n.workspaceId, me.workspaceId)));
  return { unread: r?.unread ?? 0, all: r?.all ?? 0 };
}
