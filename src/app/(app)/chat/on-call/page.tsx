import type { Metadata } from "next";
import { eq } from "drizzle-orm";
import { Avatar } from "@/components/ui/avatar";
import { Card, CardTitle, Empty } from "@/components/ui/primitives";
import { fmt, timeAgo } from "@/lib/format";
import { listStaff } from "@/modules/calendar/server/queries";
import { AddShiftForm, DeleteShift, EscalationSetting } from "@/modules/incidents/components/on-call";
import { listIncidents, listOnCall, onCallNow } from "@/modules/incidents/server/queries";
import { db, schema as s } from "@/server/db";
import { escalationLive } from "@/server/notifier";
import { can } from "@/server/rbac/can";
import { requirePagePermission } from "@/server/session";

export const metadata: Metadata = { title: "On-call rota" };

export default async function OnCallPage() {
  const me = await requirePagePermission("chat:use");
  const now = new Date();
  const [current, shifts, people, [ws], incidents] = await Promise.all([
    onCallNow(me.workspaceId, now),
    listOnCall(me.workspaceId, now),
    listStaff(me.workspaceId),
    db.select({ settings: s.workspace.settings }).from(s.workspace).where(eq(s.workspace.id, me.workspaceId)),
    listIncidents(me),
  ]);
  const manage = can(me, "incident:settings");
  const mins = ws?.settings.ackEscalationMinutes ?? 2;

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6">
      <h1 className="headline mb-1 text-3xl">On-call rota</h1>
      <p className="mb-6 max-w-2xl text-muted">
        Whoever is on call leads new emergencies. Anyone who doesn&apos;t tap &quot;I&apos;ve seen this&quot; within {mins} minutes gets an SMS, then a phone call {mins} minutes later.
        {!escalationLive && " SMS and calls are logged only until Twilio keys are added."}
      </p>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardTitle>On call now</CardTitle>
          {current ? (
            <div className="flex items-center gap-3">
              <Avatar name={current.name} src={current.image} size="md" />
              <p className="font-display text-xl font-bold">{current.name}</p>
            </div>
          ) : (
            <p className="text-muted">Nobody is on call right now. New emergencies are led by whoever raises them.</p>
          )}
          <h3 className="label-mono mt-6 mb-2 text-muted">Upcoming shifts</h3>
          {shifts.length ? (
            <ul className="divide-y divide-line">
              {shifts.map((sh) => (
                <li key={sh.id} className="flex items-center gap-3 py-2">
                  <Avatar name={sh.name} src={sh.image} size="xs" />
                  <span className="flex-1 font-medium">{sh.name}</span>
                  <span className="font-mono text-xs text-muted">
                    {fmt.dayTime.format(sh.startsAt)} → {fmt.dayTime.format(sh.endsAt)}
                  </span>
                  {manage && <DeleteShift id={sh.id} />}
                </li>
              ))}
            </ul>
          ) : (
            <Empty>No shifts planned.</Empty>
          )}
        </Card>
        <div className="flex flex-col gap-6">
          {manage && (
            <Card>
              <CardTitle>Add a shift</CardTitle>
              <AddShiftForm people={people.map((p) => ({ id: p.id, name: p.name }))} />
            </Card>
          )}
          {manage && (
            <Card>
              <CardTitle>Escalation</CardTitle>
              <EscalationSetting minutes={mins} />
            </Card>
          )}
          <Card>
            <CardTitle>Past emergencies</CardTitle>
            {incidents.length ? (
              <ul className="divide-y divide-line">
                {incidents.map(({ i, leadName }) => (
                  <li key={i.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                    <span className="font-mono text-xs font-semibold uppercase">{i.severity}</span>
                    <span className="min-w-0 flex-1 truncate font-medium">{i.title}</span>
                    <span className="text-xs text-muted">
                      {i.status} · {leadName ?? "—"} · {timeAgo(i.startedAt)}
                      {i.resolvedAt && ` · ${Math.round((i.resolvedAt.getTime() - i.startedAt.getTime()) / 60_000)} min`}
                    </span>
                    {i.postmortemDocId && (
                      <a href={`/docs/${i.postmortemDocId}`} className="text-xs font-semibold text-accent hover:underline">
                        Post-mortem
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <Empty>None yet. Long may it last.</Empty>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
