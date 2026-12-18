import "server-only";
import { sql } from "drizzle-orm";
import { db } from "./db";

// Background jobs (DECISIONS #19). A small in-process scheduler: each job runs on an interval,
// inside a transaction holding a Postgres advisory lock, so with several app instances only one
// runs a given tick. Started lazily by ensureJobs() from server code (layout, SSE route, actions).

type Job = { name: string; everyMs: number; lockId: number; run: () => Promise<void> };

// Kept on globalThis so dev hot reloads don't start duplicate timers; ticks always call the
// latest registered `run`, so edited job code takes effect without a restart.
const g = globalThis as unknown as { __ktJobs2?: { registry: Map<string, Job>; running: Set<string> } };
const state = (g.__ktJobs2 ??= { registry: new Map(), running: new Set() });

export function defineJob(job: Job) {
  state.registry.set(job.name, job);
}

async function tick(name: string) {
  const job = state.registry.get(name);
  if (!job) return;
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

let imported = false;

/** Start every registered job once per process. Safe to call on every request. */
export async function ensureJobs() {
  if (process.env.KT_JOBS === "off" || process.env.NEXT_PHASE === "phase-production-build") return;
  if (!imported) {
    imported = true;
    // Import job modules here so they register themselves.
    await import("@/modules/incidents/server/escalation");
    await import("./reminders");
    await import("./presence");
  }
  const fresh = [...state.registry.values()].filter((j) => !state.running.has(j.name));
  for (const job of fresh) {
    state.running.add(job.name);
    const t = setInterval(() => void tick(job.name), job.everyMs);
    t.unref?.();
  }
  if (fresh.length) console.info(`[jobs] started: ${fresh.map((j) => j.name).join(", ")}`);
}
