"use client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FilePlus, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { FormMessage, Input, Label, Select } from "@/components/ui/primitives";
import { setFileClientVisible, uploadLibraryFiles } from "@/modules/files/server/actions";
import { createDoc } from "../server/actions";

type Project = { id: string; name: string };

export function NewDocDialog({ projects, defaultProjectId }: { projects: Project[]; defaultProjectId?: string | null }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button>
          <FilePlus /> New doc
        </Button>
      </DialogTrigger>
      <DialogContent title="New doc" description="Briefs, meeting notes, specs, post-mortems.">
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            start(async () => {
              const r = await createDoc({ title: String(f.get("title")), projectId: (f.get("projectId") as string) || null });
              if (!r.ok) return setError(r.error);
              router.push(`/docs/${r.data!.id}`);
            });
          }}
        >
          <div>
            <Label htmlFor="doc-title">Title</Label>
            <Input id="doc-title" name="title" required placeholder="Homepage brief" />
          </div>
          <div>
            <Label htmlFor="doc-project">Project</Label>
            <Select id="doc-project" name="projectId" defaultValue={defaultProjectId ?? ""}>
              <option value="">No project (whole studio)</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </div>
          <FormMessage error={error} />
          <Button type="submit" disabled={pending} className="justify-self-end">
            {pending ? "Creating…" : "Create doc"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function UploadFiles({ projects, defaultProjectId }: { projects: Project[]; defaultProjectId?: string | null }) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [msg, setMsg] = useState<{ error?: string; success?: string }>({});
  const [pending, start] = useTransition();
  return (
    <form
      ref={form}
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        start(async () => {
          const r = await uploadLibraryFiles(f);
          setMsg(r.ok ? { success: "Uploaded." } : { error: r.error });
          if (r.ok) {
            form.current?.reset();
            router.refresh();
          }
        });
      }}
    >
      <label className="flex flex-col gap-1 text-xs font-semibold">
        Files (up to 10 MB each)
        <input name="files" type="file" multiple required aria-label="Files to upload" className="text-sm file:mr-2 file:rounded-md file:border-2 file:border-outline file:bg-surface file:px-3 file:py-1.5 file:font-semibold" />
      </label>
      <Select name="projectId" aria-label="Upload to project" className="h-10 w-auto" defaultValue={defaultProjectId ?? ""}>
        <option value="">Whole studio</option>
        {projects.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </Select>
      <Button type="submit" disabled={pending}>
        <Upload /> {pending ? "Uploading…" : "Upload"}
      </Button>
      <FormMessage error={msg.error} success={msg.success} />
    </form>
  );
}

export function ClientVisibleToggle({ id, visible, name }: { id: string; visible: boolean; name: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <input
      type="checkbox"
      className="size-4 accent-[var(--accent)]"
      aria-label={`Show ${name} to the client`}
      checked={visible}
      disabled={pending}
      onChange={(e) => start(async () => void (await setFileClientVisible(id, e.target.checked), router.refresh()))}
    />
  );
}
