import { ensureJobs } from "@/server/jobs";
import { subscribe } from "@/server/realtime";
import { authoriseChannels } from "./authorise";

export const dynamic = "force-dynamic";

/** Server-Sent Events stream. ?ch=channel:<id>&ch=board:<id>… Each channel is authorised here. */
export async function GET(req: Request) {
  const allowed = await authoriseChannels(req);
  if (allowed instanceof Response) return allowed;
  void ensureJobs();

  const enc = new TextEncoder();
  // REALTIME=poll: this host holds a server slot per open stream (LiteSpeed / cPanel), so tell
  // the browser to check /api/realtime/poll every 2 s instead.
  if (process.env.REALTIME === "poll") {
    return new Response(enc.encode(`event: poll\ndata: {}\n\n`), { headers: { "content-type": "text/event-stream", "cache-control": "no-cache" } });
  }

  let cleanup: (() => void) | undefined;
  let ping: ReturnType<typeof setInterval> | undefined;
  let end: ReturnType<typeof setTimeout> | undefined;
  const stop = () => {
    cleanup?.();
    clearInterval(ping);
    clearTimeout(end);
  };
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: unknown) => controller.enqueue(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      // retry: reconnect 1.5 s after the stream ends.
      controller.enqueue(enc.encode(`retry: 1500\n\n`));
      send("ready", { channels: allowed });
      // Some proxies hold the first bytes back until a buffer fills; 2 KB of comment pushes it out.
      controller.enqueue(enc.encode(`: ${" ".repeat(2048)}\n\n`));
      cleanup = await subscribe(allowed, (channel, data) => send("message", { channel, data }));
      // A ping every 10 s finds closed connections quickly: some proxies never pass the close on,
      // and the server only learns when a write fails.
      ping = setInterval(() => {
        try {
          controller.enqueue(enc.encode(`: ping\n\n`));
        } catch {
          stop();
        }
      }, 10_000);
      // Streams last 50 s, then the browser reconnects (and refetches what it shows), so a
      // forgotten connection never holds a server slot for long.
      end = setTimeout(() => {
        stop();
        try {
          controller.close();
        } catch {}
      }, 50_000);
      req.signal.addEventListener("abort", () => {
        stop();
        try {
          controller.close();
        } catch {}
      });
    },
    cancel() {
      stop();
    },
  });
  return new Response(stream, {
    // x-accel-buffering: proxies in front of Node (nginx, LiteSpeed on cPanel) pass events through at once.
    headers: { "content-type": "text/event-stream", "cache-control": "no-cache, no-transform", connection: "keep-alive", "x-accel-buffering": "no" },
  });
}
