"use server";
import { and, eq, isNull, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { CURRENCY_CODES } from "@/lib/currency";
import { run } from "@/server/action";
import { logActivity } from "@/server/activity";
import { db, schema as s } from "@/server/db";
import { requirePermission } from "@/server/session";

/**
 * Sets the workspace's currency (the default for new projects and what totals are shown in).
 * With `applyToProjects`, existing projects are switched too: the numbers stay, only the
 * currency label changes (no exchange rate is applied).
 */
export async function setWorkspaceCurrency(currency: string, applyToProjects: boolean) {
  return run(async () => {
    const me = await requirePermission("workspace:manage");
    const code = z.enum(CURRENCY_CODES).parse(currency);
    const [w] = await db.select({ settings: s.workspace.settings }).from(s.workspace).where(eq(s.workspace.id, me.workspaceId));
    await db.update(s.workspace).set({ settings: { ...w!.settings, currency: code } }).where(eq(s.workspace.id, me.workspaceId));
    let moved = 0;
    if (applyToProjects) {
      const rows = await db
        .update(s.project)
        .set({ currency: code })
        .where(and(eq(s.project.workspaceId, me.workspaceId), ne(s.project.currency, code), isNull(s.project.deletedAt)))
        .returning({ id: s.project.id });
      moved = rows.length;
    }
    await logActivity({ workspaceId: me.workspaceId, actorId: me.userId, entityType: "workspace", entityId: me.workspaceId, action: "workspace.currency", before: { currency: me.currency }, after: { currency: code, projectsSwitched: moved } });
    revalidatePath("/", "layout");
    return { moved };
  });
}
