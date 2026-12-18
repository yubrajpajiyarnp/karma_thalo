"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { FormMessage, Input, Label, Select, Textarea } from "@/components/ui/primitives";
import { toInputDateTime } from "@/lib/format";
import { PROJECT_TEMPLATES } from "@/modules/projects/templates";
import { addLeadNote, convertLead, deleteLead, updateLead } from "../server/actions";
import { StatusPicker } from "./leads";

type Status = "not_satisfied" | "satisfied" | "willing";

export function LeadEditor({
  lead,
  people,
  canConvert,
}: {
  lead: { id: string; status: Status; ownerId: string | null; followUpAt: Date | null; notes: string | null; businessName: string; convertedClientId: string | null };
  people: { id: string; name: string }[];
  canConvert: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>(lead.status);

  const save = (patch: Parameters<typeof updateLead>[1], msg = "Saved.") =>
    start(async () => {
      const r = await updateLead(lead.id, patch);
      if (!r.ok) return setError(r.error);
      setError(null);
      setOk(msg);
      router.refresh();
    });

  return (
    <div className="flex flex-col gap-5">
      <div>
        <span className="label-mono mb-1.5 block text-muted">Client status</span>
        <StatusPicker
          name="lead-status"
          value={status}
          onChange={(s) => {
            setStatus(s);
            save({ status: s }, "Status updated.");
          }}
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <Label htmlFor="le-owner">Owner</Label>
          <Select id="le-owner" defaultValue={lead.ownerId ?? ""} onChange={(e) => save({ ownerId: e.target.value })}>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor="le-follow">Next follow-up</Label>
          <Input
            id="le-follow"
            type="datetime-local"
            defaultValue={toInputDateTime(lead.followUpAt)}
            onBlur={(e) => {
              const v = e.target.value ? new Date(e.target.value).toISOString() : null;
              if (v !== (lead.followUpAt ? new Date(lead.followUpAt).toISOString() : null)) save({ followUpAt: v }, "Follow-up moved.");
            }}
          />
        </div>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const form = e.currentTarget;
          start(async () => {
            const r = await addLeadNote(lead.id, String(f.get("note")));
            if (!r.ok) return setError(r.error);
            form.reset();
            router.refresh();
          });
        }}
        className="flex flex-col gap-2"
      >
        <Label htmlFor="le-note">Log a call or note</Label>
        <Textarea id="le-note" name="note" rows={2} required placeholder="Called, wants a quote by Friday…" />
        <Button type="submit" variant="secondary" size="sm" className="w-fit" disabled={pending}>
          Add to history
        </Button>
      </form>
      <FormMessage error={error} success={ok} />

      {canConvert && !lead.convertedClientId && (
        <details className="rounded-xl border-2 border-outline p-4">
          <summary className="cursor-pointer font-display font-bold">Convert to a client</summary>
          <form
            className="mt-3 grid gap-3 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              start(async () => {
                const r = await convertLead(lead.id, { name: String(f.get("project") || "") || undefined, template: String(f.get("template")) });
                if (!r.ok) return setError(r.error);
                router.push(r.data?.projectId ? `/projects/${r.data.projectId}` : "/projects");
              });
            }}
          >
            <div>
              <Label htmlFor="cv-name">First project (optional)</Label>
              <Input id="cv-name" name="project" defaultValue={`${lead.businessName} website`} />
            </div>
            <div>
              <Label htmlFor="cv-tpl">Template</Label>
              <Select id="cv-tpl" name="template" defaultValue="website">
                {Object.entries(PROJECT_TEMPLATES).map(([k, t]) => (
                  <option key={k} value={k}>
                    {t.label}
                  </option>
                ))}
              </Select>
            </div>
            <Button type="submit" disabled={pending} className="w-fit sm:col-span-2">
              Create client{pending ? "…" : ""}
            </Button>
          </form>
        </details>
      )}
      <Button
        variant="ghost"
        size="sm"
        className="w-fit text-critical-text"
        onClick={() => {
          if (!confirm(`Delete the lead for ${lead.businessName}? Its history goes too.`)) return;
          start(async () => {
            const r = await deleteLead(lead.id);
            if (!r.ok) return setError(r.error);
            router.push("/calendar");
          });
        }}
      >
        Delete lead
      </Button>
    </div>
  );
}
