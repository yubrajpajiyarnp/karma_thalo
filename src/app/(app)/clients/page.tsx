import type { Metadata } from "next";
import Link from "next/link";
import { Chip } from "@/components/ui/chip";
import { Empty, PageTitle } from "@/components/ui/primitives";
import { NewClientDialog } from "@/modules/clients/components/client-forms";
import { listClients } from "@/modules/clients/server/queries";
import { can } from "@/server/rbac/can";
import { requirePagePermission } from "@/server/session";

export const metadata: Metadata = { title: "Clients" };

export default async function ClientsPage() {
  const me = await requirePagePermission("project:view");
  const clients = await listClients(me);
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageTitle>Clients</PageTitle>
        {can(me, "project:create") && <NewClientDialog />}
      </div>
      <p className="-mt-4 text-muted">Each client gets a calm space of their own: progress, approvals, files and meetings. Internal comments never show there.</p>
      {clients.length === 0 ? (
        <Empty>No clients yet.</Empty>
      ) : (
        <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {clients.map((c) => (
            <li key={c.id}>
              <Link href={`/clients/${c.id}`} className="card flex h-full flex-col gap-3 p-5 transition-transform hover:-translate-y-0.5">
                <span className="flex items-center gap-3">
                  <span className="grid size-10 place-items-center rounded-[10px] border-2 border-outline bg-marigold text-on-marigold font-display text-lg font-bold" aria-hidden>
                    {c.name.slice(0, 1)}
                  </span>
                  <span className="font-display text-xl font-bold">{c.name}</span>
                </span>
                <span className="text-sm text-muted">
                  {c.projects} active {c.projects === 1 ? "project" : "projects"}
                  {c.done ? ` · ${c.done} finished` : ""} · {c.contacts} {c.contacts === 1 ? "contact" : "contacts"}
                </span>
                <span className="flex flex-wrap gap-1.5">
                  {c.pending > 0 && <Chip tone="marigold">{c.pending} awaiting approval</Chip>}
                  {c.requests > 0 && <Chip tone="tint">{c.requests} requests this month</Chip>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
