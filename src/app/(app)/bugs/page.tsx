import type { Metadata } from "next";
import Link from "next/link";
import { Download, Siren } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Chip, SEVERITY } from "@/components/ui/chip";
import { Card, Empty, PageTitle } from "@/components/ui/primitives";
import { timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";
import { BugFilters } from "@/modules/bugs/components/bug-filters";
import { BugPanel } from "@/modules/bugs/components/bug-panel";
import { ReportBugDialog } from "@/modules/bugs/components/report-bug-dialog";
import { SEV_HELP } from "@/modules/bugs/severity";
import { getBug, listBugs, openCriticalBugs, SEVERITIES, STATUS_GROUPS, type Severity, type StatusGroup } from "@/modules/bugs/server/queries";
import { getCalendarFilters } from "@/modules/calendar/server/queries";
import { can } from "@/server/rbac/can";
import { requirePagePermission } from "@/server/session";

export const metadata: Metadata = { title: "Bugs" };

const STATUS_LABEL: Record<string, string> = { open: "Open", in_progress: "In progress", fixed: "Fixed", verified: "Verified", closed: "Won't fix" };

export default async function BugsPage({ searchParams }: PageProps<"/bugs">) {
  const me = await requirePagePermission("bug:view");
  const sp = await searchParams;
  const str = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const severity = (SEVERITIES as readonly string[]).includes(str("severity") ?? "") ? (str("severity") as Severity) : null;
  const group = (str("status") ?? "active") in STATUS_GROUPS ? ((str("status") ?? "active") as StatusGroup) : "active";
  const filters = { severity, group, projectId: str("project") ?? null, q: str("q") ?? null, mine: str("mine") === "1" };
  const [{ bugs, counts }, critical, { projects, people }, selected] = await Promise.all([
    listBugs(me, filters),
    openCriticalBugs(me),
    getCalendarFilters(me),
    str("bug") ? getBug(me, str("bug")!) : Promise.resolve(null),
  ]);
  const href = (patch: Record<string, string | null>) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) if (typeof v === "string") q.set(k, v);
    for (const [k, v] of Object.entries(patch)) {
      if (v === null) q.delete(k);
      else q.set(k, v);
    }
    return `/bugs${q.size ? `?${q}` : ""}`;
  };
  const exportHref = `/api/bugs/export?${new URLSearchParams(Object.entries({ severity, status: group, project: filters.projectId, q: filters.q, mine: filters.mine ? "1" : null }).filter(([, v]) => v) as [string, string][])}`;
  const total = SEVERITIES.reduce((n, sv) => n + counts[sv], 0);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageTitle eyebrow="QA / Bugs">Bugs</PageTitle>
        <div className="flex gap-2">
          <Button variant="secondary" asChild>
            <a href={exportHref} download>
              <Download /> Export CSV
            </a>
          </Button>
          {can(me, "bug:create") && <ReportBugDialog projects={projects} people={people.map((p) => ({ id: p.id, name: p.name }))} defaultProjectId={filters.projectId} />}
        </div>
      </div>
      <p className="-mt-4 text-muted">Every bug across projects, ranked by how much it hurts. Pick a level to filter.</p>

      {critical.length > 0 && (
        <section aria-label="Critical bugs" className="flex flex-col gap-2 rounded-[var(--radius-card)] border-2 border-outline bg-critical p-4 text-on-critical shadow-hard">
          <p className="flex items-center gap-2 font-display text-lg font-bold">
            <Siren className="size-5" /> {critical.length} critical {critical.length === 1 ? "bug is" : "bugs are"} open
          </p>
          <ul className="flex flex-col gap-1">
            {critical.map((c) => (
              <li key={c.id}>
                <Link href={href({ bug: c.id })} scroll={false} className="text-sm font-semibold underline-offset-2 hover:underline">
                  BUG-{c.number} · {c.title}
                  {c.projectName && <span className="font-normal opacity-90"> · {c.projectName}</span>}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <nav aria-label="Filter by severity" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {SEVERITIES.map((sv) => {
          const on = severity === sv;
          return (
            <Link
              key={sv}
              href={href({ severity: on ? null : sv, bug: null })}
              aria-current={on ? "true" : undefined}
              className={cn("card flex flex-col gap-1 p-4 transition-transform hover:-translate-y-0.5", on && "ring-4 ring-accent")}
            >
              <span className="flex items-center justify-between">
                <Chip tone={SEVERITY[sv].tone}>{SEVERITY[sv].label}</Chip>
                <span className="font-display text-3xl font-bold">{counts[sv]}</span>
              </span>
              <span className="text-xs text-muted">{SEV_HELP[sv]}</span>
            </Link>
          );
        })}
        <Link href={href({ severity: null, bug: null })} aria-current={!severity ? "true" : undefined} className={cn("card flex flex-col justify-between gap-1 p-4", !severity && "ring-4 ring-accent")}>
          <span className="font-semibold">All levels</span>
          <span className="font-display text-3xl font-bold">{total}</span>
        </Link>
      </nav>

      <div className={cn("grid gap-6", selected && "lg:grid-cols-[minmax(0,1fr)_420px]")}>
        <Card className="min-w-0 p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <BugFilters projects={projects} groups={Object.entries(STATUS_GROUPS).map(([value, g]) => ({ value, label: g.label }))} />
            <span className="font-mono text-xs text-muted">{bugs.length} shown</span>
          </div>
          {bugs.length === 0 ? (
            <Empty>No bugs match. Nice.</Empty>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead>
                  <tr className="label-mono text-left text-muted">
                    {["ID", "Bug", "Severity", "Priority", "Status", "Project", "Who"].map((h) => (
                      <th key={h} scope="col" className="border-b-2 border-outline px-2 py-2">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {bugs.map((b) => (
                    <tr key={b.id} className={cn("hover:bg-tint", selected?.id === b.id && "bg-tint")}>
                      <td className="border-b border-line px-2 py-2 font-mono text-xs font-semibold">
                        <Link href={href({ bug: b.id })} scroll={false} className="hover:underline">
                          BUG-{b.number}
                        </Link>
                      </td>
                      <td className="border-b border-line px-2 py-2">
                        <Link href={href({ bug: b.id })} scroll={false} className="font-semibold hover:underline">
                          {b.title}
                        </Link>
                        <span className="block text-xs text-muted">
                          {b.environment ? `${b.environment} · ` : ""}
                          {timeAgo(b.createdAt)}
                        </span>
                      </td>
                      <td className="border-b border-line px-2 py-2">
                        <Chip tone={SEVERITY[b.severity].tone}>{SEVERITY[b.severity].label}</Chip>
                      </td>
                      <td className="border-b border-line px-2 py-2 font-mono text-xs">P{b.priority}</td>
                      <td className="border-b border-line px-2 py-2 text-xs">{STATUS_LABEL[b.status]}</td>
                      <td className="border-b border-line px-2 py-2 text-xs">{b.projectName ?? "—"}</td>
                      <td className="border-b border-line px-2 py-2">{b.assigneeName ? <Avatar name={b.assigneeName} src={b.assigneeImage} size="xs" /> : <span className="text-xs text-muted">—</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
        {selected && (
          <BugPanel
            bug={selected}
            people={people.map((p) => ({ id: p.id, name: p.name }))}
            perms={{
              edit: can(me, "bug:edit"),
              status: can(me, "bug:edit") || selected.assigneeId === me.userId,
              severity: can(me, "bug:change_severity") || can(me, "bug:edit"),
              verify: can(me, "test:manage") || can(me, "bug:change_severity"),
              raise: can(me, "incident:raise"),
              comment: can(me, "comment:create"),
            }}
          />
        )}
      </div>
    </div>
  );
}
