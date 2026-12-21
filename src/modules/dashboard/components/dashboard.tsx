import Link from "next/link";
import { ArrowRight, Flame, Video } from "lucide-react";
import { Avatar, PRESENCE } from "@/components/ui/avatar";
import { Chip, PROJECT_STATE } from "@/components/ui/chip";
import { Card, CardTitle, Dot, Progress } from "@/components/ui/primitives";
import { formatMoney } from "@/lib/utils";
import type { getDashboard } from "../server/queries";
import { KudosButton } from "./kudos-button";
import { RaiseEmergencyButton } from "./raise-emergency-button";

type Data = Awaited<ReturnType<typeof getDashboard>>;

const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
const timeFmt = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false });
const longDate = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long" });

function greeting(now: Date) {
  const h = now.getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

export function Dashboard({ data, firstName, now }: { data: Data; firstName: string; now: Date }) {
  const { portfolio: p, critical } = data;
  const criticalCount = critical.bugs.length + critical.projects.length + critical.incidents.length;

  return (
    <div className="flex flex-col gap-6">
      {criticalCount > 0 && <CriticalBanner critical={critical} count={criticalCount} />}

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="label-mono mb-1 text-muted sm:mb-2">{longDate.format(now)}</p>
          <h1 className="headline text-[34px] sm:text-[52px]">
            {greeting(now)}, {firstName}
            <Dot />
          </h1>
          <p className="mt-2 hidden max-w-2xl text-muted sm:block">
            {data.seesAll
              ? "Here's the whole studio at a glance: projects, money in motion, and what's on fire."
              : "Here's your corner of the studio: your projects, tasks and team."}
          </p>
        </div>
      </div>

      {/* Portfolio numbers */}
      <section aria-label="Portfolio" className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-5">
        <Stat label="Total projects" value={p.total} sub={`${p.completedThisYear} completed this year`} />
        <Stat label="Running now" value={p.running} sub={`${p.onTrack} on track · ${p.atRisk} at risk`} />
        <Stat
          label="Critical"
          value={p.critical}
          sub={`${p.criticalBugs} bug${p.criticalBugs === 1 ? "" : "s"} · ${p.criticalProjects} project${p.criticalProjects === 1 ? "" : "s"}`}
          critical={p.critical > 0}
        />
        {p.valueCents != null && (
          <Stat
            label="Total project value"
            value={formatMoney(p.valueCents, p.currency, true)}
            sub={p.otherTotals.length ? `running projects · plus ${p.otherTotals.map((o) => formatMoney(o.cents, o.currency, true)).join(" + ")}` : "across running projects"}
            accent
          />
        )}
        <div className="card col-span-2 flex flex-col justify-between gap-1 p-4 sm:p-5 md:col-span-1">
          <p className="label-mono text-muted">Avg completion</p>
          <p className="font-display text-3xl font-bold tracking-tight sm:text-4xl">{p.avgCompletion}%</p>
          <Progress value={p.avgCompletion} label="Average completion" />
        </div>
      </section>

      <RunningProjects data={data} />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardTitle
            action={
              <Link href="/my-work" className="text-sm font-semibold text-text underline-offset-4 hover:underline">
                Open My Work →
              </Link>
            }
          >
            My tasks today
          </CardTitle>
          {data.myTasks.length === 0 ? (
            <Empty>Nothing due today. Suspiciously calm. Enjoy it.</Empty>
          ) : (
            <ul className="divide-y divide-line">
              {data.myTasks.map((t) => {
                const overdue = t.dueAt && t.dueAt < new Date(now.toDateString());
                return (
                  <li key={t.id} className="flex items-center gap-3 py-2.5">
                    <span aria-hidden className="size-4 shrink-0 rounded-[5px] border-2 border-outline" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{t.title}</p>
                      <p className="text-xs text-muted">{t.projectName ?? "No project"}</p>
                    </div>
                    <Chip tone={t.priority === "high" ? "accent" : t.priority === "medium" ? "warning" : "success"}>{t.priority}</Chip>
                    <span className={`w-16 text-right font-mono text-xs ${overdue ? "font-semibold text-critical-text" : "text-muted"}`}>
                      {overdue ? "Overdue" : t.dueAt ? timeFmt.format(t.dueAt) : ""}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card>
          <CardTitle>Today&apos;s meetings</CardTitle>
          {data.meetings.length === 0 ? (
            <Empty>No meetings today. Deep work o&apos;clock.</Empty>
          ) : (
            <ul className="flex flex-col gap-3">
              {data.meetings.map((m) => (
                <li key={`${m.id}-${m.startsAt.getTime()}`} className="relative flex items-center gap-4 rounded-xl border-2 border-outline bg-tint px-4 py-3 hover:brightness-95">
                  <span className="font-mono text-sm font-semibold">{timeFmt.format(m.startsAt)}</span>
                  <div className="min-w-0 flex-1">
                    <Link href={`/calendar/meetings/${m.id}`} className="block truncate font-semibold after:absolute after:inset-0">
                      {m.title}
                    </Link>
                    <p className="text-xs text-muted">
                      {m.kind[0]!.toUpperCase() + m.kind.slice(1)} · {Math.round((m.endsAt.getTime() - m.startsAt.getTime()) / 60000)} min
                      {m.location ? ` · ${m.location}` : ""}
                    </p>
                  </div>
                  {(m.videoUrl || m.location?.toLowerCase().includes("meet")) && <Video className="size-4 text-muted" aria-label="Video call" />}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[2fr_1fr]">
        <Card>
          <CardTitle
            action={
              <span className="label-mono text-muted">
                {data.team.filter((t) => t.presence === "online").length} in · {data.team.filter((t) => t.presence === "in_meeting").length}{" "}
                in a meeting · {data.team.filter((t) => t.presence === "on_leave").length} on leave
              </span>
            }
          >
            Team today
          </CardTitle>
          <ul className="grid grid-cols-3 gap-4 sm:grid-cols-4 md:grid-cols-6">
            {data.team.map((m) => (
              <li key={m.id} className="flex flex-col items-center gap-2 text-center">
                <Avatar name={m.name} src={m.image} size="xl" presence={m.presence} />
                <p className="text-sm leading-tight font-semibold">{m.name}</p>
                {m.isNew ? (
                  <Chip tone="marigold">New · day {m.day}</Chip>
                ) : (
                  <span className="font-mono text-[10px] font-semibold text-muted uppercase">● {PRESENCE[m.presence].label}</span>
                )}
              </li>
            ))}
          </ul>
        </Card>

        <Card className="bg-tint">
          <p className="label-mono mb-2 text-muted">Announcement</p>
          {data.announcement ? (
            <>
              <h2 className="font-display text-2xl font-bold tracking-tight">{data.announcement.title}</h2>
              <p className="mt-2 text-sm">{data.announcement.body}</p>
              <div className="mt-4 flex items-center justify-between gap-2">
                <KudosButton id={data.announcement.id} initial={data.announcement.kudos} />
                <span className="text-xs text-muted">Posted by {data.announcement.authorName ?? "the team"}</span>
              </div>
            </>
          ) : (
            <Empty>No announcements. The silence is golden.</Empty>
          )}
        </Card>
      </div>
    </div>
  );
}

function CriticalBanner({ critical, count }: { critical: Data["critical"]; count: number }) {
  const timeFmtLocal = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false });
  return (
    <section
      aria-label="Critical items"
      className="rounded-[var(--radius-card)] border-2 border-outline bg-critical p-5 text-on-critical shadow-hard"
    >
      <div className="flex flex-wrap items-center gap-4">
        <Flame className="size-8 shrink-0" aria-hidden />
        {/* basis keeps the headline readable on phones: the button wraps below instead of squeezing it */}
        <div className="min-w-0 flex-1 basis-56">
          <p className="font-mono text-[11px] font-semibold tracking-wider uppercase opacity-90">Critical · needs attention</p>
          <p className="font-display text-xl font-bold tracking-tight sm:text-2xl">
            {count} critical item{count === 1 ? "" : "s"} need{count === 1 ? "s" : ""} attention today
          </p>
        </div>
        <RaiseEmergencyButton />
      </div>
      <ul className="mt-4 flex flex-wrap gap-2">
        {critical.incidents.map((i) => (
          <li key={i.id} className="rounded-full border-2 border-white px-3 py-1 font-mono text-xs font-semibold">
            {i.severity.toUpperCase()} · {i.title}
          </li>
        ))}
        {critical.bugs.map((b) => (
          <li key={b.id}>
            <Link
              href="/bugs"
              className="block rounded-full border-2 border-white px-3 py-1 font-mono text-xs font-semibold hover:bg-white/10"
            >
              BUG-{b.number} · {b.title}
              {b.assigneeName ? ` · ${b.assigneeName.split(" ")[0]!.toUpperCase()}` : ""}
              {b.fixBy ? ` · FIX BY ${timeFmtLocal.format(b.fixBy)}` : ""}
            </Link>
          </li>
        ))}
        {critical.projects.map((pr) => (
          <li key={pr.id}>
            <Link
              href="/projects"
              className="block rounded-full border-2 border-white px-3 py-1 font-mono text-xs font-semibold hover:bg-white/10"
            >
              {pr.name}
              {pr.daysLate ? ` · ${pr.daysLate} days late` : ""}
              {pr.leadName ? ` · ${pr.leadName.split(" ")[0]!.toUpperCase()}` : ""}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function RunningProjects({ data }: { data: Data }) {
  const p = data.portfolio;
  return (
    <Card className="p-0">
      <div className="flex items-center justify-between p-5 pb-0">
        <h2 className="font-display text-xl font-bold tracking-tight">Running projects</h2>
        <Link href="/projects" className="inline-flex items-center gap-1 text-sm font-semibold hover:underline">
          All projects <ArrowRight className="size-4" />
        </Link>
      </div>
      {data.running.length === 0 ? (
        <div className="p-5">
          <Empty>No running projects. Time to win some work.</Empty>
        </div>
      ) : (
        <div className="overflow-x-auto p-2">
          <table className="w-full min-w-[960px] border-separate border-spacing-0 text-sm">
            <thead>
              <tr className="text-left">
                {["Project", "Lead", data.seesValue ? "Value" : null, "Completion", "Current step · owner", "State", "Due"]
                  .filter(Boolean)
                  .map((h) => (
                    <th key={h} scope="col" className="label-mono border-b-2 border-outline px-3 py-2.5 text-muted">
                      {h}
                    </th>
                  ))}
              </tr>
            </thead>
            <tbody>
              {data.running.map((pr) => {
                const st = PROJECT_STATE[pr.state];
                return (
                  <tr key={pr.id} className="group hover:bg-tint">
                    <td className="border-b border-line px-3 py-3">
                      <Link href="/projects" className="font-semibold group-hover:underline">
                        {pr.name}
                      </Link>
                      <p className="text-xs text-muted">{pr.clientName ?? "Internal"}</p>
                    </td>
                    <td className="border-b border-line px-3 py-3">
                      {pr.leadName && (
                        <span className="flex items-center gap-2">
                          <Avatar name={pr.leadName} src={pr.leadImage} size="sm" />
                          <span className="whitespace-nowrap">{shortName(pr.leadName)}</span>
                        </span>
                      )}
                    </td>
                    {data.seesValue && (
                      <td className="border-b border-line px-3 py-3 font-mono font-semibold">
                        {pr.valueCents != null ? formatMoney(pr.valueCents, pr.currency) : <span className="text-muted">Internal</span>}
                      </td>
                    )}
                    <td className="border-b border-line px-3 py-3">
                      <div className="flex items-center gap-2">
                        <Progress value={pr.completion} className="w-24" label={`${pr.name} completion`} />
                        <span className="font-mono text-xs font-semibold">{pr.completion}%</span>
                      </div>
                    </td>
                    <td className="border-b border-line px-3 py-3">
                      {pr.step ? (
                        <div className="flex items-center gap-2.5">
                          {pr.step.ownerName && <Avatar name={pr.step.ownerName} src={pr.step.ownerImage} size="sm" />}
                          <div className="min-w-0">
                            <p className="font-semibold">
                              {pr.step.name}{" "}
                              <span className="font-mono text-[10px] text-muted">
                                STEP {pr.step.number}/{pr.step.total}
                              </span>
                            </p>
                            <p className={`text-xs ${pr.step.blocked ? "font-semibold text-critical-text" : "text-muted"}`}>
                              {pr.step.ownerName ? shortName(pr.step.ownerName) : "No owner"}
                              {pr.step.note ? ` · ${pr.step.note}` : ""}
                            </p>
                          </div>
                        </div>
                      ) : (
                        <span className="text-muted">No stages yet</span>
                      )}
                    </td>
                    <td className="border-b border-line px-3 py-3">
                      <Chip tone={st.tone}>{st.label}</Chip>
                    </td>
                    <td className="border-b border-line px-3 py-3 font-mono text-xs font-semibold whitespace-nowrap">
                      {pr.daysLate > 0 ? (
                        <span className="text-critical-text">{pr.daysLate} DAYS LATE</span>
                      ) : pr.dueDate ? (
                        dateFmt.format(pr.dueDate).toUpperCase()
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="font-mono text-xs font-semibold">
                <td className="border-t-2 border-outline px-3 py-3">{p.running} RUNNING</td>
                <td className="border-t-2 border-outline px-3 py-3" />
                {data.seesValue && (
                  <td className="border-t-2 border-outline px-3 py-3">
                    {p.valueCents != null ? formatMoney(p.valueCents, p.currency) : ""}
                  </td>
                )}
                <td className="border-t-2 border-outline px-3 py-3">{p.avgCompletion}% AVG</td>
                <td className="border-t-2 border-outline px-3 py-3">{p.blocked} BLOCKED</td>
                <td className="border-t-2 border-outline px-3 py-3">{p.criticalProjects} CRITICAL</td>
                <td className="border-t-2 border-outline px-3 py-3" />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </Card>
  );
}

function Stat({
  label,
  value,
  sub,
  critical,
  accent,
}: {
  label: string;
  value: React.ReactNode;
  sub: string;
  critical?: boolean;
  accent?: boolean;
}) {
  return (
    <div className={`card flex flex-col gap-1 p-4 sm:p-5 ${critical ? "bg-critical text-on-critical" : ""}`}>
      <p className={`label-mono ${critical ? "opacity-90" : "text-muted"}`}>{label}</p>
      <p className={`font-display text-3xl font-bold tracking-tight sm:text-4xl ${accent ? "text-accent" : ""}`}>{value}</p>
      <p className={`text-xs ${critical ? "opacity-90" : "text-muted"}`}>{sub}</p>
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-xl border-2 border-dashed border-line p-4 text-center text-sm text-muted">{children}</p>;
}

function shortName(name: string) {
  const [first, last] = name.split(" ");
  return last ? `${first} ${last[0]}.` : first!;
}
