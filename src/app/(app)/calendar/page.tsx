import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Link2, Rss } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardTitle, PageTitle } from "@/components/ui/primitives";
import { fmt } from "@/lib/format";
import { cn } from "@/lib/utils";
import { CalendarFilters } from "@/modules/calendar/components/calendar-filters";
import { LeadForm, LeadsTable } from "@/modules/calendar/components/leads";
import { MeetingDialog } from "@/modules/calendar/components/meeting-dialog";
import { TimeOffDialog } from "@/modules/calendar/components/time-off-dialog";
import { AgendaList, MonthGrid, TeamGrid, TimeGrid } from "@/modules/calendar/components/views";
import { addDays, dayParam, LAYERS, parseDay, rangeFor, startOfWeek, stepAnchor, VIEWS, type CalView, type LayerKey } from "@/modules/calendar/range";
import { getCalendar, getCalendarFilters, listBookingLinks, listLeads, listStaff } from "@/modules/calendar/server/queries";
import { listClientsAndPeople } from "@/modules/projects/server/queries";
import { can } from "@/server/rbac/can";
import { feedToken } from "@/server/feed-token";
import { getCurrentMember } from "@/server/session";

export const metadata: Metadata = { title: "Calendar" };

const VIEW_LABEL: Record<CalView, string> = { day: "Day", week: "Week", month: "Month", agenda: "Agenda", team: "Team" };

export default async function CalendarPage({ searchParams }: PageProps<"/calendar">) {
  const me = await getCurrentMember();
  const sp = await searchParams;
  const str = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const view: CalView = (VIEWS as readonly string[]).includes(str("view") ?? "") ? (str("view") as CalView) : "team";
  const now = new Date();
  const anchor = parseDay(str("date"), now);
  const { from, to, days } = rangeFor(view, anchor);
  const layerParam = str("layers");
  const layers: LayerKey[] = layerParam ? (layerParam.split(",").filter((l) => LAYERS.some((x) => x.key === l)) as LayerKey[]) : LAYERS.map((l) => l.key);
  const teamId = str("team") ?? null;
  const projectId = str("project") ?? null;
  const canLeads = can(me, "lead:view");

  const weekFrom = startOfWeek(now);
  const [events, filters, people, { clients }, weekLeads, links] = await Promise.all([
    getCalendar(me, { from, to, layers: new Set(layers), teamId, projectId }),
    getCalendarFilters(me),
    view === "team" ? listStaff(me.workspaceId, teamId) : Promise.resolve([]),
    listClientsAndPeople(me.workspaceId),
    canLeads ? listLeads(me, { from: weekFrom, to: addDays(weekFrom, 7) }) : Promise.resolve([]),
    listBookingLinks(me),
  ]);

  const href = (patch: Record<string, string | null>) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) if (typeof v === "string") q.set(k, v);
    for (const [k, v] of Object.entries(patch)) {
      if (v === null) q.delete(k);
      else q.set(k, v);
    }
    return `/calendar?${q}`;
  };
  const label =
    view === "month"
      ? anchor.toLocaleDateString("en-GB", { month: "long", year: "numeric" })
      : days.length === 1
        ? fmt.weekday.format(days[0]!)
        : `${fmt.day.format(days[0]!)} – ${fmt.day.format(days.at(-1)!)}`;
  const appUrl = process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
  const link = links.find((l) => l.active);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageTitle eyebrow="Team calendar">{label}</PageTitle>
        <div className="flex flex-wrap gap-2">
          <TimeOffDialog canHoliday={can(me, "workspace:manage")} projects={filters.projects.filter((p) => can(me, "project:edit", { workspaceId: me.workspaceId, projectId: p.id }))} />
          {canLeads && can(me, "lead:edit") && (
            <Button variant="marigold" asChild>
              <a href="#add-lead">+ Add client lead</a>
            </Button>
          )}
          {can(me, "meeting:schedule") && <MeetingDialog people={filters.people} clients={clients} me={me.userId} />}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[240px_1fr]">
        <aside className="flex flex-col gap-5">
          <Card className="p-4">
            <CalendarFilters layers={layers} teams={filters.teams} projects={filters.projects} teamId={teamId} projectId={projectId} canSeeLeads={canLeads} />
          </Card>
          <Card className="p-4">
            <h2 className="flex items-center gap-2 font-display font-bold">
              <Link2 className="size-4" /> Your booking link
            </h2>
            {link ? (
              <>
                <p className="mt-1 text-sm text-muted">{link.description ?? `Clients pick a free slot. ${link.mode === "round_robin" ? "Round-robin across" : "With all"} ${link.hostIds.length} host${link.hostIds.length === 1 ? "" : "s"}.`}</p>
                <a href={`/book/${link.slug}`} target="_blank" className="mt-2 block truncate font-mono text-xs font-semibold text-accent hover:underline">
                  {appUrl.replace(/^https?:\/\//, "")}/book/{link.slug}
                </a>
              </>
            ) : (
              <p className="mt-1 text-sm text-muted">No booking link yet.</p>
            )}
            {can(me, "booking:manage") && (
              <Link href="/calendar/booking" className="mt-3 inline-block text-sm font-semibold underline">
                Manage booking links
              </Link>
            )}
          </Card>
          <Card className="p-4">
            <h2 className="flex items-center gap-2 font-display font-bold">
              <Rss className="size-4" /> Subscribe
            </h2>
            <p className="mt-1 text-sm text-muted">Your meetings, due dates and leave in Google, Apple or Outlook calendar. Keep this link private.</p>
            <input
              readOnly
              aria-label="Personal calendar feed URL"
              value={`${appUrl}/api/calendar/feed/${feedToken(me.userId)}`}
              className="mt-2 w-full truncate rounded-lg border-2 border-outline bg-ground px-2 py-1 font-mono text-[11px]"
            />
          </Card>
        </aside>

        <Card className="min-w-0 p-4">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1">
              <Button variant="secondary" size="icon" asChild>
                <Link href={href({ date: dayParam(stepAnchor(view, anchor, -1)) })} aria-label="Previous">
                  <ChevronLeft />
                </Link>
              </Button>
              <Button variant="secondary" size="sm" className="h-10" asChild>
                <Link href={href({ date: null })}>Today</Link>
              </Button>
              <Button variant="secondary" size="icon" asChild>
                <Link href={href({ date: dayParam(stepAnchor(view, anchor, 1)) })} aria-label="Next">
                  <ChevronRight />
                </Link>
              </Button>
            </div>
            <nav aria-label="Calendar view" className="flex rounded-[var(--radius-control)] border-2 border-outline bg-surface p-0.5">
              {VIEWS.map((v) => (
                <Link
                  key={v}
                  href={href({ view: v })}
                  aria-current={v === view ? "page" : undefined}
                  className={cn("rounded-lg px-3 py-1.5 text-sm font-semibold", v === view ? "bg-ink text-white dark:bg-marigold dark:text-on-marigold" : "hover:bg-tint")}
                >
                  {VIEW_LABEL[v]}
                </Link>
              ))}
            </nav>
          </div>
          {view === "team" && (
            <p className="mb-3 text-sm text-muted">
              Who is doing what this week, plus every client lead you&apos;re following up. <span className="rounded bg-tint px-1">Tinted</span> rows are over capacity.
            </p>
          )}
          {view === "day" || view === "week" ? (
            <TimeGrid days={days} events={events} now={now} />
          ) : view === "month" ? (
            <MonthGrid days={days} events={events} month={anchor.getMonth()} now={now} dayHref={(d) => href({ view: "day", date: dayParam(d) })} />
          ) : view === "agenda" ? (
            <AgendaList days={days} events={events} now={now} />
          ) : (
            <TeamGrid days={days} events={events} people={people} now={now} />
          )}
        </Card>
      </div>

      {canLeads && (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          {can(me, "lead:edit") && (
            <Card id="add-lead" className="scroll-mt-24">
              <CardTitle>Add a client lead</CardTitle>
              <p className="-mt-2 mb-4 text-sm text-muted">It shows up on the calendar on the follow-up day.</p>
              <LeadForm people={filters.people} me={me.userId} />
            </Card>
          )}
          <Card>
            <CardTitle action={<span className="font-mono text-sm text-muted">{weekLeads.length}</span>}>Leads this week</CardTitle>
            <LeadsTable leads={weekLeads} canEdit={can(me, "lead:edit")} />
          </Card>
        </div>
      )}
    </div>
  );
}
