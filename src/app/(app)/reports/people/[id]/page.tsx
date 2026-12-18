import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Chip } from "@/components/ui/chip";
import { Card, CardTitle, Empty, PageTitle } from "@/components/ui/primitives";
import { fmt, taskKey, timeAgo } from "@/lib/format";
import { humanize } from "@/lib/catalog";
import { WeekChart } from "@/modules/reports/components/charts";
import { getTrackRecord } from "@/modules/reports/server/queries";
import { can } from "@/server/rbac/can";
import { getCurrentMember } from "@/server/session";

export const metadata: Metadata = { title: "Track record" };

const STEP = { todo: { label: "Planned", tone: "muted" }, in_progress: { label: "In progress", tone: "marigold" }, done: { label: "Done", tone: "success" }, blocked: { label: "Blocked", tone: "critical" } } as const;

/** Visible to the person themselves and to anyone with report:view. */
export default async function TrackRecordPage({ params }: PageProps<"/reports/people/[id]">) {
  const me = await getCurrentMember();
  const { id } = await params;
  const t = await getTrackRecord(me, id);
  if (!t) notFound();
  const self = me.userId === id;
  return (
    <div className="flex flex-col gap-6">
      {can(me, "report:view") && (
        <Link href="/reports" className="inline-flex items-center gap-1 text-sm font-semibold text-muted hover:text-text">
          <ArrowLeft className="size-4" /> Reports
        </Link>
      )}
      <div className="flex flex-wrap items-center gap-4">
        <Avatar name={t.person.name} src={t.person.image} size="lg" />
        <PageTitle eyebrow={self ? "Your track record" : "Track record"}>{t.person.name}</PageTitle>
      </div>
      <p className="-mt-4 text-sm text-muted">
        {t.person.title ?? t.person.role}
        {t.person.startDate ? ` · with the studio since ${fmt.dayYear.format(t.person.startDate)}` : ""}
      </p>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {[
          ["Finished", String(t.finished12w), "last 12 weeks"],
          ["On time", t.onTime === null ? "—" : `${t.onTime}%`, "finished by the due day"],
          ["Open now", String(t.open), t.overdue ? `${t.overdue} overdue` : "none overdue"],
          ["Time logged", `${Math.round(t.minutes12w / 6) / 10}h`, "last 12 weeks"],
          ["Bugs fixed", String(t.bugsFixed), "all time"],
        ].map(([label, value, sub]) => (
          <div key={label} className="card p-4">
            <p className="font-mono text-[11px] tracking-wider text-muted uppercase">{label}</p>
            <p className="font-display text-3xl font-bold">{value}</p>
            <p className="text-xs text-muted">{sub}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex flex-col gap-6">
          <Card>
            <CardTitle>Tasks finished per week</CardTitle>
            <WeekChart weeks={t.weeks.map((w) => w.toISOString())} values={t.finishedPerWeek} label={`Tasks ${t.person.name} finished per week`} unit="tasks" />
          </Card>
          <Card>
            <CardTitle>Recently finished</CardTitle>
            {t.recentDone.length === 0 ? (
              <Empty>Nothing finished in the last 12 weeks.</Empty>
            ) : (
              <ul className="flex flex-col">
                {t.recentDone.map((d) => (
                  <li key={d.id} className="flex items-center gap-3 border-b border-line py-2 text-sm last:border-0">
                    <span className="font-mono text-xs text-muted">{taskKey(d.number)}</span>
                    <Link href={d.projectId ? `/projects/${d.projectId}?task=${d.id}` : "/my-work"} className="min-w-0 flex-1 truncate font-semibold hover:underline">
                      {d.title}
                    </Link>
                    <span className="hidden text-xs text-muted sm:inline">{d.projectName}</span>
                    <span className="text-xs text-muted">{timeAgo(d.completedAt!)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
        <div className="flex flex-col gap-6">
          <Card>
            <CardTitle>Steps they own</CardTitle>
            {t.steps.length === 0 ? (
              <Empty>No project steps.</Empty>
            ) : (
              <ul className="flex flex-col gap-2 text-sm">
                {t.steps.map((st, i) => (
                  <li key={i} className="flex items-center justify-between gap-2">
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">{st.name}</span>
                      <Link href={`/projects/${st.projectId}`} className="text-xs text-muted hover:underline">
                        {st.projectName}
                      </Link>
                    </span>
                    <Chip tone={STEP[st.status].tone}>{STEP[st.status].label}</Chip>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card>
            <CardTitle>Recent activity</CardTitle>
            {t.activity.length === 0 ? (
              <Empty>No activity yet.</Empty>
            ) : (
              <ul className="flex flex-col gap-1.5 text-sm">
                {t.activity.map((a, i) => (
                  <li key={i} className="flex justify-between gap-2">
                    <span>{humanize(a.action.replace(/\./g, " "))}</span>
                    <span className="shrink-0 text-xs text-muted">{timeAgo(a.createdAt)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
