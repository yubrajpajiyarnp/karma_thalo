import { and, eq } from "drizzle-orm";
import { db, schema as s } from "@/server/db";
import { ensureJobs } from "@/server/jobs";
import { subscribe } from "@/server/realtime";
import { getSession } from "@/server/session";

export const dynamic = "force-dynamic";

/** Server-Sent Events stream. ?ch=channel:<id>&ch=board:<id>… Each channel is authorised here. */
export async function GET(req: Request) {
  const session = await getSession();
  if (!session) return new Response("Unauthorized", { status: 401 });
  void ensureJobs();
  const userId = session.user.id;
  const [m] = await db
    .select({ workspaceId: s.membership.workspaceId })
    .from(s.membership)
    .where(and(eq(s.membership.userId, userId), eq(s.membership.active, true)))
    .limit(1);
  if (!m) return new Response("Forbidden", { status: 403 });

  const requested = new URL(req.url).searchParams.getAll("ch");
  const allowed = [`user:${userId}`, `ws:${m.workspaceId}`];
  for (const ch of requested) {
    const [kind, id] = ch.split(":");
    if (!id) continue;
    if (kind === "channel") {
      const [cm] = await db
        .select({ ws: s.channel.workspaceId, isPrivate: s.channel.isPrivate })
        .from(s.channel)
        .where(eq(s.channel.id, id))
        .limit(1);
      if (!cm || cm.ws !== m.workspaceId) continue;
      if (cm.isPrivate) {
        const [mem] = await db
          .select({ u: s.channelMember.userId })
          .from(s.channelMember)
          .where(and(eq(s.channelMember.channelId, id), eq(s.channelMember.userId, userId)))
          .limit(1);
        if (!mem) continue;
      }
      allowed.push(ch);
    } else if (kind === "board") {
      const [b] = await db.select({ ws: s.whiteboard.workspaceId }).from(s.whiteboard).where(eq(s.whiteboard.id, id)).limit(1);
      if (b?.ws === m.workspaceId) allowed.push(ch);
    } else if (kind === "doc") {
      const [d] = await db.select({ ws: s.doc.workspaceId }).from(s.doc).where(eq(s.doc.id, id)).limit(1);
      if (d?.ws === m.workspaceId) allowed.push(ch);
    } else if (kind === "incident") {
      const [i] = await db.select({ ws: s.incident.workspaceId }).from(s.incident).where(eq(s.incident.id, id)).limit(1);
      if (i?.ws === m.workspaceId) allowed.push(ch);
    }
  }

  const enc = new TextEncoder();
  let cleanup: (() => void) | undefined;
  let ping: ReturnType<typeof setInterval> | undefined;
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: unknown) => controller.enqueue(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      send("ready", { channels: allowed });
      cleanup = await subscribe(allowed, (channel, data) => send("message", { channel, data }));
      ping = setInterval(() => controller.enqueue(enc.encode(`: ping\n\n`)), 25_000);
      req.signal.addEventListener("abort", () => {
        cleanup?.();
        clearInterval(ping);
        try {
          controller.close();
        } catch {}
      });
    },
    cancel() {
      cleanup?.();
      clearInterval(ping);
    },
  });
  return new Response(stream, {
    headers: { "content-type": "text/event-stream", "cache-control": "no-cache, no-transform", connection: "keep-alive" },
  });
}
