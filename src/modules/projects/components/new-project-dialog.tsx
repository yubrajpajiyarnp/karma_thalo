"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { FormMessage, Input, Label, Select } from "@/components/ui/primitives";
import { CurrencySelect } from "@/components/ui/currency-select";
import type { Currency } from "@/lib/currency";
import { PROJECT_TEMPLATES } from "../templates";
import { createProject } from "../server/actions";

export function NewProjectDialog({ clients, people, seesValue, currency }: { clients: { id: string; name: string }[]; people: { id: string; name: string }[]; seesValue: boolean; currency: Currency }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus /> New project
        </Button>
      </DialogTrigger>
      <DialogContent title="New project" description="Pick a template to start with stages and tasks already in place.">
        <form
          className="grid gap-4 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            start(async () => {
              const r = await createProject({
                name: String(f.get("name")),
                clientId: String(f.get("clientId") || "") || null,
                leadId: String(f.get("leadId") || "") || null,
                value: f.get("value") ? Number(f.get("value")) : null,
                currency: (String(f.get("currency") || "") || undefined) as Currency | undefined,
                dueDate: String(f.get("dueDate") || "") || null,
                template: f.get("template") as "blank",
              });
              if (!r.ok) return setError(r.error);
              setOpen(false);
              router.push(`/projects/${r.data}`);
            });
          }}
        >
          <div className="sm:col-span-2">
            <Label htmlFor="np-name">Name</Label>
            <Input id="np-name" name="name" required placeholder="Website rebuild" />
          </div>
          <div>
            <Label htmlFor="np-client">Client</Label>
            <Select id="np-client" name="clientId" defaultValue="">
              <option value="">Internal</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="np-lead">Lead</Label>
            <Select id="np-lead" name="leadId" defaultValue="">
              <option value="">Me</option>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </div>
          {seesValue && (
            <div>
              <Label htmlFor="np-value">Value</Label>
              <div className="flex gap-2">
                <CurrencySelect name="currency" defaultValue={currency} />
                <Input id="np-value" name="value" type="number" min={0} step={100} placeholder="250000" className="min-w-0" />
              </div>
            </div>
          )}
          <div>
            <Label htmlFor="np-due">Due</Label>
            <Input id="np-due" name="dueDate" type="date" />
          </div>
          <div className="sm:col-span-2">
            <Label htmlFor="np-tpl">Template</Label>
            <Select id="np-tpl" name="template" defaultValue="website">
              {Object.entries(PROJECT_TEMPLATES).map(([k, t]) => (
                <option key={k} value={k}>
                  {t.label}
                  {t.stages.length ? ` · ${t.stages.join(" → ")}` : ""}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex flex-col gap-2 sm:col-span-2">
            <FormMessage error={error} />
            <Button type="submit" disabled={pending}>
              {pending ? "Creating…" : "Create project"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
