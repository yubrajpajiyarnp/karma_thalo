import "server-only";
import { and, eq } from "drizzle-orm";
import { db, schema as s } from "./db";

/** @Priya or @priya.karki or @"Priya Karki" → user ids in the workspace. */
export async function resolveMentions(workspaceId: string, text: string) {
  const tokens = [...text.matchAll(/@([\p{L}\p{N}._-]+)/gu)].map((m) => m[1]!.toLowerCase());
  if (!tokens.length) return [];
  const people = await db
    .select({ id: s.user.id, name: s.user.name, email: s.user.email })
    .from(s.membership)
    .innerJoin(s.user, eq(s.user.id, s.membership.userId))
    .where(and(eq(s.membership.workspaceId, workspaceId), eq(s.membership.active, true)));
  return people
    .filter((p) => {
      const first = p.name.split(" ")[0]!.toLowerCase();
      const dotted = p.name.toLowerCase().replace(/\s+/g, ".");
      const local = p.email.split("@")[0]!.toLowerCase();
      return tokens.some((t) => t === first || t === dotted || t === local);
    })
    .map((p) => p.id);
}

/** @here / @channel / @everyone */
export function mentionsEveryone(text: string) {
  return /(^|\s)@(here|channel|everyone)\b/i.test(text);
}
