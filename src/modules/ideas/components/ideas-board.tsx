"use client";
import { useOptimistic, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowBigUp, FolderPlus, ListPlus, Plus, Trash2 } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { FormMessage, Input, Label, Select, Textarea } from "@/components/ui/primitives";
import { taskKey, timeAgo } from "@/lib/format";
import { convertIdea, createIdea, deleteIdea, setIdeaStatus, toggleVote } from "../server/actions";
import { IDEA_STATUSES } from "../statuses";

export type IdeaRow = {
  id: string;
  title: string;
  body: string | null;
  status: string;
  createdAt: Date;
  authorId: string | null;
  authorName: string | null;
  authorImage: string | null;
  taskId: string | null;
  taskNumber: number | null;
  taskProjectId: string | null;
  projectId: string | null;
  projectName: string | null;
  votes: number;
  voted: boolean;
};

export function NewIdeaDialog() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus /> Share an idea
        </Button>
      </DialogTrigger>
      <DialogContent title="Share an idea" description="Big or small. The team votes, and the best ones become work.">
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            start(async () => {
              const r = await createIdea({ title: String(f.get("title")), body: String(f.get("body") ?? "") });
              if (!r.ok) return setError(r.error);
              setOpen(false);
              setError(null);
              router.refresh();
            });
          }}
        >
          <div>
            <Label htmlFor="idea-title">The idea</Label>
            <Input id="idea-title" name="title" required maxLength={140} placeholder="Quiet mornings on Tuesdays" />
          </div>
          <div>
            <Label htmlFor="idea-body">Why it matters (optional)</Label>
            <Textarea id="idea-body" name="body" rows={3} />
          </div>
          <FormMessage error={error} />
          <Button type="submit" disabled={pending} className="justify-self-end">
            Share
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ConvertDialog({ idea, projects, onError }: { idea: IdeaRow; projects: { id: string; name: string }[]; onError: (e: string) => void }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="ghost">
          <ListPlus /> Make it work
        </Button>
      </DialogTrigger>
      <DialogContent title="Turn this idea into work" description={`“${idea.title}” moves to Planned and links to what you create.`}>
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            const projectId = String(new FormData(e.currentTarget).get("projectId") ?? "");
            start(async () => {
              const r = await convertIdea(idea.id, { kind: "task", projectId: projectId || null });
              if (!r.ok) return onError(r.error);
              setOpen(false);
              router.refresh();
            });
          }}
        >
          <div>
            <Label htmlFor={`cv-${idea.id}`}>Add as a task to</Label>
            <Select id={`cv-${idea.id}`} name="projectId" defaultValue={projects[0]?.id ?? ""}>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
              <option value="">No project (my own task)</option>
            </Select>
          </div>
          <div className="flex flex-wrap justify-between gap-2">
            <Button
              type="button"
              variant="secondary"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const r = await convertIdea(idea.id, { kind: "project" });
                  if (!r.ok) return onError(r.error);
                  setOpen(false);
                  router.refresh();
                })
              }
            >
              <FolderPlus /> New project instead
            </Button>
            <Button type="submit" disabled={pending}>
              Create task
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function IdeaCard({ idea, me, canManage, canVote, projects }: { idea: IdeaRow; me: string; canManage: boolean; canVote: boolean; projects: { id: string; name: string }[] }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [vote, setVote] = useOptimistic({ votes: idea.votes, voted: idea.voted });
  const linked = idea.taskId || idea.projectId;
  return (
    <li className="card flex flex-col gap-2 p-3" data-testid="idea">
      <div className="flex gap-3">
        <button
          type="button"
          disabled={!canVote}
          aria-pressed={vote.voted}
          aria-label={`${vote.voted ? "Remove your vote for" : "Vote for"} ${idea.title}. ${vote.votes} ${vote.votes === 1 ? "vote" : "votes"}.`}
          onClick={() =>
            start(async () => {
              setVote({ votes: vote.votes + (vote.voted ? -1 : 1), voted: !vote.voted });
              const r = await toggleVote(idea.id);
              if (!r.ok) setError(r.error);
              router.refresh();
            })
          }
          className={`flex h-14 w-11 shrink-0 flex-col items-center justify-center rounded-[10px] border-2 border-outline text-sm font-bold transition-transform active:scale-95 disabled:opacity-60 ${vote.voted ? "bg-accent text-on-accent" : "bg-surface"}`}
        >
          <ArrowBigUp className="size-5" aria-hidden />
          {vote.votes}
        </button>
        <div className="min-w-0 flex-1">
          <p className="leading-snug font-semibold">{idea.title}</p>
          {idea.body && <p className="mt-0.5 line-clamp-3 text-sm text-muted">{idea.body}</p>}
          <p className="mt-1.5 flex items-center gap-1.5 text-xs text-muted">
            {idea.authorName && <Avatar name={idea.authorName} src={idea.authorImage} size="xs" />}
            {idea.authorName ?? "Someone"} · {timeAgo(idea.createdAt)}
          </p>
        </div>
      </div>
      {linked && (
        <p className="rounded-md bg-tint px-2 py-1 text-xs">
          {idea.taskId ? (
            <Link href={idea.taskProjectId ? `/projects/${idea.taskProjectId}?task=${idea.taskId}` : `/my-work?task=${idea.taskId}`} className="font-semibold hover:underline">
              → {taskKey(idea.taskNumber)}
              {idea.projectName ? ` in ${idea.projectName}` : ""}
            </Link>
          ) : (
            <Link href={`/projects/${idea.projectId}`} className="font-semibold hover:underline">
              → Project: {idea.projectName}
            </Link>
          )}
        </p>
      )}
      {(canManage || idea.authorId === me) && (
        <div className="flex flex-wrap items-center gap-1 border-t border-line pt-2">
          {canManage && (
            <Select
              aria-label={`Status of ${idea.title}`}
              className="h-8 w-auto py-0 text-xs"
              value={idea.status}
              disabled={pending}
              onChange={(e) => {
                const v = e.target.value;
                start(async () => {
                  const r = await setIdeaStatus(idea.id, v);
                  if (!r.ok) setError(r.error);
                  router.refresh();
                });
              }}
            >
              {IDEA_STATUSES.map((st) => (
                <option key={st.key} value={st.key}>
                  {st.label}
                </option>
              ))}
            </Select>
          )}
          {canManage && !linked && <ConvertDialog idea={idea} projects={projects} onError={setError} />}
          <Button
            size="icon"
            variant="ghost"
            className="ml-auto"
            aria-label={`Delete idea ${idea.title}`}
            disabled={pending}
            onClick={() => {
              if (!confirm("Delete this idea and its votes?")) return;
              start(async () => {
                const r = await deleteIdea(idea.id);
                if (!r.ok) setError(r.error);
                router.refresh();
              });
            }}
          >
            <Trash2 />
          </Button>
        </div>
      )}
      <FormMessage error={error} />
    </li>
  );
}

export function IdeasBoard({ ideas, me, canManage, canVote, projects }: { ideas: IdeaRow[]; me: string; canManage: boolean; canVote: boolean; projects: { id: string; name: string }[] }) {
  return (
    <div className="-mx-4 flex snap-x gap-4 overflow-x-auto px-4 pb-4 lg:mx-0 lg:grid lg:grid-cols-5 lg:overflow-visible lg:px-0">
      {IDEA_STATUSES.map((st) => {
        const col = ideas.filter((i) => i.status === st.key);
        return (
          <section key={st.key} aria-label={st.label} className="flex w-72 shrink-0 snap-start flex-col gap-3 lg:w-auto">
            <header className="flex items-baseline justify-between">
              <h2 className="font-display text-lg font-bold">{st.label}</h2>
              <span className="font-mono text-xs text-muted">{col.length}</span>
            </header>
            <p className="-mt-2 text-xs text-muted">{st.hint}</p>
            <ul className="flex flex-col gap-3">
              {col.map((i) => (
                <IdeaCard key={i.id} idea={i} me={me} canManage={canManage} canVote={canVote} projects={projects} />
              ))}
              {col.length === 0 && <li className="rounded-[12px] border-2 border-dashed border-line p-4 text-center text-xs text-muted">Nothing here</li>}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
