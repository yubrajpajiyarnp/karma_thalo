import { timingSafeEqual } from "node:crypto";
import { ensureJobs, runJobsOnce } from "@/server/jobs";

export const dynamic = "force-dynamic";

// Background jobs on hosts that stop the app when idle (cPanel / Passenger). The host's cron calls
//   curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://work.example.com/api/cron
// every minute. It also wakes the app, which restarts the in-process timers.
function authorised(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) return false;
  const given = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? new URL(req.url).searchParams.get("key") ?? "";
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function GET(req: Request) {
  if (!authorised(req)) return Response.json({ ok: false }, { status: 401 });
  const started = Date.now();
  const ran = await runJobsOnce();
  void ensureJobs();
  return Response.json({ ok: true, ran, ms: Date.now() - started });
}
