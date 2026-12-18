import { boolean, index, jsonb, pgTable, text } from "drizzle-orm/pg-core";
import { user } from "./auth";
import { workspace } from "./core";
import { id, timestamps, ts } from "./helpers";

export const notification = pgTable(
  "notification",
  {
    id: id(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(), // assigned, mentioned, step_owner, incident, lead_followup, ...
    title: text("title").notNull(),
    body: text("body"),
    href: text("href"),
    urgent: boolean("urgent").notNull().default(false),
    readAt: ts("read_at"),
    archivedAt: ts("archived_at"),
    ...timestamps,
  },
  (t) => [index("notification_user").on(t.userId, t.archivedAt)],
);

/** Per-user channel preferences by notification kind: { [kind]: { email, push } }. In-app is always on. */
export const notificationPreference = pgTable("notification_preference", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  prefs: jsonb("prefs").$type<Record<string, { email: boolean; push: boolean }>>().notNull().default({}),
  digest: text("digest").notNull().default("daily"), // off | daily | weekly
  dndUntil: ts("dnd_until"),
  lastDigestAt: ts("last_digest_at"),
  ...timestamps,
});

export const pushSubscription = pgTable("push_subscription", {
  id: id(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  endpoint: text("endpoint").notNull().unique(),
  keys: jsonb("keys").$type<{ p256dh: string; auth: string }>().notNull(),
  ...timestamps,
});
