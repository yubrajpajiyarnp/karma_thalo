"use server";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { run } from "@/server/action";
import { db, schema as s } from "@/server/db";
import { getCurrentMember } from "@/server/session";

const n = s.notification;
function touch() {
  revalidatePath("/", "layout");
}

async function mine(ids: string[]) {
  const me = await getCurrentMember();
  return and(eq(n.userId, me.userId), inArray(n.id, ids.slice(0, 200)));
}

export async function markRead(ids: string[], read = true) {
  return run(async () => {
    await db.update(n).set({ readAt: read ? new Date() : null }).where(await mine(ids));
    touch();
  });
}

export async function archive(ids: string[], archived = true) {
  return run(async () => {
    const now = new Date();
    await db
      .update(n)
      .set(archived ? { archivedAt: now, readAt: now } : { archivedAt: null })
      .where(await mine(ids));
    touch();
  });
}

export async function markAllRead() {
  return run(async () => {
    const me = await getCurrentMember();
    await db
      .update(n)
      .set({ readAt: new Date() })
      .where(and(eq(n.userId, me.userId), eq(n.workspaceId, me.workspaceId), isNull(n.readAt)));
    touch();
  });
}
