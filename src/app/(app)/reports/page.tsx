import type { Metadata } from "next";
import Link from "next/link";
import { Download } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { LEAD_STATUS, PROJECT_STATE } from "@/components/ui/chip";
import { Card, CardTitle, Empty, PageTitle } from "@/components/ui/primitives";
import { formatMoney } from "@/lib/utils";
import { WeekChart } from "@/modules/reports/components/charts";
import { HBars } from "@/modules/reports/components/hbars";
import { getReports, RANGES, type Range } from "@/modules/reports/server/queries";
import { requirePagePermission } from "@/server/session";

export const metadata: Metadata = { title: "Reports" };

const hours = (m: number) => `${Math.round((m / 60) * 10) / 10}h`;
const SEV_LABEL = { critical: "Critical", high: "High", medium: "Medium", low: "Low" } as const;

function Csv({ report, weeks }: { report: string; weeks: number }) {
  return (
    <a href={`/api/reports/export?report=${report}&weeks=${weeks}`} className="inline-flex items-center gap-1 text-xs font-semibold text-muted hover:text-text" download>
      <Download className="size-3.5" /> CSV
    </a>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="card p-4">
      <p className="font-mono text-[11px] tracking-wider text-muted uppercase">{label}</p>
      <p className="font-display text-3xl font-bold">{value}</p>
      {sub && <p className="text-xs text-muted">{sub}</p>}
    </div>
  );
}

export default async function ReportsPage({ searchParams }: PageProps<"/reports">) {
  const me = await requirePagePermission("report:view");
  const sp = await searchParams;
  const weeks = (RANGES as readonly number[]).includes(Number(sp.weeks)) ? (Number(sp.weeks) as Range) : 8;
  const r = await getReports(me, weeks, typeof sp.project === "string" ? sp.project : null);
  const iso = r.weeks.map((w) => w.toISOString());
  const totalDone = r.throughput.reduce((a, b) => a + b, 0);
  const totalMinutes = r.timeRows.reduce((a, b) => a + b.minutes, 0);
  const bugMax = Math.max(1, ...(r.bugsBySeverity ?? []).flatMap((b) => b.weeks));
  const overdue = r.workload.reduce((a, p) => a + p.overdue, 0);
  const q = (extra: Record<string, string | number>) => "?" + new URLSearchParams(Object.entries({ weeks, ...(r.burndown ? { project: r.burndown.project.id } : {}), ...extra }).map(([k, v]) => [k, String(v)])).toString();

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageTitle eyebrow="Reports">How the studio is doing</PageTitle>
        <nav aria-label="Time range" className="flex gap-1 rounded-full border-2 border-outline bg-surface p-1">
          {RANGES.map((w) => (
            <Link
              key={w}
              href={q({ weeks: w })}
              aria-current={w === weeks ? "page" : undefined}
              className={`rounded-full px-3 py-1 text-sm font-semibold ${w === weeks ? "bg-ink text-white dark:bg-marigold dark:text-ink" : "text-muted hover:text-text"}`}
            >
              {w} weeks
            </Link>
          ))}
        </nav>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Tasks finished" value={String(totalDone)} sub={`in the last ${weeks} weeks`} />
        <Stat label="Median cycle time" value={r.medianCycle === null ? "—" : `${Math.round(r.medianCycle * 10) / 10} d`} sub="created → done" />
        <Stat label="Overdue now" value={String(overdue)} sub="open tasks past due" />
        <Stat label="Time logged" value={hours(totalMinutes)} sub={`in the last ${weeks} weeks`} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <div className="flex items-center justify-between">
            <CardTitle>Throughput</CardTitle>
            <Csv report="throughput" weeks={weeks} />
          </div>
          <p className="-mt-2 mb-4 text-sm text-muted">Tasks finished each week.</p>
          <WeekChart weeks={iso} values={r.throughput} label="Tasks finished per week" unit="tasks" />
        </Card>
        <Card>
          <CardTitle>Cycle time</CardTitle>
          <p className="-mt-2 mb-4 text-sm text-muted">Median days from created to done, by the week work finished.</p>
          <WeekChart weeks={iso} values={r.cycleDays} label="Median cycle time per week" unit="days" variant="line" format="decimal" />
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <div className="flex items-center justify-between">
            <CardTitle>Workload</CardTitle>
            <Csv report="workload" weeks={weeks} />
          </div>
          {r.workload.length === 0 ? (
            <Empty>No assigned work.</Empty>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-muted">
                  <th className="pb-2 font-semibold">Person</th>
                  <th className="pb-2 text-right font-semibold">Open</th>
                  <th className="pb-2 text-right font-semibold">Overdue</th>
                  <th className="pb-2 text-right font-semibold">Finished</th>
                </tr>
              </thead>
              <tbody>
                {r.workload.map((p) => (
                  <tr key={p.id} className="border-t border-line">
                    <td className="py-1.5">
                      <Link href={`/reports/people/${p.id}`} className="flex items-center gap-2 font-semibold hover:underline">
                        <Avatar name={p.name} src={p.image} size="sm" /> {p.name}
                      </Link>
                    </td>
                    <td className="text-right font-mono">{p.open}</td>
                    <td className={`text-right font-mono ${p.overdue ? "font-bold text-critical-text" : ""}`}>{p.overdue}</td>
                    <td className="text-right font-mono">{p.finished}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="mt-2 text-xs text-muted">Pick a name to open their track record.</p>
        </Card>
        <Card>
          <div className="flex items-center justify-between">
            <CardTitle>Time logged</CardTitle>
            <Csv report="time" weeks={weeks} />
          </div>
          {r.timeRows.length === 0 ? (
            <Empty>No time logged in this range.</Empty>
          ) : (
            <div className="flex flex-col gap-5">
              <div>
                <p className="mb-2 text-xs font-semibold text-muted">By client</p>
                <HBars rows={r.timeByClient.map((c) => ({ label: c.client, value: c.minutes }))} unit="logged" format={hours} />
              </div>
              <div>
                <p className="mb-2 text-xs font-semibold text-muted">By project</p>
                <HBars rows={r.timeRows.map((t) => ({ label: t.project, sub: t.client, value: t.minutes }))} unit="logged" format={hours} />
              </div>
            </div>
          )}
        </Card>
      </div>

      {r.burndown && (
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle>Burndown · {r.burndown.project.name}</CardTitle>
            <nav aria-label="Burndown project" className="flex flex-wrap gap-1.5">
              {r.projects.map((p) => (
                <Link
                  key={p.id}
                  href={q({ project: p.id })}
                  aria-current={p.id === r.burndown!.project.id ? "true" : undefined}
                  className={`rounded-full border-2 px-2.5 py-0.5 text-xs font-semibold ${p.id === r.burndown!.project.id ? "border-outline bg-marigold text-on-marigold" : "border-line text-muted hover:text-text"}`}
                >
                  {p.name}
                </Link>
              ))}
            </nav>
          </div>
          <p className="-mt-2 mb-4 text-sm text-muted">Open tasks at the end of each week.</p>
          <WeekChart weeks={iso} values={r.burndown.open} label={`Open tasks on ${r.burndown.project.name}`} unit="open tasks" variant="line" />
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        {r.valueByState && (
          <Card>
            <div className="flex items-center justify-between">
              <CardTitle>Project value by state</CardTitle>
              <Csv report="value" weeks={weeks} />
            </div>
            <HBars
              rows={r.valueByState.map((v) => ({ label: PROJECT_STATE[v.state].label, sub: `${v.projects} ${v.projects === 1 ? "project" : "projects"}`, value: v.cents }))}
              unit="value"
              format={(c) => formatMoney(c, r.currency, true)}
            />
            {r.otherCurrencyProjects > 0 && (
              <p className="mt-2 text-xs text-muted">
                In {r.currency} only; {r.otherCurrencyProjects} {r.otherCurrencyProjects === 1 ? "project is" : "projects are"} priced in another currency.
              </p>
            )}
          </Card>
        )}
        {r.leadPipeline && (
          <Card>
            <div className="flex items-center justify-between">
              <CardTitle>Lead pipeline</CardTitle>
              <Csv report="leads" weeks={weeks} />
            </div>
            <HBars rows={r.leadPipeline.map((l) => ({ label: LEAD_STATUS[l.status].label, value: l.n }))} unit="leads" />
            <Link href="/calendar/leads" className="mt-3 inline-block text-xs font-semibold text-accent hover:underline">
              Open leads →
            </Link>
          </Card>
        )}
        <Card>
          <div className="flex items-center justify-between">
            <CardTitle>Emergencies</CardTitle>
            <Csv report="incidents" weeks={weeks} />
          </div>
          <div className="mb-3 grid grid-cols-3 gap-2 text-center">
            <div>
              <p className="font-display text-2xl font-bold">{r.incidentStats.count}</p>
              <p className="text-xs text-muted">raised</p>
            </div>
            <div>
              <p className="font-display text-2xl font-bold">{r.incidentStats.open}</p>
              <p className="text-xs text-muted">still open</p>
            </div>
            <div>
              <p className="font-display text-2xl font-bold">{r.incidentStats.medianMinutes === null ? "—" : `${Math.round(r.incidentStats.medianMinutes)}m`}</p>
              <p className="text-xs text-muted">median to resolve</p>
            </div>
          </div>
          <WeekChart weeks={iso} values={r.incidentStats.weeks} label="Emergencies raised per week" unit="emergencies" height={70} />
        </Card>
      </div>

      {r.bugsBySeverity && (
        <Card>
          <div className="flex items-center justify-between">
            <CardTitle>Bugs reported, by severity</CardTitle>
            <Csv report="bugs" weeks={weeks} />
          </div>
          <p className="-mt-2 mb-4 text-sm text-muted">One row per severity, same scale, so the shapes compare.</p>
          <div className="grid gap-5 md:grid-cols-2">
            {r.bugsBySeverity.map((b) => (
              <div key={b.severity}>
                <p className="mb-1 text-sm font-semibold">
                  {SEV_LABEL[b.severity]} <span className="font-normal text-muted">· {b.weeks.reduce((a, c) => a + c, 0)} reported</span>
                </p>
                <WeekChart weeks={iso} values={b.weeks} label={`${SEV_LABEL[b.severity]} bugs reported per week`} unit="bugs" height={60} max={bugMax} />
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
