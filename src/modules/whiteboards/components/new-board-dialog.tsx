"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { FormMessage, Input, Label, Select } from "@/components/ui/primitives";
import { TEMPLATES } from "@/lib/scene";
import { cn } from "@/lib/utils";
import { createBoard } from "../server/actions";

export function NewBoardDialog({ projects, defaultProjectId }: { projects: { id: string; name: string }[]; defaultProjectId?: string | null }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [tpl, setTpl] = useState("brainstorm");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus /> New board
        </Button>
      </DialogTrigger>
      <DialogContent title="New whiteboard" description="Start blank or from a template." className="max-w-xl">
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            start(async () => {
              const r = await createBoard({ title: String(f.get("title")), projectId: (f.get("projectId") as string) || null, template: tpl });
              if (!r.ok) return setError(r.error);
              router.push(`/whiteboards/${r.data!.id}`);
            });
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="wb-title">Name</Label>
              <Input id="wb-title" name="title" required placeholder="Spring campaign board" />
            </div>
            <div>
              <Label htmlFor="wb-project">Project</Label>
              <Select id="wb-project" name="projectId" defaultValue={defaultProjectId ?? ""}>
                <option value="">No project (whole studio)</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <fieldset>
            <legend className="mb-1.5 text-sm font-semibold">Template</legend>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" role="radiogroup">
              {Object.entries(TEMPLATES).map(([k, t]) => (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={tpl === k}
                  onClick={() => setTpl(k)}
                  className={cn("rounded-[var(--radius-control)] border-2 border-outline p-3 text-left", tpl === k ? "bg-marigold text-on-marigold shadow-hard-sm" : "bg-surface hover:bg-tint")}
                >
                  <span className="block font-semibold">{t.label}</span>
                  <span className="block text-xs text-muted">{t.hint}</span>
                </button>
              ))}
            </div>
          </fieldset>
          <FormMessage error={error} />
          <Button type="submit" disabled={pending} className="justify-self-end">
            {pending ? "Creating…" : "Create board"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
