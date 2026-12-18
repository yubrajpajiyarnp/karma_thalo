import type { Metadata } from "next";
import Link from "next/link";
import { LineChart, Mail, Phone, UserPlus } from "lucide-react";
import { Avatar, PRESENCE } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { PageTitle } from "@/components/ui/primitives";
import { PersonActions } from "@/modules/people/components/person-actions";
import { listPeople, listRolesAndTeams } from "@/modules/people/server/queries";
import { can } from "@/server/rbac/can";
import { requirePagePermission } from "@/server/session";

export const metadata: Metadata = { title: "People" };

export default async function PeoplePage({ searchParams }: PageProps<"/people">) {
  const me = await requirePagePermission("people:view");
  const { show } = await searchParams;
  const canManage = can(me, "people:manage");
  const seesRecords = can(me, "report:view");
  const [people, { roles }] = await Promise.all([listPeople(me, { includeInactive: canManage && show === "all" }), listRolesAndTeams(me.workspaceId)]);
  const active = people.filter((p) => p.active);
  const maxLoad = Math.max(8, ...people.map((p) => p.openTasks));

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageTitle eyebrow={`${active.length} people`}>People</PageTitle>
        <div className="flex gap-2">
          {canManage && (
            <Button asChild variant="ghost" size="sm">
              <Link href={show === "all" ? "/people" : "/people?show=all"}>{show === "all" ? "Hide deactivated" : "Show deactivated"}</Link>
            </Button>
          )}
          {can(me, "people:invite") && (
            <Button asChild>
              <Link href="/settings/people">
                <UserPlus /> Invite people
              </Link>
            </Button>
          )}
        </div>
      </div>
      <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
        {people.map((p) => (
          <li key={p.id} className={`card flex flex-col gap-4 p-5 ${p.active ? "" : "opacity-60"}`}>
            <div className="flex items-center gap-4">
              <Avatar name={p.name} src={p.image} size="lg" presence={p.active ? p.presence : undefined} />
              <div className="min-w-0">
                <p className="font-display text-lg leading-tight font-bold">{p.name}</p>
                <p className="text-sm text-muted">{p.title ?? "—"}</p>
                <div className="mt-1 flex flex-wrap gap-1">
                  <Chip tone="tint">{p.roleName}</Chip>
                  {p.teams.map((t) => (
                    <Chip key={t}>{t}</Chip>
                  ))}
                  {!p.active && <Chip tone="muted">Deactivated</Chip>}
                </div>
              </div>
            </div>
            <div>
              <div className="mb-1 flex justify-between font-mono text-[11px] font-semibold text-muted uppercase">
                <span>Workload</span>
                <span>{p.openTasks} open tasks</span>
              </div>
              <div className="h-2.5 overflow-hidden rounded-full border-[1.5px] border-outline">
                <div className={`h-full ${p.openTasks > 10 ? "bg-critical" : "bg-accent"}`} style={{ width: `${Math.min(100, (p.openTasks / maxLoad) * 100)}%` }} />
              </div>
            </div>
            {p.skills.length > 0 && <p className="text-xs text-muted">{p.skills.join(" · ")}</p>}
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
              <a href={`mailto:${p.email}`} className="inline-flex items-center gap-1 hover:underline">
                <Mail className="size-3.5" /> Email
              </a>
              {p.phone && (
                <a href={`tel:${p.phone.replace(/\s/g, "")}`} className="inline-flex items-center gap-1 hover:underline">
                  <Phone className="size-3.5" /> Call
                </a>
              )}
              {(seesRecords || p.id === me.userId) && (
                <Link href={`/reports/people/${p.id}`} className="inline-flex items-center gap-1 hover:underline">
                  <LineChart className="size-3.5" /> Track record
                </Link>
              )}
              <span className="font-mono text-xs text-muted">
                {p.timezone} · {p.workingHours.start}–{p.workingHours.end} · {PRESENCE[p.presence].label}
              </span>
            </div>
            {(canManage || can(me, "role:manage")) && p.id !== me.userId && (
              <div className="mt-auto border-t border-line pt-3">
                <PersonActions
                  person={{ id: p.id, name: p.name, roleId: p.roleId, active: p.active }}
                  roles={roles.filter((r) => me.roleKey === "owner" || r.key !== "owner")}
                  people={active.map((a) => ({ id: a.id, name: a.name }))}
                  canRole={can(me, "role:manage")}
                  canManage={canManage}
                />
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
