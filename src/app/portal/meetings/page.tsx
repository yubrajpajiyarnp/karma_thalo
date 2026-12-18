import type { Metadata } from "next";
import { CalendarPlus, Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, Empty } from "@/components/ui/primitives";
import { PortalShell } from "@/modules/portal/components/portal-shell";
import { bookingSlug, portalMeetings } from "@/modules/portal/server/queries";
import { viewerFormat } from "@/modules/portal/server/tz";
import { getPortalViewer } from "@/modules/portal/server/viewer";

export const metadata: Metadata = { title: "Meetings" };

export default async function PortalMeetings({ searchParams }: PageProps<"/portal/meetings">) {
  const sp = await searchParams;
  const v = await getPortalViewer(typeof sp.client === "string" ? sp.client : null);
  const [rows, f, slug] = await Promise.all([portalMeetings(v), viewerFormat(v.me.userId), bookingSlug(v.workspaceId)]);
  const now = new Date().getTime();
  const upcoming = rows.filter((m) => m.endsAt.getTime() >= now);
  const past = rows.filter((m) => m.endsAt.getTime() < now).reverse();
  const row = (m: (typeof rows)[number], live: boolean) => (
    <li key={m.id} className="flex flex-wrap items-center gap-4 border-b border-line py-3 last:border-0">
      <span className="w-40 font-mono text-xs text-muted">
        {f.dayLong.format(m.startsAt)}
        <br />
        {f.time.format(m.startsAt)}–{f.time.format(m.endsAt)}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{m.title}</span>
        {m.location && <span className="text-sm text-muted">{m.location}</span>}
        {m.agenda && <span className="block text-xs whitespace-pre-line text-muted">{m.agenda}</span>}
      </span>
      {live && m.videoUrl && (
        <Button size="sm" asChild>
          <a href={m.videoUrl} target="_blank" rel="noopener noreferrer">
            <Video /> Join
          </a>
        </Button>
      )}
    </li>
  );
  return (
    <PortalShell clientName={v.clientName} workspaceName={v.me.workspaceName} user={{ name: v.me.name, image: v.me.image }} preview={v.preview ? v.clientId : null}>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <h1 className="font-display text-3xl font-bold">Meetings</h1>
        {slug && (
          <Button asChild>
            <a href={`/book/${slug}`} target="_blank" rel="noopener noreferrer">
              <CalendarPlus /> Book a call
            </a>
          </Button>
        )}
      </div>
      <Card className="mb-6">
        <h2 className="mb-2 font-display text-xl font-bold">Coming up</h2>
        {upcoming.length ? <ul>{upcoming.map((m) => row(m, true))}</ul> : <Empty>Nothing booked.</Empty>}
      </Card>
      {past.length > 0 && (
        <Card>
          <h2 className="mb-2 font-display text-xl font-bold">Last 30 days</h2>
          <ul>{past.map((m) => row(m, false))}</ul>
        </Card>
      )}
    </PortalShell>
  );
}
