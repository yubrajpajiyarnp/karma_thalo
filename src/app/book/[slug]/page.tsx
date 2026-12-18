import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { Clock } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Dot } from "@/components/ui/primitives";
import { BookWidget } from "@/modules/calendar/components/book-widget";
import { computeSlots } from "@/modules/calendar/slots";
import { hostAvailability } from "@/modules/calendar/server/availability";
import { db, schema as s } from "@/server/db";

export const dynamic = "force-dynamic";

async function load(slug: string) {
  const [row] = await db
    .select({ link: s.bookingLink, workspaceName: s.workspace.name })
    .from(s.bookingLink)
    .innerJoin(s.workspace, eq(s.workspace.id, s.bookingLink.workspaceId))
    .where(and(eq(s.bookingLink.slug, slug), eq(s.bookingLink.active, true)));
  return row ?? null;
}

export async function generateMetadata({ params }: PageProps<"/book/[slug]">): Promise<Metadata> {
  const row = await load((await params).slug);
  return { title: row ? `${row.link.title} · ${row.workspaceName}` : "Booking", robots: { index: false } };
}

/** Public: anyone with the link can book. Shows host first names and photos only. */
export default async function BookPage({ params }: PageProps<"/book/[slug]">) {
  const { slug } = await params;
  const row = await load(slug);
  if (!row) notFound();
  const { link, workspaceName } = row;
  const now = new Date();
  const { hosts, busy } = await hostAvailability(link.workspaceId, link.hostIds, now, new Date(now.getTime() + (link.daysAhead + 1) * 86_400_000));
  const slots = computeSlots(link, hosts, busy, now);
  const people = await db.select({ id: s.user.id, name: s.user.name, image: s.user.image }).from(s.user).where(eq(s.user.id, link.hostIds[0] ?? "-"));
  const hostList = link.hostIds.length > 1 ? `${link.hostIds.length} people on the team` : (people[0]?.name.split(" ")[0] ?? "the team");

  return (
    <main className="min-h-dvh bg-ground px-4 py-10">
      <div className="mx-auto max-w-3xl">
        <p className="label-mono mb-2 text-muted">{workspaceName}</p>
        <h1 className="headline text-4xl">
          {link.title}
          <Dot />
        </h1>
        <div className="mt-3 flex flex-wrap items-center gap-4 text-sm text-muted">
          <span className="inline-flex items-center gap-1.5">
            <Clock className="size-4" /> {link.durationMin} minutes
          </span>
          <span className="inline-flex items-center gap-1.5">
            {people[0] && <Avatar name={people[0].name} src={people[0].image} size="xs" />} With {hostList}
          </span>
        </div>
        {link.description && <p className="mt-3 max-w-xl">{link.description}</p>}
        <section className="card mt-8 p-6">
          <BookWidget slug={link.slug} slots={slots.map((x) => x.start.toISOString())} durationMin={link.durationMin} />
        </section>
      </div>
    </main>
  );
}
