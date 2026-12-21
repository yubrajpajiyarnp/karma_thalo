import { ensureJobs } from "@/server/jobs";
import { eventsSince } from "@/server/realtime";
import { authoriseChannels } from "../authorise";

export const dynamic = "force-dynamic";

/**
 * Polling fallback for the event stream: ?ch=…&since=<ms>. Used by the browser only when the
 * stream doesn't get through (a host that buffers responses). since=0 returns just the cursor.
 */
export async function GET(req: Request) {
  const allowed = await authoriseChannels(req);
  if (allowed instanceof Response) return allowed;
  void ensureJobs();
  const since = Number(new URL(req.url).searchParams.get("since") || 0);
  const { now, events } = await eventsSince(allowed, since);
  return Response.json({ now, events: since ? events : [] }, { headers: { "cache-control": "no-store" } });
}
