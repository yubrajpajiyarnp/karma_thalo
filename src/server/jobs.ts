import "server-only";
import { sql } from "drizzle-orm";
import { db } from "./db";

// Background jobs (DECISIONS #19). A small in-process scheduler: each job runs on an interval,
// inside a transaction holding a Postgres advisory lock, so with several app instances only one
// runs a given tick. Started lazily by ensureJobs() from server code (layout, SSE route, actions).

type Job = { name: string; everyMs: number; lockId: number; run: () => Promise<void> };

const jobs: Job[] = [];
const g = globalThis as unknown as { __ktJobs?: { started: boolean; timers: ReturnType<typeof setInterval>[] } };

export function defineJob(job: Job) {
  if (!jobs.some((j) => j.name === job.name)) jobs.push(job);
}

async function tick(job: Job) {
  try {
    await db.transaction(async (tx) => {
      const [row] = (await tx.execute(sql`select pg_try_advisory_xact_lock(${job.lockId}) as ok`)) as unknown as { ok: boolean }[];
      if (!row?.ok) return;
      await job.run();
    });
  } catch (err) {
    console.error(`[jobs] ${job.name} failed:`, (err as Error).message);
  }
}

/** Start every registered job once per process. Safe to call on every request. */
export async function ensureJobs() {
  if (process.env.KT_JOBS === "off" || process.env.NEXT_PHASE === "phase-production-build") return;
  g.__ktJobs ??= { started: false, timers: [] };
  if (g.__ktJobs.started) return;
  g.__ktJobs.started = true;
  // Import job modules here so they register themselves.
  await import("@/modules/incidents/server/escalation");
  for (const job of jobs) {
    const t = setInterval(() => void tick(job), job.everyMs);
    t.unref?.();
    g.__ktJobs.timers.push(t);
  }
  console.info(`[jobs] started: ${jobs.map((j) => j.name).join(", ")}`);
}
