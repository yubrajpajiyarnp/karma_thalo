import type { Metadata } from "next";
import Link from "next/link";
import { Chip } from "@/components/ui/chip";
import { Card, CardTitle, Empty, PageTitle } from "@/components/ui/primitives";
import { stepLines, timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";
import { getCalendarFilters } from "@/modules/calendar/server/queries";
import { CaseDialog, NewRunDialog } from "@/modules/qa/components/qa-dialogs";
import { listCases, listRuns } from "@/modules/qa/server/queries";
import { can } from "@/server/rbac/can";
import { requirePagePermission } from "@/server/session";

export const metadata: Metadata = { title: "QA & Testing" };

export default async function QaPage({ searchParams }: PageProps<"/qa">) {
  const me = await requirePagePermission("bug:view");
  const sp = await searchParams;
  const projectId = typeof sp.project === "string" ? sp.project : null;
  const tab = sp.tab === "cases" ? "cases" : "runs";
  const manage = can(me, "test:manage");
  const [suites, runs, { projects }] = await Promise.all([listCases(me, projectId), listRuns(me, projectId), getCalendarFilters(me)]);
  const suiteNames = suites.map((s) => s.name);
  const caseCount = suites.reduce((n, s) => n + s.cases.length, 0);
  const q = (patch: Record<string, string | null>) => {
    const p = new URLSearchParams();
    if (projectId) p.set("project", projectId);
    if (tab === "cases") p.set("tab", "cases");
    for (const [k, v] of Object.entries(patch)) {
      if (v === null) p.delete(k);
      else p.set(k, v);
    }
    return `/qa${p.size ? `?${p}` : ""}`;
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageTitle eyebrow="QA / Testing">QA & Testing</PageTitle>
        {manage && (
          <div className="flex gap-2">
            <CaseDialog projects={projects} suites={suiteNames} defaultProjectId={projectId} />
            <NewRunDialog projects={projects} suites={suiteNames} defaultProjectId={projectId} />
          </div>
        )}
      </div>
      <p className="-mt-4 text-muted">Write test cases once, run them before every release. A failed check turns into a bug in one click.</p>

      <div className="flex flex-wrap items-center gap-3">
        <nav aria-label="QA sections" className="flex gap-1 rounded-full border-2 border-outline bg-surface p-1">
          {(
            [
              ["runs", `Runs · ${runs.length}`],
              ["cases", `Test cases · ${caseCount}`],
            ] as const
          ).map(([k, label]) => (
            <Link key={k} href={q({ tab: k === "runs" ? null : k })} aria-current={tab === k ? "page" : undefined} className={cn("rounded-full px-4 py-1.5 text-sm font-semibold", tab === k ? "bg-ink text-white" : "hover:bg-tint")}>
              {label}
            </Link>
          ))}
        </nav>
        <nav aria-label="Project" className="flex flex-wrap gap-1.5 text-sm">
          <Link href={q({ project: null })} className={cn("rounded-full border-2 border-outline px-3 py-1", !projectId ? "bg-marigold text-on-marigold" : "bg-surface")}>
            All projects
          </Link>
          {projects.map((p) => (
            <Link key={p.id} href={q({ project: p.id })} className={cn("rounded-full border-2 border-outline px-3 py-1", projectId === p.id ? "bg-marigold text-on-marigold" : "bg-surface")}>
              {p.name}
            </Link>
          ))}
        </nav>
      </div>

      {tab === "runs" ? (
        <Card>
          <CardTitle>Test runs</CardTitle>
          {runs.length === 0 ? (
            <Empty>No runs yet. {manage ? "Start one before your next release." : ""}</Empty>
          ) : (
            <ul className="flex flex-col">
              {runs.map((r) => {
                const done = r.total - r.counts.untested;
                return (
                  <li key={r.id} className="border-b border-line py-3 last:border-0">
                    <Link href={`/qa/runs/${r.id}`} className="flex flex-wrap items-center gap-3 hover:underline-offset-2">
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold hover:underline">{r.name}</span>
                        <span className="block text-xs text-muted">
                          {[r.projectName, r.environment, r.by && `by ${r.by}`, timeAgo(r.createdAt)].filter(Boolean).join(" · ")}
                        </span>
                      </span>
                      <span className="flex items-center gap-1.5">
                        <Chip tone="success">{r.counts.passed} passed</Chip>
                        {r.counts.failed > 0 && <Chip tone="critical">{r.counts.failed} failed</Chip>}
                        {r.counts.blocked > 0 && <Chip tone="warning">{r.counts.blocked} blocked</Chip>}
                      </span>
                      <span className="w-36">
                        <span className="flex h-2.5 overflow-hidden rounded-full border-[1.5px] border-outline bg-line" aria-label={`${done} of ${r.total} tested`}>
                          <span className="bg-success" style={{ width: `${(r.counts.passed / r.total) * 100}%` }} />
                          <span className="bg-critical" style={{ width: `${(r.counts.failed / r.total) * 100}%` }} />
                          <span className="bg-marigold" style={{ width: `${(r.counts.blocked / r.total) * 100}%` }} />
                        </span>
                        <span className="mt-0.5 block text-right font-mono text-[11px] text-muted">
                          {done}/{r.total} tested
                        </span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      ) : suites.length === 0 ? (
        <Card>
          <Empty>No test cases yet.</Empty>
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {suites.map((s) => (
            <Card key={s.name}>
              <CardTitle action={<span className="font-mono text-xs text-muted">{s.cases.length} cases</span>}>{s.name}</CardTitle>
              <ul className="flex flex-col">
                {s.cases.map((c) => (
                  <li key={c.id} className="flex items-start gap-2 border-b border-line py-2 last:border-0">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{c.title}</p>
                      <p className="text-xs text-muted">
                        {c.projectName ?? "All projects"}
                        {c.steps ? ` · ${stepLines(c.steps).length} steps` : ""}
                      </p>
                    </div>
                    {manage && <CaseDialog projects={projects} suites={suiteNames} existing={c} />}
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
