"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Check, CheckSquare, ImagePlus, Siren, X } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Chip, SEVERITY } from "@/components/ui/chip";
import { FormMessage, Select, Textarea } from "@/components/ui/primitives";
import { stepLines, taskKey, timeAgo } from "@/lib/format";
import { addBugComment, addBugScreenshots, createTaskForBug, raiseIncidentForBug, updateBug } from "../server/actions";
import type { BugDetail } from "../server/queries";

const STATUS_LABEL: Record<string, string> = { open: "Open", in_progress: "In progress", fixed: "Fixed", verified: "Verified", closed: "Won't fix" };

export function BugPanel({ bug, people, perms }: { bug: BugDetail; people: { id: string; name: string }[]; perms: { edit: boolean; status: boolean; severity: boolean; verify: boolean; raise: boolean; comment: boolean } }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const close = () => {
    const q = new URLSearchParams(sp);
    q.delete("bug");
    router.push(`${pathname}${q.size ? `?${q}` : ""}`, { scroll: false });
  };
  const act = <T,>(fn: () => Promise<{ ok: boolean; error?: string; data?: T }>, then?: (d: T | undefined) => void) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) return setError(r.error ?? "Something went wrong.");
      setError(null);
      then?.(r.data);
      router.refresh();
    });
  const sev = SEVERITY[bug.severity as keyof typeof SEVERITY];
  const canStatus = perms.status;
  const steps = stepLines(bug.steps);

  return (
    <aside aria-label={`BUG-${bug.number}`} className="card flex max-h-[calc(100dvh-8rem)] flex-col overflow-hidden lg:sticky lg:top-24">
      <div className="flex items-start gap-3 border-b-2 border-outline p-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-sm font-bold">BUG-{bug.number}</span>
            <Chip tone={sev.tone}>{sev.label}</Chip>
            <Chip tone="neutral">P{bug.priority}</Chip>
            <Chip tone={bug.status === "fixed" || bug.status === "verified" ? "success" : "tint"}>{STATUS_LABEL[bug.status]}</Chip>
          </div>
          <h2 className="mt-2 font-display text-xl leading-tight font-bold">{bug.title}</h2>
        </div>
        <button type="button" onClick={close} aria-label="Close" className="rounded-lg p-1 hover:bg-tint">
          <X className="size-5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4">
        {bug.severity === "critical" && perms.raise && bug.status !== "fixed" && bug.status !== "verified" && (
          <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border-2 border-outline bg-critical p-3 text-on-critical">
            <Siren className="size-5" />
            <p className="flex-1 text-sm font-semibold">{bug.incident && bug.incident.status !== "resolved" ? "An emergency is open for this bug." : "Clients affected? Raise an emergency in one click."}</p>
            {bug.incident && bug.incident.status !== "resolved" ? (
              <Button variant="secondary" size="sm" asChild>
                <Link href="/chat/incident-room">Open incident room</Link>
              </Button>
            ) : (
              <Button variant="marigold" size="sm" disabled={pending} onClick={() => act(() => raiseIncidentForBug(bug.id), () => router.push("/chat/incident-room"))}>
                Raise emergency
              </Button>
            )}
          </div>
        )}

        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
          <div>
            <dt className="label-mono text-[10px] text-muted">Reporter</dt>
            <dd className="mt-1 flex items-center gap-1.5">{bug.reporterName ? <><Avatar name={bug.reporterName} src={bug.reporterImage} size="xs" /> {bug.reporterName}</> : "—"}</dd>
          </div>
          <div>
            <dt className="label-mono text-[10px] text-muted">Assignee</dt>
            <dd className="mt-1">
              {perms.edit ? (
                <Select aria-label="Reassign" className="h-8 py-0 text-xs" value={bug.assigneeId ?? ""} onChange={(e) => act(() => updateBug(bug.id, { assigneeId: e.target.value || null }))}>
                  <option value="">Nobody</option>
                  {people.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </Select>
              ) : (
                (bug.assigneeName ?? "—")
              )}
            </dd>
          </div>
          <div>
            <dt className="label-mono text-[10px] text-muted">Severity</dt>
            <dd className="mt-1">
              {perms.severity ? (
                <Select aria-label="Severity" className="h-8 py-0 text-xs" value={bug.severity} onChange={(e) => act(() => updateBug(bug.id, { severity: e.target.value as "low" }))}>
                  {Object.entries(SEVERITY).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.label}
                    </option>
                  ))}
                </Select>
              ) : (
                sev.label
              )}
            </dd>
          </div>
          <div>
            <dt className="label-mono text-[10px] text-muted">Status</dt>
            <dd className="mt-1">
              {canStatus ? (
                <Select aria-label="Status" className="h-8 py-0 text-xs" value={bug.status} onChange={(e) => act(() => updateBug(bug.id, { status: e.target.value as "open" }))}>
                  {Object.entries(STATUS_LABEL)
                    .filter(([k]) => k !== "verified" || perms.verify || bug.status === "verified")
                    .map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                </Select>
              ) : (
                STATUS_LABEL[bug.status]
              )}
            </dd>
          </div>
          <div>
            <dt className="label-mono text-[10px] text-muted">Environment</dt>
            <dd className="mt-1">{bug.environment ?? "—"}</dd>
          </div>
          <div>
            <dt className="label-mono text-[10px] text-muted">Linked task</dt>
            <dd className="mt-1">
              {bug.task ? (
                <Link href={bug.task.projectId ? `/projects/${bug.task.projectId}/board?task=${bug.task.id}` : `/my-work?task=${bug.task.id}`} className="font-mono font-semibold text-accent hover:underline">
                  {taskKey(bug.task.number)}
                </Link>
              ) : (
                "—"
              )}
            </dd>
          </div>
        </dl>

        {steps.length > 0 && (
          <section className="mt-5">
            <h3 className="label-mono mb-1.5 text-muted">Steps to reproduce</h3>
            <ol className="list-decimal space-y-1 pl-5 text-sm">
              {steps.map((st, i) => (
                <li key={i}>{st}</li>
              ))}
            </ol>
          </section>
        )}
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <section className="rounded-xl border-2 border-success bg-success-bg p-3 text-sm text-success">
            <h3 className="label-mono mb-1 text-[10px]">Expected</h3>
            <p>{bug.expected ?? "—"}</p>
          </section>
          <section className="rounded-xl border-2 border-critical bg-tint p-3 text-sm">
            <h3 className="label-mono mb-1 text-[10px] text-critical-text">Actual</h3>
            <p>{bug.actual ?? "—"}</p>
          </section>
        </div>

        <section className="mt-5">
          <h3 className="label-mono mb-2 text-muted">Screenshots</h3>
          <div className="grid grid-cols-2 gap-2">
            {bug.files.map((f) => (
              <a key={f.id} href={`/api/files/${f.key}`} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-xl border-2 border-outline">
                {/* eslint-disable-next-line @next/next/no-img-element -- authenticated file route */}
                <img src={`/api/files/${f.key}`} alt={f.name} className="aspect-video w-full object-cover" />
              </a>
            ))}
            <label className="grid aspect-video cursor-pointer place-items-center rounded-xl border-2 border-dashed border-outline text-sm text-muted hover:bg-tint">
              <span className="flex items-center gap-1.5">
                <ImagePlus className="size-4" /> Add screenshot
              </span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                multiple
                className="sr-only"
                onChange={(e) => {
                  const fd = new FormData();
                  fd.set("bugId", bug.id);
                  for (const f of Array.from(e.target.files ?? [])) fd.append("screenshots", f);
                  act(() => addBugScreenshots(fd));
                }}
              />
            </label>
          </div>
        </section>

        <section className="mt-5">
          <h3 className="label-mono mb-2 text-muted">Discussion</h3>
          <ul className="flex flex-col gap-3">
            {bug.comments.map(({ c, name, image }) => (
              <li key={c.id} className="flex gap-2 text-sm">
                <Avatar name={name ?? "?"} src={image} size="xs" />
                <div>
                  <p className="font-semibold">
                    {name} <span className="font-mono text-[11px] font-normal text-muted">{timeAgo(c.createdAt)}</span>
                  </p>
                  <p className="whitespace-pre-wrap">{c.body}</p>
                </div>
              </li>
            ))}
            {bug.history.map(({ a, name }) => (
              <li key={a.id} className="text-xs text-muted">
                {name ?? "Someone"} · {a.action.replace("bug.", "").replace("_", " ")} · {timeAgo(a.createdAt)}
              </li>
            ))}
          </ul>
          {perms.comment && (
            <form
              className="mt-3 flex flex-col gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const form = e.currentTarget;
                const body = String(new FormData(form).get("body"));
                act(() => addBugComment(bug.id, body), () => form.reset());
              }}
            >
              <Textarea name="body" rows={2} aria-label="Comment" placeholder="Add a note, @mention someone" required />
              <Button type="submit" variant="secondary" size="sm" className="w-fit" disabled={pending}>
                Comment
              </Button>
            </form>
          )}
        </section>
        <FormMessage error={error} />
      </div>

      <div className="flex flex-wrap gap-2 border-t-2 border-outline p-3">
        {canStatus && bug.status !== "fixed" && bug.status !== "verified" && (
          <Button variant="primary" size="sm" disabled={pending} onClick={() => act(() => updateBug(bug.id, { status: "fixed" }))}>
            <Check /> Mark fixed
          </Button>
        )}
        {perms.verify && bug.status === "fixed" && (
          <Button variant="primary" size="sm" disabled={pending} onClick={() => act(() => updateBug(bug.id, { status: "verified" }))}>
            <Check /> Verify fix
          </Button>
        )}
        {bug.task ? (
          <Button variant="secondary" size="sm" asChild>
            <Link href={bug.task.projectId ? `/projects/${bug.task.projectId}/board?task=${bug.task.id}` : `/my-work?task=${bug.task.id}`}>
              <CheckSquare /> Open task
            </Link>
          </Button>
        ) : (
          <Button
            variant="secondary"
            size="sm"
            disabled={pending}
            onClick={() => act(() => createTaskForBug(bug.id), (d) => d && router.push(d.projectId ? `/projects/${d.projectId}/board?task=${d.taskId}` : `/my-work?task=${d.taskId}`))}
          >
            <CheckSquare /> Create fix task
          </Button>
        )}
      </div>
    </aside>
  );
}
