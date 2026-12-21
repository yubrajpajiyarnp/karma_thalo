// Board columns (task statuses) every workspace needs. No "server-only" import so scripts can use it.
import { eq, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as s from "./db/schema";

export const DEFAULT_STATUSES = [
  { name: "To do", order: 0 },
  { name: "In progress", order: 1 },
  { name: "In review", order: 2 },
  { name: "Done", order: 3, isDone: true },
] as const;

type Db = PostgresJsDatabase<typeof s>;
const ready = new Set<string>();

/**
 * Makes sure the workspace has board columns. Workspaces made by `create-owner` before this
 * existed had none, so the board was empty and no task could be created. Cheap after the first call.
 */
export async function ensureStatuses(db: Db, workspaceId: string) {
  if (ready.has(workspaceId)) return;
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"statuses:" + workspaceId}))`);
    const [any] = await tx.select({ id: s.status.id }).from(s.status).where(eq(s.status.workspaceId, workspaceId)).limit(1);
    if (!any) await tx.insert(s.status).values(DEFAULT_STATUSES.map((st) => ({ workspaceId, ...st })));
  });
  ready.add(workspaceId);
}
