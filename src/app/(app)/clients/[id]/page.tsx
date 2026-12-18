import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Eye, Siren } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Card, CardTitle, Empty, PageTitle } from "@/components/ui/primitives";
import { timeAgo } from "@/lib/format";
import { IncidentUpdateForm, InviteContactForm, RequestApprovalDialog } from "@/modules/clients/components/client-forms";
import { getClient } from "@/modules/clients/server/queries";
import { can } from "@/server/rbac/can";
import { requirePagePermission } from "@/server/session";

export const metadata: Metadata = { title: "Client" };

const APPROVAL = { pending: { label: "Waiting", tone: "marigold" }, approved: { label: "Approved", tone: "success" }, changes_requested: { label: "Changes asked", tone: "critical" } } as const;
const KIND: Record<string, string> = { bug: "Bug", change: "Change", idea: "Idea" };

export default async function ClientPage({ params }: PageProps<"/clients/[id]">) {
  const me = await requirePagePermission("project:view");
  const { id } = await params;
  const c = await getClient(me, id);
  if (!c) notFound();
  const manage = can(me, "project:invite_client");
  const active = c.projects.filter((p) => !p.completedAt);

  return (
    <div className="flex flex-col gap-6">
      <Link href="/clients" className="inline-flex items-center gap-1 text-sm font-semibold text-muted hover:text-text">
        <ArrowLeft className="size-4" /> Clients
      </Link>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageTitle eyebrow="Client">{c.name}</PageTitle>
        <div className="flex flex-wrap gap-2">
          {manage && <RequestApprovalDialog projects={active.map((p) => ({ id: p.id, name: p.name }))} />}
          {manage && (
            <Button size="sm" variant="secondary" asChild>
              <Link href={`/portal?client=${c.id}`}>
                <Eye /> Preview their portal
              </Link>
            </Button>
          )}
        </div>
      </div>

      {c.incidents.length > 0 && (
        <Card className="border-critical">
          <CardTitle>
            <span className="flex items-center gap-2 text-critical">
              <Siren className="size-5" /> Open emergencies
            </span>
          </CardTitle>
          <ul className="flex flex-col gap-4">
            {c.incidents.map((i) => (
              <li key={i.id}>
                <Link href="/chat/incident-room" className="font-semibold hover:underline">
                  {i.title}
                </Link>{" "}
                <Chip tone={i.shared ? "success" : "muted"}>{i.shared ? "Shared with client" : "Not shared"}</Chip>
                {i.shared && can(me, "incident:manage") ? (
                  <IncidentUpdateForm incidentId={i.id} clientId={c.id} />
                ) : !i.shared ? (
                  <p className="text-xs text-muted">Turn on “Share updates with client” in the emergency room to post updates here.</p>
                ) : null}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex flex-col gap-6">
          <Card>
            <CardTitle>Approvals</CardTitle>
            {c.approvals.length === 0 ? (
              <Empty>No approvals yet.</Empty>
            ) : (
              <ul className="flex flex-col">
                {c.approvals.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-start gap-3 border-b border-line py-2.5 last:border-0" data-testid="client-approval">
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">{a.title}</span>
                      <span className="text-xs text-muted">
                        {a.projectName} · asked by {a.by ?? "someone"} {timeAgo(a.createdAt)}
                        {a.respondedAt ? ` · answered ${timeAgo(a.respondedAt)}` : ""}
                      </span>
                      {a.comment && <span className="mt-1 block rounded-md bg-tint px-2 py-1 text-sm">“{a.comment}”</span>}
                    </span>
                    <Chip tone={APPROVAL[a.status].tone}>{APPROVAL[a.status].label}</Chip>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card>
            <CardTitle>Requests from the client</CardTitle>
            {c.requests.length === 0 ? (
              <Empty>No requests yet.</Empty>
            ) : (
              <ul className="flex flex-col">
                {c.requests.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center gap-3 border-b border-line py-2.5 last:border-0">
                    <Chip tone={r.kind === "bug" ? "critical" : r.kind === "idea" ? "marigold" : "tint"}>{KIND[r.kind] ?? r.kind}</Chip>
                    <span className="min-w-0 flex-1">
                      {r.taskId ? (
                        <Link href={`/projects/${r.projectId}?task=${r.taskId}`} className="font-semibold hover:underline">
                          {r.title}
                        </Link>
                      ) : (
                        <span className="font-semibold">{r.title}</span>
                      )}
                      <span className="block text-xs text-muted">
                        {r.by ?? "Client"} · {timeAgo(r.createdAt)}
                      </span>
                    </span>
                    <span className="text-xs">{r.status ?? "—"}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
        <div className="flex flex-col gap-6">
          <Card>
            <CardTitle>Projects</CardTitle>
            <ul className="flex flex-col gap-1.5">
              {c.projects.map((p) => (
                <li key={p.id}>
                  <Link href={`/projects/${p.id}`} className="font-semibold hover:underline">
                    {p.name}
                  </Link>
                  {p.completedAt && <span className="text-xs text-muted"> · finished</span>}
                </li>
              ))}
            </ul>
          </Card>
          <Card>
            <CardTitle>Contacts</CardTitle>
            {c.contacts.length === 0 && c.invites.length === 0 && <p className="mb-2 text-sm text-muted">Nobody from {c.name} has portal access yet.</p>}
            <ul className="mb-3 flex flex-col gap-2">
              {c.contacts.map((u) => (
                <li key={u.id} className="flex items-center gap-2 text-sm">
                  <Avatar name={u.name} src={u.image} size="sm" />
                  <span>
                    <span className="block font-semibold">{u.name}</span>
                    <span className="text-xs text-muted">{u.email}</span>
                  </span>
                </li>
              ))}
              {c.invites.map((i) => (
                <li key={i.id} className="text-sm text-muted">
                  {i.email} · invited
                </li>
              ))}
            </ul>
            {manage && <InviteContactForm clientId={c.id} />}
          </Card>
        </div>
      </div>
    </div>
  );
}
