import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Mail, Phone } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Chip, LEAD_STATUS } from "@/components/ui/chip";
import { Card, CardTitle, PageTitle } from "@/components/ui/primitives";
import { fmt, timeAgo } from "@/lib/format";
import { LeadEditor } from "@/modules/calendar/components/lead-editor";
import { getLead, listStaff } from "@/modules/calendar/server/queries";
import { can } from "@/server/rbac/can";
import { requirePagePermission } from "@/server/session";

export const metadata: Metadata = { title: "Client lead" };

export default async function LeadPage({ params }: PageProps<"/calendar/leads/[id]">) {
  const me = await requirePagePermission("lead:view");
  const { id } = await params;
  const [lead, people] = await Promise.all([getLead(me, id), listStaff(me.workspaceId)]);
  if (!lead) notFound();
  const st = LEAD_STATUS[lead.status];

  return (
    <div className="flex flex-col gap-6">
      <Link href="/calendar" className="inline-flex w-fit items-center gap-1.5 text-sm font-semibold text-muted hover:text-text">
        <ArrowLeft className="size-4" /> Calendar
      </Link>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageTitle eyebrow={`Client lead · ${lead.contactName}`}>{lead.businessName}</PageTitle>
        <Chip tone={st.tone}>{st.label}</Chip>
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card>
          <CardTitle>Contact</CardTitle>
          <dl className="mb-6 grid grid-cols-[110px_1fr] gap-y-2 text-sm">
            <dt className="text-muted">Name</dt>
            <dd className="font-semibold">{lead.contactName}</dd>
            <dt className="text-muted">Phone</dt>
            <dd className="font-mono">
              {lead.seesPhone ? (
                <a href={`tel:${lead.phone.replace(/[^\d+]/g, "")}`} className="inline-flex items-center gap-1.5 font-semibold text-accent hover:underline">
                  <Phone className="size-3.5" /> {lead.phone}
                </a>
              ) : (
                lead.phone
              )}
            </dd>
            {lead.email && (
              <>
                <dt className="text-muted">Email</dt>
                <dd>
                  <a href={`mailto:${lead.email}`} className="inline-flex items-center gap-1.5 hover:underline">
                    <Mail className="size-3.5" /> {lead.email}
                  </a>
                </dd>
              </>
            )}
            <dt className="text-muted">Owner</dt>
            <dd>{lead.ownerName ?? "—"}</dd>
            <dt className="text-muted">Follow-up</dt>
            <dd className="font-mono">{lead.followUpAt ? fmt.dayTime.format(lead.followUpAt) : "—"}</dd>
            {lead.clientName && (
              <>
                <dt className="text-muted">Client</dt>
                <dd>
                  <Chip tone="success">{lead.clientName}</Chip>
                </dd>
              </>
            )}
          </dl>
          {can(me, "lead:edit") && (
            <LeadEditor
              lead={{ id: lead.id, status: lead.status, ownerId: lead.ownerId, followUpAt: lead.followUpAt, notes: lead.notes, businessName: lead.businessName, convertedClientId: lead.convertedClientId }}
              people={people.map((p) => ({ id: p.id, name: p.name }))}
              canConvert={can(me, "lead:edit")}
            />
          )}
        </Card>
        <Card>
          <CardTitle>History</CardTitle>
          {lead.history.length === 0 ? (
            <p className="text-sm text-muted">Nothing logged yet.</p>
          ) : (
            <ol className="relative flex flex-col gap-4 border-l-2 border-line pl-5">
              {lead.history.map(({ e, actorName, actorImage }) => (
                <li key={e.id} className="relative">
                  <span className={`absolute top-1 -left-[27px] size-3 rounded-full ring-2 ring-outline ${e.kind === "status" ? "bg-marigold" : e.kind === "converted" ? "bg-success" : e.kind === "note" ? "bg-surface" : "bg-accent"}`} aria-hidden />
                  <p className={e.kind === "note" ? "rounded-xl bg-tint px-3 py-2 text-sm" : "text-sm font-semibold"}>{e.text}</p>
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-muted">
                    {actorName && <Avatar name={actorName} src={actorImage} size="xs" />}
                    {actorName ?? "System"} · {timeAgo(e.createdAt)}
                  </p>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>
    </div>
  );
}
