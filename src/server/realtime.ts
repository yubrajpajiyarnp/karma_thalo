import "server-only";
import { EventEmitter } from "node:events";
import postgres from "postgres";

// Realtime bus: publish() → Postgres NOTIFY → every app process LISTENs and fans out to its SSE clients.
// Works with several server instances and needs no extra service (DECISIONS #16).

type Msg = { channel: string; data: unknown };
export type BufferedEvent = { ts: number; channel: string; data: unknown };

const g = globalThis as unknown as { ktBus?: EventEmitter; ktListen?: Promise<unknown>; ktPub?: ReturnType<typeof postgres>; ktRecent?: BufferedEvent[] };
// The last 2 minutes of events, for clients that poll (/api/realtime/poll) because their host
// buffers streaming responses. Every process LISTENs, so every process has the full stream.
const recent = (g.ktRecent ??= []);
const KEEP_MS = 120_000;
let lastTs = 0;
const bus = (g.ktBus ??= new EventEmitter().setMaxListeners(0));
const pub = (g.ktPub ??= postgres(process.env.DATABASE_URL!, { max: 2 }));

function ensureListening() {
  g.ktListen ??= postgres(process.env.DATABASE_URL!, { max: 1 }).listen("kt_realtime", (payload) => {
    try {
      const m = JSON.parse(payload) as Msg;
      const ts = Math.max(Date.now(), lastTs + 1); // strictly increasing, so "since" never skips
      lastTs = ts;
      recent.push({ ts, channel: m.channel, data: m.data });
      while (recent.length && recent[0]!.ts < ts - KEEP_MS) recent.shift();
      bus.emit(m.channel, m.data);
    } catch {
      /* ignore malformed */
    }
  });
  return g.ktListen;
}

/** Channels: user:<id>, ws:<id>, channel:<id>, board:<id>, incident:<id>. Keep payloads small (<8 KB). */
export function publish(channel: string, data: unknown) {
  const payload = JSON.stringify({ channel, data });
  if (payload.length > 7900) throw new Error("realtime payload too large; publish an id and refetch");
  void pub`select pg_notify('kt_realtime', ${payload})`.catch((e) => console.error("[realtime] publish failed", e.message));
}

export async function subscribe(channels: string[], onMessage: (channel: string, data: unknown) => void) {
  await ensureListening();
  const handlers = channels.map((c) => {
    const h = (data: unknown) => onMessage(c, data);
    bus.on(c, h);
    return [c, h] as const;
  });
  return () => handlers.forEach(([c, h]) => bus.off(c, h));
}

/** Events after `since` (ms) on the given channels. Starts listening if this process wasn't yet. */
export async function eventsSince(channels: string[], since: number) {
  await ensureListening();
  const want = new Set(channels);
  return { now: lastTs || Date.now(), events: recent.filter((e) => e.ts > since && want.has(e.channel)) };
}
