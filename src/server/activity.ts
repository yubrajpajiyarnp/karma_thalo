import "server-only";
import { db, schema as s } from "./db";
import { deliverNotification } from "./notifier";
import { later } from "./later";

type Tx = Pick<typeof db, "insert">;

/** Every change writes here (who, what, before/after): powers track records and the audit view. */
export async function logActivity(
  e: { workspaceId: string; actorId: string | null; entityType: string; entityId: string; action: string; before?: unknown; after?: unknown },
  tx: Tx = db,
) {
  await tx.insert(s.activityLog).values({ ...e, before: e.before ?? null, after: e.after ?? null });
}

export type NotifyInput = {
  workspaceId: string;
  userIds: string[];
  kind: string;
  title: string;
  body?: string;
  href?: string;
  urgent?: boolean;
  /** Never notify the person who caused the event. */
  exceptUserId?: string | null;
};

/** In-app notification for each user, then email/push per their preferences (see notifier.ts). */
export async function notify(n: NotifyInput) {
  const ids = [...new Set(n.userIds)].filter((u) => u && u !== n.exceptUserId);
  if (!ids.length) return;
  const rows = await db
    .insert(s.notification)
    .values(ids.map((userId) => ({ workspaceId: n.workspaceId, userId, kind: n.kind, title: n.title, body: n.body, href: n.href, urgent: n.urgent ?? false })))
    .returning();
  // Push and email can take seconds (Gmail SMTP); the person who acted shouldn't wait for them.
  later(() => Promise.all(rows.map((r) => deliverNotification(r))));
}
