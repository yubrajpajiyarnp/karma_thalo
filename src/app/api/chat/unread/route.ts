import { unreadByChannel } from "@/modules/chat/server/queries";
import { getCurrentMember, getSession } from "@/server/session";

export const dynamic = "force-dynamic";

/** Unread counts per channel for the live chat sidebar and the nav badge. */
export async function GET() {
  if (!(await getSession())) return new Response("Unauthorized", { status: 401 });
  const me = await getCurrentMember();
  if (!me.permissions.has("chat:use")) return Response.json({ channels: {}, total: 0 });
  const channels = await unreadByChannel(me);
  const total = Object.values(channels).reduce((n, c) => n + c.unread, 0);
  return Response.json({ channels, total }, { headers: { "cache-control": "no-store" } });
}
