"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Play, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { FormMessage, Input, Label, Select, Textarea } from "@/components/ui/primitives";
import { createTestRun, deleteTestCase, saveTestCase } from "../server/actions";

type Project = { id: string; name: string };
export type CaseRow = { id: string; suite: string; title: string; steps: string; expected: string; projectId: string | null };

export function CaseDialog({ projects, suites, existing, defaultProjectId }: { projects: Project[]; suites: string[]; existing?: CaseRow; defaultProjectId?: string | null }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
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
          <Button variant="ghost" size="icon" aria-label={`Edit ${existing.title}`} className="size-8">
            <Pencil />
          </Button>
        ) : (
          <Button>
            <Plus /> New test case
          </Button>
        )}
      </DialogTrigger>
      <DialogContent title={existing ? "Edit test case" : "New test case"} description="Write steps a new teammate could follow without asking." className="max-w-xl">
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            start(async () => {
              const r = await saveTestCase({
                id: existing?.id,
                title: String(f.get("title")),
                suite: String(f.get("suite") ?? ""),
                steps: String(f.get("steps") ?? ""),
                expected: String(f.get("expected") ?? ""),
                projectId: (f.get("projectId") as string) || null,
              });
              if (!r.ok) return setError(r.error);
              setOpen(false);
              router.refresh();
            });
          }}
        >
          <div>
            <Label htmlFor="tc-title">Title</Label>
            <Input id="tc-title" name="title" required minLength={3} defaultValue={existing?.title} placeholder="Checkout with a saved card" />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="tc-suite">Suite</Label>
              <Input id="tc-suite" name="suite" list="tc-suites" defaultValue={existing?.suite} placeholder="Checkout" />
              <datalist id="tc-suites">
                {suites.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </div>
            <div>
              <Label htmlFor="tc-project">Project</Label>
              <Select id="tc-project" name="projectId" defaultValue={existing?.projectId ?? defaultProjectId ?? ""}>
                <option value="">All projects</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <div>
            <Label htmlFor="tc-steps">Steps (one per line)</Label>
            <Textarea id="tc-steps" name="steps" rows={4} defaultValue={existing?.steps} />
          </div>
          <div>
            <Label htmlFor="tc-expected">Expected result</Label>
            <Textarea id="tc-expected" name="expected" rows={2} defaultValue={existing?.expected} />
          </div>
          <FormMessage error={error} />
          <div className="flex justify-between gap-2">
            {existing ? (
              <Button
                type="button"
                variant="ghost"
                disabled={pending}
                onClick={() =>
                  confirm("Delete this test case and its results?") &&
                  start(async () => {
                    const r = await deleteTestCase(existing.id);
                    if (!r.ok) return setError(r.error);
                    setOpen(false);
                    router.refresh();
                  })
                }
              >
                <Trash2 /> Delete
              </Button>
            ) : (
              <span />
            )}
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Save case"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function NewRunDialog({ projects, suites, defaultProjectId }: { projects: Project[]; suites: string[]; defaultProjectId?: string | null }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="marigold">
          <Play /> Start a test run
        </Button>
      </DialogTrigger>
      <DialogContent title="Start a test run" description="Every matching case starts as untested. Work down the list and mark each one.">
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            start(async () => {
              const r = await createTestRun({
                name: String(f.get("name")),
                environment: String(f.get("environment") ?? ""),
                projectId: (f.get("projectId") as string) || null,
                suite: (f.get("suite") as string) || undefined,
              });
              if (!r.ok) return setError(r.error);
              setOpen(false);
              router.push(`/qa/runs/${r.data!.id}`);
            });
          }}
        >
          <div>
            <Label htmlFor="run-name">Name</Label>
            <Input id="run-name" name="name" required placeholder="Release 2.4 regression" />
          </div>
          <div>
            <Label htmlFor="run-env">Environment</Label>
            <Input id="run-env" name="environment" placeholder="Staging · iPhone 15 / Safari 18" />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="run-project">Project</Label>
              <Select id="run-project" name="projectId" defaultValue={defaultProjectId ?? ""}>
                <option value="">Any project</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="run-suite">Suite</Label>
              <Select id="run-suite" name="suite" defaultValue="">
                <option value="">All suites</option>
                {suites.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <FormMessage error={error} />
          <Button type="submit" disabled={pending} className="justify-self-end">
            {pending ? "Starting…" : "Start run"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
