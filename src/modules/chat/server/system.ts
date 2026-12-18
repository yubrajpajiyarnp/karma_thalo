import "server-only";
import { and, eq } from "drizzle-orm";
import { db, schema as s } from "@/server/db";
import { publish } from "@/server/realtime";

/** Find or create a public channel by name. */
export async function ensureChannel(workspaceId: string, name: string, kind: "public" | "incident" | "announcements" = "public", topic?: string) {
  const [c] = await db.select().from(s.channel).where(and(eq(s.channel.workspaceId, workspaceId), eq(s.channel.name, name)));
  if (c) return c;
  const [created] = await db.insert(s.channel).values({ workspaceId, name, kind, topic }).onConflictDoNothing().returning();
  return created ?? (await db.select().from(s.channel).where(and(eq(s.channel.workspaceId, workspaceId), eq(s.channel.name, name))))[0]!;
}

/** Post a message from the system (automations, incident timeline, bots). */
export async function postSystemMessage(workspaceId: string, channelName: string, body: string, opts: { urgent?: boolean; authorId?: string | null } = {}) {
  const ch = await ensureChannel(workspaceId, channelName, channelName === "incident-room" ? "incident" : "public");
  const [m] = await db
    .insert(s.message)
    .values({ workspaceId, channelId: ch.id, authorId: opts.authorId ?? null, body, system: !opts.authorId, urgent: opts.urgent ?? false })
    .returning({ id: s.message.id });
  publish(`channel:${ch.id}`, { type: "message", id: m!.id });
  publish(`ws:${workspaceId}`, { type: "chat.unread", channelId: ch.id });
  return { channelId: ch.id, messageId: m!.id };
}
