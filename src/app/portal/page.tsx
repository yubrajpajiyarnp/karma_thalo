import type { Metadata } from "next";
import Link from "next/link";
import { CalendarPlus, Siren, Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardTitle, Empty, Progress } from "@/components/ui/primitives";
import { timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ApprovalCard, RequestForm } from "@/modules/portal/components/portal-actions";
import { PortalShell } from "@/modules/portal/components/portal-shell";
import { bookingSlug, portalHome } from "@/modules/portal/server/queries";
import { viewerFormat } from "@/modules/portal/server/tz";
import { getPortalViewer } from "@/modules/portal/server/viewer";

export const metadata: Metadata = { title: "Your projects" };

const STAGE: Record<string, { label: string; bar: string }> = {
  done: { label: "Done", bar: "bg-success" },
  in_progress: { label: "Up next", bar: "bg-accent" },
  blocked: { label: "Waiting", bar: "bg-marigold" },
  todo: { label: "Planned", bar: "bg-line" },
};

export default async function PortalHome({ searchParams }: PageProps<"/portal">) {
  const sp = await searchParams;
  const v = await getPortalViewer(typeof sp.client === "string" ? sp.client : null);
  const [h, f, slug] = await Promise.all([portalHome(v, typeof sp.project === "string" ? sp.project : null), viewerFormat(v.me.userId), bookingSlug(v.workspaceId)]);
  const first = v.preview ? v.clientName : v.me.name.split(" ")[0];
  const nextStage = h.stages.find((st) => st.status !== "done");
  const q = v.preview ? `client=${v.clientId}&` : "";

  return (
    <PortalShell clientName={v.clientName} workspaceName={v.me.workspaceName} user={{ name: v.me.name, image: v.me.image }} preview={v.preview ? v.clientId : null}>
      {h.incidents.map((i) => (
        <section key={i.id} role="alert" className="mb-6 rounded-[var(--radius-card)] border-2 border-outline bg-critical p-5 text-on-critical shadow-hard">
          <p className="flex items-center gap-2 font-display text-lg font-bold">
            <Siren className="size-5" /> We&apos;re working on an issue: {i.title}
          </p>
          {i.updates.length ? (
            <ul className="mt-2 flex flex-col gap-1 text-sm">
              {i.updates.slice(0, 3).map((u, k) => (
                <li key={k}>
                  <span className="font-mono text-xs opacity-80">{f.time.format(u.createdAt)}</span> {u.body}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-sm">The team is on it. Updates will appear here.</p>
          )}
        </section>
      ))}

      {!h.project ? (
        <Card>
          <Empty>No projects yet. The team will set up your space soon.</Empty>
        </Card>
      ) : (
        <div className="flex flex-col gap-6">
          <section className="card flex flex-col gap-4 p-6 sm:p-8">
            <p className="label-mono text-muted">{v.clientName} · client space</p>
            <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">
              Hi {first}, {h.project.name} is {h.project.completion}% there.
            </h1>
            <Progress value={h.project.completion} label={`${h.project.name} progress`} className="max-w-xl" />
            <p className="text-muted">
              {h.approvals.length ? `${h.approvals.length} ${h.approvals.length === 1 ? "item is" : "items are"} waiting for your approval. ` : "Nothing is waiting on you right now. "}
              {nextStage ? `Next milestone: ${nextStage.name}${nextStage.dueDate ? ` on ${f.day.format(nextStage.dueDate)}` : ""}.` : ""}
            </p>
            <div className="flex flex-wrap gap-2">
              {h.approvals.length > 0 && (
                <Button asChild>
                  <a href="#approvals">
                    Review {h.approvals.length} {h.approvals.length === 1 ? "approval" : "approvals"}
                  </a>
                </Button>
              )}
              {slug && (
                <Button variant="secondary" asChild>
                  <a href={`/book/${slug}`} target="_blank" rel="noopener noreferrer">
                    <CalendarPlus /> Book a call with the team
                  </a>
                </Button>
              )}
            </div>
            {h.projects.length > 1 && (
              <nav aria-label="Your projects" className="flex flex-wrap gap-1.5 text-sm">
                {h.projects.map((p) => (
                  <Link key={p.id} href={`/portal?${q}project=${p.id}`} className={cn("rounded-full border-2 border-outline px-3 py-1", p.id === h.project!.id ? "bg-marigold text-on-marigold" : "bg-surface")}>
                    {p.name} · {p.completion}%
                  </Link>
                ))}
              </nav>
            )}
          </section>

          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
            <div className="flex flex-col gap-6">
              <Card>
                <CardTitle>Milestones</CardTitle>
                {h.stages.length === 0 ? (
                  <Empty>Milestones will show here.</Empty>
                ) : (
                  <ol className="flex flex-col gap-3">
                    {h.stages.map((st) => (
                      <li key={st.id} className="flex items-center gap-3">
                        <span className={cn("h-10 w-1.5 shrink-0 rounded-full", STAGE[st.status]!.bar)} aria-hidden />
                        <span className="min-w-0 flex-1">
                          <span className="label-mono block text-muted">{STAGE[st.status]!.label}</span>
                          <span className="font-semibold">{st.name}</span>
                        </span>
                        <span className="font-mono text-xs text-muted">{st.dueDate ? f.day.format(st.dueDate) : ""}</span>
                      </li>
                    ))}
                  </ol>
                )}
              </Card>

              <Card id="approvals">
                <CardTitle action={<span className="font-mono text-xs text-muted">{h.approvals.length}</span>}>Waiting for your approval</CardTitle>
                {h.approvals.length === 0 ? (
                  <Empty>You&apos;re all caught up.</Empty>
                ) : (
                  <ul className="flex flex-col gap-3">
                    {h.approvals.map((a) => (
                      <ApprovalCard key={a.id} disabled={v.preview} a={{ id: a.id, title: a.title, description: a.description, link: a.link, meta: `From ${a.by ?? "the team"} · ${a.projectName} · sent ${timeAgo(a.createdAt)}` }} />
                    ))}
                  </ul>
                )}
              </Card>
            </div>

            <div className="flex flex-col gap-6">
              <Card>
                <CardTitle>Next meeting</CardTitle>
                {h.nextMeeting ? (
                  <div className="flex items-start gap-4">
                    <span className="grid w-14 shrink-0 place-items-center rounded-[var(--radius-control)] border-2 border-outline bg-marigold text-on-marigold py-1.5 text-center leading-tight">
                      <span className="label-mono">{f.month.format(h.nextMeeting.startsAt)}</span>
                      <span className="font-display text-2xl font-bold">{f.dom.format(h.nextMeeting.startsAt)}</span>
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">{h.nextMeeting.title}</span>
                      <span className="block text-sm text-muted">
                        {f.isToday(h.nextMeeting.startsAt) ? "Today" : f.dayLong.format(h.nextMeeting.startsAt)}, {f.time.format(h.nextMeeting.startsAt)} ·{" "}
                        {Math.round((h.nextMeeting.endsAt.getTime() - h.nextMeeting.startsAt.getTime()) / 60_000)} min
                        {h.nextMeeting.location ? ` · ${h.nextMeeting.location}` : ""}
                      </span>
                      {h.nextMeeting.videoUrl && (
                        <Button size="sm" className="mt-2" asChild>
                          <a href={h.nextMeeting.videoUrl} target="_blank" rel="noopener noreferrer">
                            <Video /> Join call
                          </a>
                        </Button>
                      )}
                    </span>
                  </div>
                ) : (
                  <p className="text-sm text-muted">No meeting booked.{slug ? " Use “Book a call” above to pick a time." : ""}</p>
                )}
              </Card>

              <Card>
                <CardTitle>Need something?</CardTitle>
                <p className="-mt-2 mb-3 text-sm text-muted">Report a bug, ask for a change or share an idea. It lands straight on the team&apos;s board.</p>
                <RequestForm projects={h.projects.filter((p) => !p.completedAt).map((p) => ({ id: p.id, name: p.name }))} disabled={v.preview} />
              </Card>

              <Card>
                <CardTitle
                  action={
                    <Link href={`/portal/files${v.preview ? `?client=${v.clientId}` : ""}`} className="text-sm font-semibold text-accent hover:underline">
                      All files →
                    </Link>
                  }
                >
                  Recent updates
                </CardTitle>
                {h.updates.length === 0 ? (
                  <Empty>Updates from the team appear here.</Empty>
                ) : (
                  <ul className="flex flex-col gap-2.5">
                    {h.updates.map((u, i) => (
                      <li key={i} className="flex gap-2.5 text-sm">
                        <span className={cn("mt-1.5 size-2.5 shrink-0 rounded-full", { success: "bg-success", accent: "bg-accent", marigold: "bg-marigold", tint: "bg-focus" }[u.tone])} aria-hidden />
                        <span>
                          {u.text} <span className="text-xs text-muted">{timeAgo(u.at)}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </div>
          </div>
        </div>
      )}
    </PortalShell>
  );
}
