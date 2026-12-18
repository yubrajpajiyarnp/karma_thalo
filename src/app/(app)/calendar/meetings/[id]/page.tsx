import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Clock, MapPin, Repeat, Video } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Chip } from "@/components/ui/chip";
import { Card, CardTitle, PageTitle } from "@/components/ui/primitives";
import { fmt } from "@/lib/format";
import { MeetingControls, MeetingNotes } from "@/modules/calendar/components/meeting-actions";
import { getMeeting } from "@/modules/calendar/server/queries";
import { getCurrentMember } from "@/server/session";

export const metadata: Metadata = { title: "Meeting" };

const REPEAT = { daily: "Every day", weekdays: "Every weekday", weekly: "Every week" } as Record<string, string>;

export default async function MeetingPage({ params }: PageProps<"/calendar/meetings/[id]">) {
  const me = await getCurrentMember();
  const { id } = await params;
  const m = await getMeeting(me, id);
  if (!m) notFound();

  return (
    <div className="flex flex-col gap-6">
      <Link href="/calendar" className="inline-flex w-fit items-center gap-1.5 text-sm font-semibold text-muted hover:text-text">
        <ArrowLeft className="size-4" /> Calendar
      </Link>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageTitle eyebrow={m.clientName ? `Meeting · ${m.clientName}` : "Meeting"}>{m.title}</PageTitle>
        <Chip tone={m.kind === "client" || m.kind === "booking" ? "marigold" : "neutral"}>{m.kind === "booking" ? "Booked by client" : m.kind}</Chip>
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Card>
          <MeetingNotes id={m.id} notes={m.notes} agenda={m.agenda} canEdit={m.canEdit} />
        </Card>
        <div className="flex flex-col gap-6">
          <Card>
            <ul className="flex flex-col gap-2.5 text-sm">
              <li className="flex items-center gap-2">
                <Clock className="size-4 text-muted" />
                <span>
                  {fmt.weekday.format(m.startsAt)} · <span className="font-mono">{fmt.time.format(m.startsAt)}–{fmt.time.format(m.endsAt)}</span>
                </span>
              </li>
              {m.recurrence && (
                <li className="flex items-center gap-2">
                  <Repeat className="size-4 text-muted" /> {REPEAT[m.recurrence] ?? m.recurrence}
                </li>
              )}
              {m.location && (
                <li className="flex items-center gap-2">
                  <MapPin className="size-4 text-muted" /> {m.location}
                </li>
              )}
              {m.videoUrl && (
                <li className="flex items-center gap-2">
                  <Video className="size-4 text-muted" />
                  <a href={m.videoUrl} target="_blank" rel="noreferrer" className="truncate font-semibold text-accent hover:underline">
                    Join video call
                  </a>
                </li>
              )}
            </ul>
          </Card>
          <Card>
            <CardTitle>People</CardTitle>
            <ul className="flex flex-col gap-2">
              {m.attendees.map((a) => (
                <li key={a.id} className="flex items-center gap-2 text-sm">
                  <Avatar name={a.name} src={a.image} size="xs" /> {a.name}
                  {a.id === m.createdBy && <span className="label-mono text-[10px] text-muted">organiser</span>}
                </li>
              ))}
              {m.externalAttendees.map((a) => (
                <li key={a.email} className="flex items-center gap-2 text-sm">
                  <Avatar name={a.name} size="xs" /> {a.name} <span className="text-xs text-muted">guest</span>
                </li>
              ))}
            </ul>
          </Card>
          {m.canEdit && (
            <Card>
              <MeetingControls id={m.id} startsAt={m.startsAt} endsAt={m.endsAt} />
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
