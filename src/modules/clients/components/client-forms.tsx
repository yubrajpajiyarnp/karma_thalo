"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Copy, Plus, Send, Stamp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { FormMessage, Input, Label, Select, Textarea } from "@/components/ui/primitives";
import { createClient, inviteClientContact, postIncidentUpdate, requestApproval } from "../server/actions";

export function NewClientDialog() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button>
          <Plus /> New client
        </Button>
      </DialogTrigger>
      <DialogContent title="New client" description="Add a client, then link projects and invite their contacts.">
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            const name = String(new FormData(e.currentTarget).get("name"));
            start(async () => {
              const r = await createClient(name);
              if (!r.ok) return setError(r.error);
              router.push(`/clients/${r.data!.id}`);
            });
          }}
        >
          <div>
            <Label htmlFor="cl-name">Client name</Label>
            <Input id="cl-name" name="name" required placeholder="Lumen Coffee" />
          </div>
          <FormMessage error={error} />
          <Button type="submit" disabled={pending} className="justify-self-end">
            Create client
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function RequestApprovalDialog({ projects }: { projects: { id: string; name: string }[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" disabled={!projects.length}>
          <Stamp /> Ask for approval
        </Button>
      </DialogTrigger>
      <DialogContent title="Ask the client to approve" description="They see it on their portal home and get an email.">
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            start(async () => {
              const r = await requestApproval({ projectId: String(f.get("projectId")), title: String(f.get("title")), description: String(f.get("description") ?? ""), link: String(f.get("link") ?? "") });
              if (!r.ok) return setError(r.error);
              setOpen(false);
              router.refresh();
            });
          }}
        >
          <div>
            <Label htmlFor="ap-project">Project</Label>
            <Select id="ap-project" name="projectId">
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="ap-title">What needs approving?</Label>
            <Input id="ap-title" name="title" required placeholder="Homepage hero, final version" />
          </div>
          <div>
            <Label htmlFor="ap-desc">Note for the client (optional)</Label>
            <Textarea id="ap-desc" name="description" rows={2} />
          </div>
          <div>
            <Label htmlFor="ap-link">Link to preview (optional)</Label>
            <Input id="ap-link" name="link" type="url" placeholder="https://…" />
          </div>
          <FormMessage error={error} />
          <Button type="submit" disabled={pending} className="justify-self-end">
            <Send /> Send
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function InviteContactForm({ clientId }: { clientId: string }) {
  const router = useRouter();
  const [msg, setMsg] = useState<{ error?: string; url?: string }>({});
  const [pending, start] = useTransition();
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const email = String(new FormData(form).get("email"));
        start(async () => {
          const r = await inviteClientContact(clientId, email);
          if (!r.ok) return setMsg({ error: r.error });
          form.reset();
          setMsg({ url: r.data!.url });
          router.refresh();
        });
      }}
    >
      <div className="flex gap-2">
        <Input name="email" type="email" required aria-label="Contact email" placeholder="name@client.com" />
        <Button type="submit" size="md" disabled={pending}>
          Invite
        </Button>
      </div>
      <FormMessage error={msg.error} />
      {msg.url && (
        <p className="flex items-center gap-2 text-xs text-muted">
          Invite emailed. Link:{" "}
          <button type="button" className="inline-flex items-center gap-1 font-semibold text-accent underline" onClick={() => navigator.clipboard.writeText(msg.url!)}>
            <Copy className="size-3" /> copy
          </button>
        </p>
      )}
    </form>
  );
}

export function IncidentUpdateForm({ incidentId, clientId }: { incidentId: string; clientId: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className="mt-2 flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const body = String(new FormData(form).get("body"));
        start(async () => {
          const r = await postIncidentUpdate(incidentId, clientId, body);
          if (!r.ok) return setError(r.error);
          form.reset();
          setError(null);
          router.refresh();
        });
      }}
    >
      <Textarea name="body" rows={2} aria-label="Update for the client" placeholder="We found the cause and a fix is going out within the hour." required />
      <FormMessage error={error} />
      <Button size="sm" type="submit" disabled={pending} className="self-start">
        <Send /> Post update to client
      </Button>
    </form>
  );
}
