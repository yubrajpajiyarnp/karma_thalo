"use server";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ACTIONS, TRIGGERS } from "@/lib/catalog";
import { run, UserError } from "@/server/action";
import { logActivity } from "@/server/activity";
import { db, schema as s } from "@/server/db";
import { requirePermission } from "@/server/session";

const Rule = z.object({
  name: z.string().trim().min(2, "Give the automation a name.").max(120),
  trigger: z.enum(TRIGGERS.map((t) => t.value) as [string, ...string[]]),
  conditions: z.array(z.object({ field: z.string().max(40), op: z.enum(["eq", "neq"]), value: z.string().trim().min(1).max(80) })).max(5),
  actions: z
    .array(z.object({ type: z.enum(ACTIONS.map((a) => a.value) as [string, ...string[]]), params: z.record(z.string(), z.string().max(80)) }))
    .min(1, "Add at least one “then” step.")
    .max(5),
});

function check(r: z.infer<typeof Rule>) {
  const t = TRIGGERS.find((x) => x.value === r.trigger)!;
  for (const c of r.conditions) if (!t.fields.some((f) => f.key === c.field)) throw new UserError(`“${c.field}” isn't available for this trigger.`);
  for (const a of r.actions) {
    const spec = ACTIONS.find((x) => x.value === a.type)!;
    if (spec.param && !a.params[spec.param.key]?.trim()) throw new UserError(`“${spec.label}” needs a ${spec.param.label.toLowerCase()}.`);
  }
}

export async function saveAutomation(input: z.input<typeof Rule> & { id?: string }) {
  return run(async () => {
    const me = await requirePermission("workspace:manage");
    const r = Rule.parse(input);
    check(r);
    if (input.id) {
      const [row] = await db
        .update(s.automation)
        .set({ name: r.name, trigger: r.trigger, conditions: r.conditions, actions: r.actions })
        .where(and(eq(s.automation.id, input.id), eq(s.automation.workspaceId, me.workspaceId)))
        .returning({ id: s.automation.id });
      if (!row) throw new UserError("That automation no longer exists.");
      await logActivity({ workspaceId: me.workspaceId, actorId: me.userId, entityType: "automation", entityId: row.id, action: "automation.updated", after: r });
    } else {
      const [row] = await db.insert(s.automation).values({ workspaceId: me.workspaceId, ...r, createdBy: me.userId }).returning({ id: s.automation.id });
      await logActivity({ workspaceId: me.workspaceId, actorId: me.userId, entityType: "automation", entityId: row!.id, action: "automation.created", after: r });
    }
    revalidatePath("/settings/automations");
  });
}

export async function setAutomationEnabled(id: string, enabled: boolean) {
  return run(async () => {
    const me = await requirePermission("workspace:manage");
    await db.update(s.automation).set({ enabled }).where(and(eq(s.automation.id, id), eq(s.automation.workspaceId, me.workspaceId)));
    await logActivity({ workspaceId: me.workspaceId, actorId: me.userId, entityType: "automation", entityId: id, action: enabled ? "automation.enabled" : "automation.disabled" });
    revalidatePath("/settings/automations");
  });
}

export async function deleteAutomation(id: string) {
  return run(async () => {
    const me = await requirePermission("workspace:manage");
    const [row] = await db.delete(s.automation).where(and(eq(s.automation.id, id), eq(s.automation.workspaceId, me.workspaceId))).returning({ name: s.automation.name });
    if (row) await logActivity({ workspaceId: me.workspaceId, actorId: me.userId, entityType: "automation", entityId: id, action: "automation.deleted", before: { name: row.name } });
    revalidatePath("/settings/automations");
  });
}
