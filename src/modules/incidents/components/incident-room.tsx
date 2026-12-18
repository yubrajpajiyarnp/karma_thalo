"use client";
import { useOptimistic, useState, useSyncExternalStore, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Eye, FileText, Phone, Plus, Siren } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { FormMessage, Input, Label, Select } from "@/components/ui/primitives";
import { useRealtime } from "@/lib/use-realtime";
import { cn } from "@/lib/utils";
import { acknowledgeIncident, addIncidentChecklistItem, pageSomeone, toggleIncidentChecklist, updateIncident } from "../server/actions";
import type { IncidentView } from "../server/queries";

const SEV = { sev1: "SEV-1 Critical", sev2: "SEV-2 Major", sev3: "SEV-3 Minor" } as const;
const STATE: Record<string, { label: string; cls: string }> = {
  seen: { label: "Seen", cls: "bg-success-bg text-success" },
  sent: { label: "Alerted", cls: "bg-surface text-text" },
  sms_sent: { label: "SMS sent", cls: "bg-warning-bg text-warning" },
  calling: { label: "Calling", cls: "bg-critical text-on-critical" },
  no_answer: { label: "No answer", cls: "bg-critical text-on-critical" },
};

// Re-render every 30s so "open for N min" stays current without a hydration mismatch.
const subscribeMinute = (cb: () => void) => {
  const t = setInterval(cb, 30_000);
  return () => clearInterval(t);
};
const useNow = () => useSyncExternalStore(subscribeMinute, () => Math.floor(Date.now() / 30_000) * 30_000, () => 0);

export function IncidentBanner({ incident, me }: { incident: IncidentView; me: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const now = useNow();
  useRealtime([`incident:${incident.id}`], () => router.refresh());
  const mine = incident.alerts.find((a) => a.userId === me);
  const seen = !!mine?.ackAt;
  const mins = now ? Math.max(0, Math.round((now - new Date(incident.startedAt).getTime()) / 60_000)) : null;
  const waiting = incident.alerts.filter((a) => !a.ackAt);

  return (
    <section aria-label="Active emergency" className={cn("border-b-2 border-outline px-4 py-3", incident.status === "mitigated" ? "bg-warning-bg text-warning" : "bg-critical text-on-critical")}>
      <div className="flex flex-wrap items-center gap-3">
        <Siren className="size-6 shrink-0 motion-safe:animate-pulse" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="label-mono text-[11px] opacity-90">
            {SEV[incident.severity]} emergency · {incident.status}
            {mins !== null && ` · open for ${mins} min`}
          </p>
          <h2 className="truncate font-display text-xl font-bold">{incident.title}</h2>
        </div>
        {seen ? (
          <span className="inline-flex h-10 items-center gap-2 rounded-[var(--radius-control)] border-2 border-outline bg-surface px-4 text-sm font-semibold text-text">
            <Check className="size-4" /> You&apos;ve seen this
          </span>
        ) : (
          <Button variant="marigold" disabled={pending} onClick={() => start(async () => void (await acknowledgeIncident(incident.id), router.refresh()))}>
            <Eye /> I&apos;ve seen this
          </Button>
        )}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
        <span className="font-mono text-xs font-semibold uppercase">
          Seen by {incident.seen} of {incident.alerts.length}
        </span>
        <span className="flex -space-x-1.5">
          {incident.alerts
            .filter((a) => a.ackAt)
            .slice(0, 10)
            .map((a) => (
              <Avatar key={a.userId} name={a.name} src={a.image} size="xs" />
            ))}
        </span>
        {waiting.length > 0 && (
          <span className="opacity-90">
            Still waiting on {waiting.slice(0, 3).map((w) => w.name.split(" ")[0]).join(", ")}
            {waiting.length > 3 ? ` and ${waiting.length - 3} more` : ""}.
          </span>
        )}
      </div>
    </section>
  );
}

export function IncidentPanel({ incident, people, canManage }: { incident: IncidentView; people: { id: string; name: string }[]; canManage: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [checklist, toggleLocal] = useOptimistic(incident.checklist, (list, id: string) => list.map((c) => (c.id === id ? { ...c, done: !c.done } : c)));
  const act = (fn: () => Promise<{ ok: boolean; error?: string }>) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) setError(r.error ?? "Something went wrong.");
      router.refresh();
    });

  return (
    <aside aria-label="Emergency details" className="flex w-full max-w-xs shrink-0 flex-col gap-5 overflow-y-auto border-l-2 border-outline bg-surface p-4">
      <h2 className="label-mono text-critical-text">Emergency</h2>
      <dl className="grid grid-cols-[80px_1fr] items-center gap-x-2 gap-y-2.5 text-sm">
        <dt className="label-mono text-[10px] text-muted">Severity</dt>
        <dd>
          {canManage ? (
            <Select aria-label="Severity" className="h-8 py-0 text-xs" value={incident.severity} onChange={(e) => act(() => updateIncident(incident.id, { severity: e.target.value as "sev1" }))}>
              {Object.entries(SEV).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </Select>
          ) : (
            SEV[incident.severity]
          )}
        </dd>
        <dt className="label-mono text-[10px] text-muted">Status</dt>
        <dd>
          {canManage ? (
            <Select aria-label="Status" className="h-8 py-0 text-xs" value={incident.status} onChange={(e) => act(() => updateIncident(incident.id, { status: e.target.value as "open" }))}>
              <option value="open">Open</option>
              <option value="mitigated">Mitigated</option>
              <option value="resolved">Resolved</option>
            </Select>
          ) : (
            <span className="capitalize">{incident.status}</span>
          )}
        </dd>
        <dt className="label-mono text-[10px] text-muted">Lead</dt>
        <dd>
          {canManage ? (
            <Select aria-label="Incident lead" className="h-8 py-0 text-xs" value={incident.leadId ?? ""} onChange={(e) => act(() => updateIncident(incident.id, { leadId: e.target.value }))}>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          ) : (
            (incident.lead?.name ?? "—")
          )}
        </dd>
        {incident.clientName && (
          <>
            <dt className="label-mono text-[10px] text-muted">Client</dt>
            <dd className="font-semibold">{incident.clientName}</dd>
          </>
        )}
        {incident.bugNumber && (
          <>
            <dt className="label-mono text-[10px] text-muted">Bug</dt>
            <dd>
              <Link href={`/bugs?q=BUG-${incident.bugNumber}`} className="font-mono font-semibold text-accent hover:underline">
                BUG-{incident.bugNumber}
              </Link>
            </dd>
          </>
        )}
        {incident.clientId && canManage && (
          <>
            <dt className="label-mono text-[10px] text-muted">Portal</dt>
            <dd>
              <label className="flex items-center gap-2 text-xs">
                <input type="checkbox" className="size-4 accent-[var(--accent)]" checked={incident.shareWithClient} onChange={(e) => act(() => updateIncident(incident.id, { shareWithClient: e.target.checked }))} />
                Show updates to the client
              </label>
            </dd>
          </>
        )}
      </dl>

      <section>
        <h3 className="label-mono mb-2 text-muted">Who&apos;s been alerted</h3>
        {!incident.escalationLive && <p className="mb-2 rounded-lg bg-tint px-2 py-1 text-[11px] text-muted">SMS and calls are logged only: Twilio isn&apos;t configured.</p>}
        <ul className="flex flex-col gap-1.5">
          {incident.alerts.map((a) => (
            <li key={a.userId} className="flex items-center gap-2 text-sm">
              <Avatar name={a.name} src={a.image} size="xs" />
              <span className="min-w-0 flex-1 truncate">
                {a.name.split(" ")[0]} {a.name.split(" ")[1]?.[0]}.
                {a.userId === incident.leadId && <span className="text-xs text-muted"> · lead</span>}
              </span>
              <span className={cn("rounded-full border border-outline px-2 font-mono text-[10px] font-semibold uppercase", STATE[a.state]?.cls)}>{STATE[a.state]?.label ?? a.state}</span>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h3 className="label-mono mb-2 text-muted">Pinned checklist</h3>
        <ul className="flex flex-col gap-1">
          {checklist.map((c) => (
            <li key={c.id}>
              <label className="flex cursor-pointer items-start gap-2 rounded-lg px-1 py-1 text-sm hover:bg-tint">
                <input type="checkbox" className="mt-0.5 size-4 accent-[var(--accent)]" checked={c.done} onChange={() =>
                    act(async () => {
                      toggleLocal(c.id);
                      return toggleIncidentChecklist(incident.id, c.id);
                    })
                  } />
                <span className={cn(c.done && "text-muted line-through")}>{c.text}</span>
              </label>
            </li>
          ))}
        </ul>
        <form
          className="mt-2 flex gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const text = String(new FormData(form).get("item"));
            act(async () => {
              const r = await addIncidentChecklistItem(incident.id, text);
              form.reset();
              return r;
            });
          }}
        >
          <Input name="item" aria-label="Add checklist item" placeholder="Add a step" className="h-8 text-sm" required />
          <Button type="submit" variant="secondary" size="icon" className="size-8" aria-label="Add">
            <Plus />
          </Button>
        </form>
      </section>

      <div className="flex flex-col gap-2">
        <PageDialog incidentId={incident.id} people={people} />
        {canManage && incident.status !== "resolved" && (
          <Button variant="critical" disabled={pending} onClick={() => confirm("Resolve this emergency? A post-mortem draft will be created.") && act(() => updateIncident(incident.id, { status: "resolved" }))}>
            <Check /> Resolve emergency
          </Button>
        )}
        {incident.postmortemDocId && (
          <Button variant="secondary" asChild>
            <Link href={`/docs/${incident.postmortemDocId}`}>
              <FileText /> Post-mortem draft
            </Link>
          </Button>
        )}
      </div>
      <FormMessage error={error} />
    </aside>
  );
}

function PageDialog({ incidentId, people }: { incidentId: string; people: { id: string; name: string }[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="secondary">
          <Phone /> Page someone else
        </Button>
      </DialogTrigger>
      <DialogContent title="Page someone" description="They get an urgent alert and an SMS straight away.">
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            const userId = String(new FormData(e.currentTarget).get("userId"));
            start(async () => {
              const r = await pageSomeone(incidentId, userId);
              if (!r.ok) return setError(r.error);
              setOpen(false);
              router.refresh();
            });
          }}
        >
          <div>
            <Label htmlFor="page-who">Who</Label>
            <Select id="page-who" name="userId">
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </div>
          <FormMessage error={error} />
          <Button type="submit" variant="critical" disabled={pending} className="w-fit">
            Page now
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
