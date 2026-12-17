"use server";
import { and, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema as s } from "@/server/db";
import { requirePermission } from "@/server/session";

export async function giveKudos(announcementId: string) {
  const id = z.string().uuid().parse(announcementId);
  const me = await requirePermission("chat:use");
  // workspace_id in the WHERE keeps this inside the caller's tenant.
  await db
    .update(s.announcement)
    .set({ kudos: sql`${s.announcement.kudos} + 1` })
    .where(and(eq(s.announcement.id, id), eq(s.announcement.workspaceId, me.workspaceId)));
  revalidatePath("/");
}
