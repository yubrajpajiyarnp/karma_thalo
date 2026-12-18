"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus, Trash2, X, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { FormMessage, Input, Label, Select } from "@/components/ui/primitives";
import { ACTIONS, humanize, TRIGGERS, type ActionType } from "@/lib/catalog";
import { deleteAutomation, saveAutomation, setAutomationEnabled } from "../server/automation-actions";

type Cond = { field: string; op: "eq" | "neq"; value: string };
type Act = { type: ActionType; params: Record<string, string> };
export type AutomationRow = { id: string; name: string; trigger: string; conditions: Cond[]; actions: { type: string; params: Record<string, string> }[]; enabled: boolean; runCount: number; lastRun: string | null };

export function describeRule(r: Pick<AutomationRow, "trigger" | "conditions" | "actions">) {
  const t = TRIGGERS.find((x) => x.value === r.trigger);
  const when = t?.label ?? r.trigger;
  const ifs = r.conditions.map((c) => `${t?.fields.find((f) => f.key === c.field)?.label ?? c.field} ${c.op === "eq" ? "is" : "is not"} ${humanize(c.value)}`);
  const thens = r.actions.map((a) => {
    const spec = ACTIONS.find((x) => x.value === a.type);
    const p = spec?.param ? ` (${a.params[spec.param.key]})` : "";
    return `${spec?.label ?? a.type}${p}`;
  });
  return { when, ifs, thens };
}

export function AutomationDialog({ existing, roles }: { existing?: AutomationRow; roles: { key: string; name: string }[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(existing?.name ?? "");
  const [trigger, setTrigger] = useState(existing?.trigger ?? TRIGGERS[0]!.value);
  const [conds, setConds] = useState<Cond[]>(existing?.conditions ?? []);
  const [acts, setActs] = useState<Act[]>((existing?.actions as Act[]) ?? [{ type: "notify_project_lead", params: {} }]);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const t = TRIGGERS.find((x) => x.value === trigger)!;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    start(async () => {
      const r = await saveAutomation({ id: existing?.id, name, trigger, conditions: conds, actions: acts });
      if (!r.ok) return setError(r.error);
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        setError(null);
      }}
    >
      <DialogTrigger asChild>
        {existing ? (
          <Button size="icon" variant="ghost" className="size-8" aria-label={`Edit ${existing.name}`}>
            <Pencil />
          </Button>
        ) : (
          <Button>
            <Plus /> New automation
          </Button>
        )}
      </DialogTrigger>
      <DialogContent title={existing ? "Edit automation" : "New automation"} description="When something happens, if it matches, then do this." className="max-w-2xl">
        <form onSubmit={submit} className="flex max-h-[72vh] flex-col gap-4 overflow-y-auto pr-1">
          <div>
            <Label htmlFor="au-name">Name</Label>
            <Input id="au-name" value={name} onChange={(e) => setName(e.target.value)} required placeholder="Critical bug → incident room" />
          </div>

          <fieldset className="rounded-[var(--radius-control)] border-2 border-outline p-3">
            <legend className="label-mono px-1">When</legend>
            <Select
              aria-label="Trigger"
              value={trigger}
              onChange={(e) => {
                setTrigger(e.target.value as typeof trigger);
                setConds([]);
              }}
            >
              {TRIGGERS.map((x) => (
                <option key={x.value} value={x.value}>
                  {x.label}
                </option>
              ))}
            </Select>
          </fieldset>

          <fieldset className="rounded-[var(--radius-control)] border-2 border-outline p-3">
            <legend className="label-mono px-1">If (optional)</legend>
            {conds.length === 0 && <p className="mb-2 text-sm text-muted">Runs every time. Add a condition to narrow it down.</p>}
            {conds.map((c, i) => {
              const f = t.fields.find((x) => x.key === c.field);
              const set = (patch: Partial<Cond>) => setConds((cs) => cs.map((x, j) => (j === i ? { ...x, ...patch } : x)));
              return (
                <div key={i} className="mb-2 flex flex-wrap items-center gap-2">
                  <Select aria-label="Field" className="w-36" value={c.field} onChange={(e) => set({ field: e.target.value, value: t.fields.find((x) => x.key === e.target.value)?.values?.[0] ?? "" })}>
                    {t.fields.map((x) => (
                      <option key={x.key} value={x.key}>
                        {x.label}
                      </option>
                    ))}
                  </Select>
                  <Select aria-label="Operator" className="w-28" value={c.op} onChange={(e) => set({ op: e.target.value as Cond["op"] })}>
                    <option value="eq">is</option>
                    <option value="neq">is not</option>
                  </Select>
                  {f?.values ? (
                    <Select aria-label="Value" className="w-40" value={c.value} onChange={(e) => set({ value: e.target.value })}>
                      {f.values.map((v) => (
                        <option key={v} value={v}>
                          {humanize(v)}
                        </option>
                      ))}
                    </Select>
                  ) : (
                    <Input aria-label="Value" className="w-40" value={c.value} onChange={(e) => set({ value: e.target.value })} placeholder="Done" />
                  )}
                  <Button type="button" size="icon" variant="ghost" className="size-8" aria-label="Remove condition" onClick={() => setConds((cs) => cs.filter((_, j) => j !== i))}>
                    <X />
                  </Button>
                </div>
              );
            })}
            {t.fields.length > 0 && conds.length < 5 && (
              <Button type="button" size="sm" variant="secondary" onClick={() => setConds((cs) => [...cs, { field: t.fields[0]!.key, op: "eq", value: t.fields[0]!.values?.[0] ?? "" }])}>
                <Plus /> Add condition
              </Button>
            )}
          </fieldset>

          <fieldset className="rounded-[var(--radius-control)] border-2 border-outline p-3">
            <legend className="label-mono px-1">Then</legend>
            {acts.map((a, i) => {
              const spec = ACTIONS.find((x) => x.value === a.type)!;
              const set = (patch: Partial<Act>) => setActs((as) => as.map((x, j) => (j === i ? { ...x, ...patch } : x)));
              return (
                <div key={i} className="mb-2 flex flex-wrap items-center gap-2">
                  <Select aria-label="Action" className="w-64" value={a.type} onChange={(e) => set({ type: e.target.value as ActionType, params: {} })}>
                    {ACTIONS.map((x) => (
                      <option key={x.value} value={x.value}>
                        {x.label}
                      </option>
                    ))}
                  </Select>
                  {spec.param?.key === "role" ? (
                    <Select aria-label="Role" className="w-40" value={a.params.role ?? ""} onChange={(e) => set({ params: { role: e.target.value } })}>
                      <option value="">Pick a role</option>
                      {roles.map((r) => (
                        <option key={r.key} value={r.key}>
                          {r.name}
                        </option>
                      ))}
                    </Select>
                  ) : spec.param ? (
                    <Input aria-label={spec.param.label} className="w-40" value={a.params[spec.param.key] ?? ""} placeholder={spec.param.placeholder} onChange={(e) => set({ params: { [spec.param!.key]: e.target.value } })} />
                  ) : null}
                  {acts.length > 1 && (
                    <Button type="button" size="icon" variant="ghost" className="size-8" aria-label="Remove step" onClick={() => setActs((as) => as.filter((_, j) => j !== i))}>
                      <X />
                    </Button>
                  )}
                </div>
              );
            })}
            {acts.length < 5 && (
              <Button type="button" size="sm" variant="secondary" onClick={() => setActs((as) => [...as, { type: "post_incident_room", params: {} }])}>
                <Plus /> Add step
              </Button>
            )}
          </fieldset>

          <FormMessage error={error} />
          <div className="flex justify-end">
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Save automation"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function AutomationCard({ rule, roles }: { rule: AutomationRow; roles: { key: string; name: string }[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const d = describeRule(rule);
  return (
    <li className="card flex flex-col gap-3 p-5" data-testid="automation">
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-full border-2 border-outline bg-marigold text-on-marigold">
          <Zap className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-display text-lg font-bold">{rule.name}</p>
          <p className="font-mono text-[11px] text-muted">
            Ran {rule.runCount} {rule.runCount === 1 ? "time" : "times"}
            {rule.lastRun ? ` · last ${rule.lastRun}` : ""}
          </p>
        </div>
        <label className="flex items-center gap-2 text-sm font-semibold">
          <input
            type="checkbox"
            role="switch"
            className="size-5 accent-[var(--accent)]"
            checked={rule.enabled}
            disabled={pending}
            aria-label={`${rule.name} on`}
            onChange={(e) => start(async () => void (await setAutomationEnabled(rule.id, e.target.checked), router.refresh()))}
          />
          {rule.enabled ? "On" : "Off"}
        </label>
        <AutomationDialog existing={rule} roles={roles} />
        <Button
          size="icon"
          variant="ghost"
          className="size-8"
          aria-label={`Delete ${rule.name}`}
          disabled={pending}
          onClick={() => confirm(`Delete “${rule.name}”?`) && start(async () => void (await deleteAutomation(rule.id), router.refresh()))}
        >
          <Trash2 />
        </Button>
      </div>
      <ol className="flex flex-col gap-1.5 text-sm">
        <li className="flex flex-wrap items-center gap-2">
          <Chip tone="tint">When</Chip> {d.when}
        </li>
        {d.ifs.length > 0 && (
          <li className="flex flex-wrap items-center gap-2">
            <Chip tone="warning">If</Chip> {d.ifs.join(" and ")}
          </li>
        )}
        <li className="flex flex-wrap items-center gap-2">
          <Chip tone="accent">Then</Chip> {d.thens.join(", then ")}
        </li>
      </ol>
    </li>
  );
}
