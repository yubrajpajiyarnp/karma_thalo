"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Bug, Check, ExternalLink, Lightbulb, PencilLine, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormMessage, Input, Label, Select, Textarea } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import { createClientRequest, respondToApproval } from "../server/actions";

export function ApprovalCard({ a, disabled }: { a: { id: string; title: string; description: string | null; link: string | null; meta: string }; disabled: boolean }) {
  const router = useRouter();
  const [mode, setMode] = useState<"idle" | "changes">("idle");
  const [comment, setComment] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const send = (decision: "approved" | "changes_requested") =>
    start(async () => {
      const r = await respondToApproval({ id: a.id, decision, comment: comment || undefined });
      if (!r.ok) return setError(r.error);
      router.refresh();
    });
  return (
    <li className="flex flex-col gap-3 rounded-[var(--radius-control)] border-2 border-outline bg-surface p-4" data-testid="approval">
      <div>
        <p className="font-semibold">{a.title}</p>
        <p className="text-xs text-muted">{a.meta}</p>
        {a.description && <p className="mt-1 text-sm">{a.description}</p>}
        {a.link && (
          <a href={a.link} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1 text-sm font-semibold text-accent underline">
            Open preview <ExternalLink className="size-3.5" />
          </a>
        )}
      </div>
      {mode === "changes" && (
        <div>
          <Label htmlFor={`ch-${a.id}`}>What should change?</Label>
          <Textarea id={`ch-${a.id}`} rows={3} value={comment} onChange={(e) => setComment(e.target.value)} autoFocus />
        </div>
      )}
      <FormMessage error={error} />
      <div className="flex flex-wrap gap-2">
        {mode === "idle" ? (
          <>
            <Button size="sm" disabled={disabled || pending} onClick={() => send("approved")}>
              <Check /> Approve
            </Button>
            <Button size="sm" variant="secondary" disabled={disabled || pending} onClick={() => setMode("changes")}>
              Request changes
            </Button>
          </>
        ) : (
          <>
            <Button size="sm" disabled={disabled || pending || !comment.trim()} onClick={() => send("changes_requested")}>
              <Send /> Send to the team
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setMode("idle")}>
              Cancel
            </Button>
          </>
        )}
      </div>
    </li>
  );
}

const KINDS = [
  { k: "bug", label: "Report a bug", icon: Bug, title: "What's broken?", placeholder: "The menu page doesn't load on my phone" },
  { k: "change", label: "Change request", icon: PencilLine, title: "What should change?", placeholder: "Make the opening hours bigger" },
  { k: "idea", label: "Share an idea", icon: Lightbulb, title: "Your idea", placeholder: "A gift-card page for the holidays" },
] as const;

export function RequestForm({ projects, disabled }: { projects: { id: string; name: string }[]; disabled: boolean }) {
  const router = useRouter();
  const [kind, setKind] = useState<(typeof KINDS)[number]["k"]>("bug");
  const [msg, setMsg] = useState<{ error?: string; success?: string }>({});
  const [pending, start] = useTransition();
  const k = KINDS.find((x) => x.k === kind)!;
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const f = new FormData(form);
        start(async () => {
          const r = await createClientRequest({ projectId: String(f.get("projectId")), kind, title: String(f.get("title")), body: String(f.get("body") ?? "") });
          if (!r.ok) return setMsg({ error: r.error });
          form.reset();
          setMsg({ success: "Sent. It's on the team's board now; you'll see progress under Recent updates." });
          router.refresh();
        });
      }}
    >
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Kind of request">
        {KINDS.map((x) => (
          <button
            key={x.k}
            type="button"
            role="radio"
            aria-checked={kind === x.k}
            onClick={() => setKind(x.k)}
            className={cn("inline-flex items-center gap-1.5 rounded-[var(--radius-control)] border-2 border-outline px-3 py-1.5 text-sm font-semibold", kind === x.k ? "bg-marigold text-on-marigold shadow-hard-sm" : "bg-surface hover:bg-tint")}
          >
            <x.icon className="size-4" /> {x.label}
          </button>
        ))}
      </div>
      {projects.length > 1 && (
        <div>
          <Label htmlFor="rq-project">Project</Label>
          <Select id="rq-project" name="projectId">
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </div>
      )}
      {projects.length === 1 && <input type="hidden" name="projectId" value={projects[0]!.id} />}
      <div>
        <Label htmlFor="rq-title">{k.title}</Label>
        <Input id="rq-title" name="title" required minLength={3} placeholder={k.placeholder} />
      </div>
      <div>
        <Label htmlFor="rq-body">Details (optional)</Label>
        <Textarea id="rq-body" name="body" rows={3} placeholder={kind === "bug" ? "Which page, which phone or browser, what you expected" : ""} />
      </div>
      <FormMessage error={msg.error} success={msg.success} />
      <Button type="submit" disabled={disabled || pending} className="self-start">
        <Send /> {pending ? "Sending…" : "Send to the team"}
      </Button>
    </form>
  );
}
