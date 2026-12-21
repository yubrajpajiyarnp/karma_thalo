import { getMessages, getMessagesAfter, getThread, loadChannel } from "@/modules/chat/server/queries";
import { ForbiddenError } from "@/server/rbac/can";
import { getCurrentMember, getSession } from "@/server/session";

export const dynamic = "force-dynamic";

// Live chat reads: ?channel=<id>[&after=<ISO time>][&thread=<message id>]. A GET route rather
// than a server action, because Next runs server actions one at a time per tab and a chat that
// refetches would block sending.
export async function GET(req: Request) {
  if (!(await getSession())) return new Response("Unauthorized", { status: 401 });
  const me = await getCurrentMember();
  if (!me.permissions.has("chat:use")) return new Response("Forbidden", { status: 403 });
  const q = new URL(req.url).searchParams;
  const channel = await loadChannel(me, q.get("channel") ?? "").catch((e) => {
    if (e instanceof ForbiddenError) return null;
    throw e;
  });
  if (!channel) return new Response("Not found", { status: 404 });

  const after = q.get("after");
  const threadId = q.get("thread");
  const afterDate = after ? new Date(after) : null;
  const [messages, thread] = await Promise.all([
    afterDate && !Number.isNaN(afterDate.getTime()) ? getMessagesAfter(me, channel.id, afterDate) : getMessages(me, channel.id),
    threadId ? getThread(me, channel.id, threadId) : Promise.resolve(null),
  ]);
  return Response.json({ messages, thread, partial: !!afterDate }, { headers: { "cache-control": "no-store" } });
}
