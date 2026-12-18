import type { Metadata } from "next";
import { asc, desc, eq } from "drizzle-orm";
import { Empty, PageTitle } from "@/components/ui/primitives";
import { timeAgo } from "@/lib/format";
import { AutomationCard, AutomationDialog, type AutomationRow } from "@/modules/settings/components/automation-builder";
import { db, schema as s } from "@/server/db";
import { requirePagePermission } from "@/server/session";

export const metadata: Metadata = { title: "Automations" };

export default async function AutomationsPage() {
  const me = await requirePagePermission("workspace:manage");
  const [rows, roles] = await Promise.all([
    db.select().from(s.automation).where(eq(s.automation.workspaceId, me.workspaceId)).orderBy(desc(s.automation.createdAt)),
    db.select({ key: s.role.key, name: s.role.name }).from(s.role).where(eq(s.role.workspaceId, me.workspaceId)).orderBy(asc(s.role.name)),
  ]);
  const rules: AutomationRow[] = rows.map((r) => ({ id: r.id, name: r.name, trigger: r.trigger, conditions: r.conditions, actions: r.actions, enabled: r.enabled, runCount: r.runCount, lastRun: r.lastRunAt ? timeAgo(r.lastRunAt) : null }));
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageTitle eyebrow="Settings">Automations</PageTitle>
        <AutomationDialog roles={roles} />
      </div>
      <p className="-mt-4 max-w-2xl text-muted">Small rules that save someone a message. When something happens and it matches, the right people hear about it.</p>
      {rules.length === 0 ? (
        <Empty>No automations yet.</Empty>
      ) : (
        <ul className="grid gap-4 lg:grid-cols-2">
          {rules.map((r) => (
            <AutomationCard key={r.id} rule={r} roles={roles} />
          ))}
        </ul>
      )}
    </div>
  );
}
