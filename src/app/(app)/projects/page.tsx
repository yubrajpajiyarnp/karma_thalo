import type { Metadata } from "next";
import Link from "next/link";
import { LayoutGrid, Rows3 } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Chip, PROJECT_STATE } from "@/components/ui/chip";
import { Empty, PageTitle, Progress } from "@/components/ui/primitives";
import { fmt } from "@/lib/format";
import { formatMoney } from "@/lib/utils";
import { NewProjectDialog } from "@/modules/projects/components/new-project-dialog";
import { listClientsAndPeople, listProjects } from "@/modules/projects/server/queries";
import { can } from "@/server/rbac/can";
import { requirePagePermission } from "@/server/session";

export const metadata: Metadata = { title: "Projects" };

const RANK = { critical: 0, at_risk: 1, on_hold: 2, on_track: 3, done: 4 } as const;

export default async function ProjectsPage({ searchParams }: PageProps<"/projects">) {
  const me = await requirePagePermission("project:view");
  const { view, state } = await searchParams;
  const [all, { clients, people }] = await Promise.all([listProjects(me), listClientsAndPeople(me.workspaceId)]);
  const projects = all.filter((p) => (state === "done" ? p.state === "done" : state === "all" ? true : p.state !== "done")).sort((a, b) => RANK[a.state] - RANK[b.state]);
  const seesValue = can(me, "project:view_value");
  const asTable = view === "table";
  const q = (o: Record<string, string | undefined>) => "?" + new URLSearchParams(Object.entries({ view, state, ...o }).filter(([, v]) => v) as [string, string][]);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageTitle eyebrow={`${all.filter((p) => p.state !== "done").length} running · ${all.filter((p) => p.state === "done").length} done`}>Projects</PageTitle>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-[var(--radius-control)] border-2 border-outline p-0.5">
            {[
              ["Running", undefined],
              ["Done", "done"],
              ["All", "all"],
            ].map(([l, v]) => (
              <Link key={l} href={q({ state: v })} className={`rounded-lg px-3 py-1 text-sm font-semibold ${state === v ? "bg-marigold text-on-marigold" : ""}`}>
                {l}
              </Link>
            ))}
          </div>
          <Link href={q({ view: asTable ? undefined : "table" })} className="inline-flex items-center gap-1.5 rounded-[var(--radius-control)] border-2 border-outline px-3 py-1.5 text-sm font-semibold">
            {asTable ? <LayoutGrid className="size-4" /> : <Rows3 className="size-4" />} {asTable ? "Cards" : "Table"}
          </Link>
          {can(me, "project:create") && <NewProjectDialog clients={clients} people={people} seesValue={seesValue} currency={me.currency} />}
        </div>
      </div>

      {projects.length === 0 ? (
        <Empty>No projects here yet.</Empty>
      ) : asTable ? (
        <div className="card overflow-x-auto p-2">
          <table className="w-full min-w-[900px] border-separate border-spacing-0 text-sm">
            <thead>
              <tr>
                {["Project", "Lead", seesValue && "Value", "Completion", "Current step", "State", "Due"].filter(Boolean).map((h) => (
                  <th key={String(h)} className="label-mono border-b-2 border-outline px-3 py-2 text-left text-muted">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {projects.map((p) => (
                <tr key={p.id} className="hover:bg-tint">
                  <td className="border-b border-line px-3 py-2.5">
                    <Link href={`/projects/${p.id}`} className="font-semibold hover:underline">
                      {p.name}
                    </Link>
                    <p className="text-xs text-muted">{p.clientName ?? "Internal"}</p>
                  </td>
                  <td className="border-b border-line px-3 py-2.5">{p.leadName && <Avatar name={p.leadName} src={p.leadImage} size="sm" />}</td>
                  {seesValue && <td className="border-b border-line px-3 py-2.5 font-mono">{p.valueCents != null ? formatMoney(p.valueCents, p.currency) : "Internal"}</td>}
                  <td className="border-b border-line px-3 py-2.5">
                    <div className="flex items-center gap-2">
                      <Progress value={p.completion} className="w-20" /> <span className="font-mono text-xs">{p.completion}%</span>
                    </div>
                  </td>
                  <td className="border-b border-line px-3 py-2.5">{p.stage ? `${p.stage.name} · ${p.stage.number}/${p.stage.total}` : "—"}</td>
                  <td className="border-b border-line px-3 py-2.5">
                    <Chip tone={PROJECT_STATE[p.state].tone}>{PROJECT_STATE[p.state].label}</Chip>
                  </td>
                  <td className="border-b border-line px-3 py-2.5 font-mono text-xs">{p.dueDate ? fmt.day.format(p.dueDate) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {projects.map((p) => (
            <li key={p.id}>
              <Link href={`/projects/${p.id}`} className={`card flex h-full flex-col gap-3 p-5 transition-transform hover:-translate-y-0.5 ${p.state === "critical" ? "border-critical" : ""}`}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-display text-xl leading-tight font-bold">{p.name}</p>
                    <p className="text-sm text-muted">{p.clientName ?? "Internal"}</p>
                  </div>
                  <Chip tone={PROJECT_STATE[p.state].tone}>{PROJECT_STATE[p.state].label}</Chip>
                </div>
                {seesValue && <p className="font-display text-2xl font-bold text-accent">{p.valueCents != null ? formatMoney(p.valueCents, p.currency) : "Internal"}</p>}
                <div className="flex items-center gap-2">
                  <Progress value={p.completion} /> <span className="font-mono text-xs font-semibold">{p.completion}%</span>
                </div>
                {p.stage && (
                  <div className="flex items-center gap-2 rounded-xl bg-tint px-3 py-2 text-sm">
                    {p.stage.ownerName && <Avatar name={p.stage.ownerName} src={p.stage.ownerImage} size="xs" />}
                    <span className="font-semibold">{p.stage.name}</span>
                    <span className="ml-auto font-mono text-[10px] text-muted">
                      STEP {p.stage.number}/{p.stage.total}
                    </span>
                  </div>
                )}
                <div className="mt-auto flex items-center justify-between text-xs text-muted">
                  <span className="flex items-center gap-1.5">{p.leadName && <Avatar name={p.leadName} src={p.leadImage} size="xs" />} {p.leadName}</span>
                  <span className="font-mono">{p.dueDate ? `DUE ${fmt.day.format(p.dueDate).toUpperCase()}` : ""}</span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
