"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CurrencySelect } from "@/components/ui/currency-select";
import { FormMessage, Input, Label, Select } from "@/components/ui/primitives";
import { asCurrency, type Currency } from "@/lib/currency";
import { celebrate } from "@/lib/confetti";
import { toInputDate } from "@/lib/format";
import { updateProject } from "../server/actions";

export function ProjectSettings({
  project,
  people,
  clients,
  seesValue,
  canEdit,
}: {
  project: { id: string; name: string; state: string; valueCents: number | null; currency: string; dueDate: Date | null; leadId: string | null; clientId: string | null; completionOverride: number | null };
  people: { id: string; name: string }[];
  clients: { id: string; name: string }[];
  seesValue: boolean;
  canEdit: boolean;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const save = (patch: Parameters<typeof updateProject>[1]) =>
    start(async () => {
      const r = await updateProject(project.id, patch);
      setError(r.ok ? null : r.error);
      if (r.ok && patch.state === "done") celebrate();
      router.refresh();
    });
  const d = !canEdit || pending;
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <Label htmlFor="ps-name">Name</Label>
        <Input id="ps-name" defaultValue={project.name} disabled={d} onBlur={(e) => e.target.value !== project.name && save({ name: e.target.value })} />
      </div>
      <div>
        <Label htmlFor="ps-state">State</Label>
        <Select id="ps-state" value={project.state} disabled={d} onChange={(e) => save({ state: e.target.value as "on_track" })}>
          <option value="on_track">On track</option>
          <option value="at_risk">At risk</option>
          <option value="critical">Critical</option>
          <option value="on_hold">On hold</option>
          <option value="done">Done</option>
        </Select>
      </div>
      <div>
        <Label htmlFor="ps-due">Due</Label>
        <Input id="ps-due" type="date" defaultValue={toInputDate(project.dueDate)} disabled={d} onChange={(e) => save({ dueDate: e.target.value || null })} />
      </div>
      <div>
        <Label htmlFor="ps-lead">Lead</Label>
        <Select id="ps-lead" value={project.leadId ?? ""} disabled={d} onChange={(e) => save({ leadId: e.target.value })}>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
      </div>
      <div>
        <Label htmlFor="ps-client">Client</Label>
        <Select id="ps-client" value={project.clientId ?? ""} disabled={d} onChange={(e) => save({ clientId: e.target.value || null })}>
          <option value="">Internal</option>
          {clients.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
      </div>
      {seesValue && (
        <div>
          <Label htmlFor="ps-value">Value</Label>
          <div className="flex gap-2">
            <CurrencySelect value={asCurrency(project.currency)} disabled={d} onChange={(e) => save({ currency: e.target.value as Currency })} />
            <Input id="ps-value" type="number" min={0} className="min-w-0" defaultValue={project.valueCents != null ? project.valueCents / 100 : ""} disabled={d} onBlur={(e) => save({ value: e.target.value === "" ? null : Number(e.target.value) })} />
          </div>
        </div>
      )}
      <div>
        <Label htmlFor="ps-comp">Completion override (%)</Label>
        <Input id="ps-comp" type="number" min={0} max={100} placeholder="Auto from tasks" defaultValue={project.completionOverride ?? ""} disabled={d} onBlur={(e) => save({ completionOverride: e.target.value === "" ? null : Number(e.target.value) })} />
      </div>
      <div className="sm:col-span-2">
        <FormMessage error={error} />
      </div>
    </div>
  );
}
