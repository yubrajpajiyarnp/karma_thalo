import { markRead } from "@/modules/chat/server/actions";

export const dynamic = "force-dynamic";

/** Mark a channel read: POST {channelId}. A route so it never queues behind a server action. */
export async function POST(req: Request) {
  const { channelId } = (await req.json().catch(() => ({}))) as { channelId?: string };
  if (!channelId) return Response.json({ ok: false }, { status: 400 });
  const r = await markRead(channelId);
  return Response.json(r, { status: r.ok ? 200 : 403 });
}
