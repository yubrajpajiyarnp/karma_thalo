import "server-only";
import { z } from "zod";
import { ForbiddenError } from "./rbac/can";

export type ActionResult<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };

/** Wraps a server action body: permission and validation failures come back as messages, not crashes. */
export async function run<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    const data = await fn();
    return { ok: true, data };
  } catch (e) {
    if (e instanceof ForbiddenError) return { ok: false, error: "You don't have permission to do that." };
    if (e instanceof z.ZodError) return { ok: false, error: e.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; ") };
    if (e instanceof UserError) return { ok: false, error: e.message };
    // Next's redirect()/notFound() must propagate.
    if (e && typeof e === "object" && "digest" in e) throw e;
    console.error("[action]", e);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}

export class UserError extends Error {}

/** Tiny in-memory rate limiter (per process). Good enough for invites, bookings and emergency alerts. */
const hits = new Map<string, number[]>();
export function rateLimit(key: string, max: number, windowMs: number) {
  const now = Date.now();
  const arr = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (arr.length >= max) throw new UserError("Too many requests. Please wait a moment and try again.");
  arr.push(now);
  hits.set(key, arr);
}
