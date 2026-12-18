"use client";
import { SEV_HELP } from "@/modules/bugs/severity";
import { useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { FormMessage, Input, Label, Select, Textarea } from "@/components/ui/primitives";
import { createBug } from "../server/actions";

export type BugPrefill = { title?: string; steps?: string; expected?: string; actual?: string; environment?: string; projectId?: string | null; severity?: string };

export function BugForm({
  projects,
  people,
  prefill,
  onCreated,
  submitLabel = "Report bug",
}: {
  projects: { id: string; name: string }[];
  people: { id: string; name: string }[];
  prefill?: BugPrefill;
  onCreated: (bug: { id: string; number: number }) => void;
  submitLabel?: string;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className="grid max-h-[72vh] gap-3 overflow-y-auto pr-1 sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        start(async () => {
          const r = await createBug(f);
          if (!r.ok) return setError(r.error);
          onCreated(r.data!);
        });
      }}
    >
      <div className="sm:col-span-2">
        <Label htmlFor="bug-title">What&apos;s broken?</Label>
        <Input id="bug-title" name="title" required minLength={3} defaultValue={prefill?.title} placeholder="Checkout button does nothing on Safari" />
      </div>
      <div>
        <Label htmlFor="bug-sev">Severity</Label>
        <Select id="bug-sev" name="severity" defaultValue={prefill?.severity ?? "medium"}>
          {Object.entries(SEV_HELP).map(([k, v]) => (
            <option key={k} value={k}>
              {k[0]!.toUpperCase() + k.slice(1)} · {v}
            </option>
          ))}
        </Select>
      </div>
      <div>
        <Label htmlFor="bug-pri">Priority</Label>
        <Select id="bug-pri" name="priority" defaultValue="3">
          <option value="1">P1 · drop everything</option>
          <option value="2">P2 · this sprint</option>
          <option value="3">P3 · soon</option>
          <option value="4">P4 · someday</option>
        </Select>
      </div>
      <div>
        <Label htmlFor="bug-project">Project</Label>
        <Select id="bug-project" name="projectId" defaultValue={prefill?.projectId ?? ""}>
          <option value="">No project</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
      </div>
      <div>
        <Label htmlFor="bug-who">Assign to</Label>
        <Select id="bug-who" name="assigneeId" defaultValue="">
          <option value="">Nobody yet</option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
      </div>
      <div className="sm:col-span-2">
        <Label htmlFor="bug-env">Environment</Label>
        <Input id="bug-env" name="environment" defaultValue={prefill?.environment} placeholder="Production · iPhone 15 / Safari 18" />
      </div>
      <div className="sm:col-span-2">
        <Label htmlFor="bug-steps">Steps to reproduce</Label>
        <Textarea id="bug-steps" name="steps" rows={3} defaultValue={prefill?.steps} placeholder={"1. Open the cart\n2. Tap Pay\n3. Nothing happens"} />
      </div>
      <div>
        <Label htmlFor="bug-exp">Expected</Label>
        <Textarea id="bug-exp" name="expected" rows={2} defaultValue={prefill?.expected} />
      </div>
      <div>
        <Label htmlFor="bug-act">Actual</Label>
        <Textarea id="bug-act" name="actual" rows={2} defaultValue={prefill?.actual} />
      </div>
      <div className="sm:col-span-2">
        <Label htmlFor="bug-shots">Screenshots</Label>
        <input id="bug-shots" name="screenshots" type="file" accept="image/png,image/jpeg,image/webp,image/gif" multiple className="block w-full text-sm file:mr-3 file:rounded-lg file:border-2 file:border-outline file:bg-surface file:px-3 file:py-1.5 file:font-semibold" />
      </div>
      <div className="flex items-center justify-between gap-3 sm:col-span-2">
        <FormMessage error={error} />
        <Button type="submit" disabled={pending} className="ml-auto">
          {pending ? "Saving…" : submitLabel}
        </Button>
      </div>
    </form>
  );
}

export function ReportBugDialog({ projects, people, defaultProjectId }: { projects: { id: string; name: string }[]; people: { id: string; name: string }[]; defaultProjectId?: string | null }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus /> Report a bug
        </Button>
      </DialogTrigger>
      <DialogContent title="Report a bug" description="Critical bugs alert the project lead and admins straight away." className="max-w-2xl">
        {open && (
          <BugForm
            projects={projects}
            people={people}
            prefill={{ projectId: defaultProjectId }}
            onCreated={(b) => {
              setOpen(false);
              const q = new URLSearchParams(sp);
              q.delete("severity");
              q.set("bug", b.id);
              router.push(`${pathname}?${q}`);
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
