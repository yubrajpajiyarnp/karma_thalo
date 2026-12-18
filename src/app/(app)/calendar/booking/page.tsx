import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Card, CardTitle, Empty, PageTitle } from "@/components/ui/primitives";
import { BookingLinkRow, NewBookingLinkForm } from "@/modules/calendar/components/booking-links";
import { listBookingLinks, listStaff } from "@/modules/calendar/server/queries";
import { requirePagePermission } from "@/server/session";

export const metadata: Metadata = { title: "Booking links" };

export default async function BookingLinksPage() {
  const me = await requirePagePermission("booking:manage");
  const [links, people] = await Promise.all([listBookingLinks(me), listStaff(me.workspaceId)]);
  const appUrl = process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
  const name = (id: string) => people.find((p) => p.id === id)?.name.split(" ")[0] ?? "?";

  return (
    <div className="flex flex-col gap-6">
      <Link href="/calendar" className="inline-flex w-fit items-center gap-1.5 text-sm font-semibold text-muted hover:text-text">
        <ArrowLeft className="size-4" /> Calendar
      </Link>
      <PageTitle eyebrow="Calendar">Booking links</PageTitle>
      <p className="-mt-3 max-w-2xl text-muted">Share a link and clients pick a free slot. It checks hosts&apos; working hours, meetings and leave, keeps a buffer between calls, and sends everyone an invite.</p>
      <Card>
        <CardTitle>Your links</CardTitle>
        {links.length ? (
          <ul className="divide-y divide-line">
            {links.map((l) => (
              <BookingLinkRow key={l.id} link={l} url={`${appUrl}/book/${l.slug}`} hostNames={l.hostIds.map(name)} />
            ))}
          </ul>
        ) : (
          <Empty>No booking links yet. Create one below.</Empty>
        )}
      </Card>
      <Card>
        <CardTitle>New booking link</CardTitle>
        <NewBookingLinkForm people={people.map((p) => ({ id: p.id, name: p.name }))} />
      </Card>
    </div>
  );
}
