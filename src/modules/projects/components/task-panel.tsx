"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Dialog as D } from "radix-ui";
import { Eye, Link2, Paperclip, Pause, Play, Plus, Trash2, X } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { FormMessage, Input, Label, Select, Textarea } from "@/components/ui/primitives";
import { celebrate } from "@/lib/confetti";
import { bytes, taskKey, timeAgo, toInputDate } from "@/lib/format";
import { addComment, addDependency, deleteTask, logTime, removeDependency, updateTask, uploadAttachment } from "../server/actions";

type Detail = {
  task: {
    id: string;
    number: number | null;
    title: string;
    description: string | null;
    statusId: string;
    assigneeId: string | null;
    priority: "high" | "medium" | "low";
    dueAt: Date | null;
    startAt: Date | null;
    estimateMin: number | null;
    clientVisible: boolean;
    checklist: { id: string; text: string; done: boolean }[];
    recurrence: string | null;
    customFields: Record<string, string>;
    projectId: string | null;
  };
  comments: { id: string; body: string; internal: boolean; createdAt: Date; authorName: string | null; authorImage: string | null }[];
  activity: { id: string; action: string; createdAt: Date; actorName: string | null; after: unknown }[];
  attachments: { id: string; name: string; key: string; size: number; version: number }[];
  minutesLogged: number;
  dependsOn: { id: string; number: number | null; title: string }[];
  labelIds: string[];
  subtasks: { id: string; title: string; statusId: string }[];
};

export function TaskPanel({
  detail,
  statuses,
  people,
  labels,
  canSeeInternal,
}: {
  detail: Detail;
  statuses: { id: string; name: string; isDone: boolean }[];
  people: { id: string; name: string }[];
  labels: { id: string; name: string; color: string }[];
  canSeeInternal: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const t = detail.task;
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function close() {
    const q = new URLSearchParams(sp);
    q.delete("task");
    router.push(q.size ? `${pathname}?${q}` : pathname, { scroll: false });
  }

  function save(patch: Parameters<typeof updateTask>[1]) {
    setError(null);
    start(async () => {
      const r = await updateTask(t.id, patch);
      if (!r.ok) return setError(r.error);
      if (r.data?.completed) celebrate();
      router.refresh();
    });
  }

  const checklistDone = t.checklist.filter((c) => c.done).length;

  return (
    <D.Root open onOpenChange={(o) => !o && close()}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-40 bg-[#1b1f4b]/30" />
        <D.Content className="fixed inset-y-0 right-0 z-50 flex w-full max-w-2xl flex-col overflow-y-auto border-l-2 border-outline bg-surface p-6 focus:outline-none">
          <div className="mb-4 flex items-start gap-3">
            <span className="mt-2 font-mono text-xs font-semibold text-muted">{taskKey(t.number)}</span>
            <D.Title asChild>
              <input
                defaultValue={t.title}
                aria-label="Title"
                onBlur={(e) => e.target.value.trim() && e.target.value !== t.title && save({ title: e.target.value })}
                className="min-w-0 flex-1 rounded-lg bg-transparent px-1 font-display text-2xl font-bold tracking-tight hover:bg-tint"
              />
            </D.Title>
            <D.Description className="sr-only">Task details</D.Description>
            <D.Close aria-label="Close" className="rounded-lg p-1 hover:bg-tint">
              <X className="size-5" />
            </D.Close>
          </div>
          <FormMessage error={error} />

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Field label="Status">
              <Select value={t.statusId} disabled={pending} onChange={(e) => save({ statusId: e.target.value })}>
                {statuses.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Assignee">
              <Select value={t.assigneeId ?? ""} disabled={pending} onChange={(e) => save({ assigneeId: e.target.value || null })}>
                <option value="">Unassigned</option>
                {people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Priority">
              <Select value={t.priority} disabled={pending} onChange={(e) => save({ priority: e.target.value as "high" })}>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </Select>
            </Field>
            <Field label="Start">
              <Input type="date" defaultValue={toInputDate(t.startAt)} onChange={(e) => save({ startAt: e.target.value || null })} />
            </Field>
            <Field label="Due">
              <Input type="date" defaultValue={toInputDate(t.dueAt)} onChange={(e) => save({ dueAt: e.target.value ? e.target.value + "T17:00" : null })} />
            </Field>
            <Field label="Estimate (h)">
              <Input type="number" min={0} step={0.5} defaultValue={t.estimateMin ? t.estimateMin / 60 : ""} onBlur={(e) => save({ estimateMin: e.target.value ? Math.round(Number(e.target.value) * 60) : null })} />
            </Field>
            <Field label="Repeats">
              <Select value={t.recurrence ?? ""} onChange={(e) => save({ recurrence: (e.target.value || null) as "daily" | null })}>
                <option value="">Never</option>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
              </Select>
            </Field>
            <Field label="Client sees this">
              <label className="flex h-11 items-center gap-2 text-sm">
                <input type="checkbox" checked={t.clientVisible} onChange={(e) => save({ clientVisible: e.target.checked })} className="size-4 accent-[var(--accent)]" />
                <Eye className="size-4" /> Visible in portal
              </label>
            </Field>
            <Timer taskId={t.id} logged={detail.minutesLogged} />
          </div>

          {labels.length > 0 && (
            <Section title="Labels">
              <div className="flex flex-wrap gap-1.5">
                {labels.map((l) => {
                  const on = detail.labelIds.includes(l.id);
                  return (
                    <button
                      key={l.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() => save({ labelIds: on ? detail.labelIds.filter((x) => x !== l.id) : [...detail.labelIds, l.id] })}
                      className={`rounded-full border-[1.5px] border-outline px-2.5 py-0.5 font-mono text-[11px] font-semibold uppercase ${on ? "" : "opacity-50"}`}
                      style={{ background: l.color + (on ? "55" : "15") }}
                    >
                      {l.name}
                    </button>
                  );
                })}
              </div>
            </Section>
          )}

          <Section title="Description">
            <Textarea defaultValue={t.description ?? ""} rows={4} placeholder="Add context, links, acceptance criteria…" onBlur={(e) => e.target.value !== (t.description ?? "") && save({ description: e.target.value })} />
          </Section>

          <Section title={`Checklist · ${checklistDone}/${t.checklist.length}`}>
            <ul className="flex flex-col gap-1.5">
              {t.checklist.map((c) => (
                <li key={c.id} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={c.done} className="size-4 accent-[var(--accent)]" onChange={() => save({ checklist: t.checklist.map((x) => (x.id === c.id ? { ...x, done: !x.done } : x)) })} aria-label={c.text} />
                  <span className={c.done ? "line-through opacity-60" : ""}>{c.text}</span>
                  <button type="button" aria-label={`Remove ${c.text}`} className="ml-auto opacity-50 hover:opacity-100" onClick={() => save({ checklist: t.checklist.filter((x) => x.id !== c.id) })}>
                    <X className="size-3.5" />
                  </button>
                </li>
              ))}
            </ul>
            <AddLine placeholder="Add an item" onAdd={(text) => save({ checklist: [...t.checklist, { id: crypto.randomUUID(), text, done: false }] })} />
          </Section>

          <Section title="Depends on">
            <ul className="flex flex-col gap-1 text-sm">
              {detail.dependsOn.map((d) => (
                <li key={d.id} className="flex items-center gap-2">
                  <Link2 className="size-3.5" /> <span className="font-mono text-xs">{taskKey(d.number)}</span> {d.title}
                  <button type="button" className="ml-auto text-xs underline" onClick={() => start(async () => void (await removeDependency(t.id, d.id), router.refresh()))}>
                    remove
                  </button>
                </li>
              ))}
            </ul>
            <AddLine
              placeholder="Task number, e.g. 42"
              onAdd={(v) =>
                start(async () => {
                  const r = await addDependency(t.id, Number(v.replace(/\D/g, "")));
                  if (!r.ok) setError(r.error);
                  router.refresh();
                })
              }
            />
          </Section>

          <Section title="Custom fields">
            {Object.entries(t.customFields).map(([k, v]) => (
              <p key={k} className="text-sm">
                <span className="font-mono text-xs text-muted uppercase">{k}</span> · {v}
              </p>
            ))}
            <AddLine
              placeholder="field: value"
              onAdd={(v) => {
                const [k, ...rest] = v.split(":");
                if (k && rest.length) save({ customFields: { ...t.customFields, [k.trim()]: rest.join(":").trim() } });
              }}
            />
          </Section>

          <Section title="Files">
            <ul className="mb-2 flex flex-col gap-1 text-sm">
              {detail.attachments.map((a) => (
                <li key={a.id}>
                  <a href={`/api/files/${a.key}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 hover:underline">
                    <Paperclip className="size-3.5" /> {a.name} <span className="text-xs text-muted">v{a.version} · {bytes(a.size)}</span>
                  </a>
                </li>
              ))}
            </ul>
            <Upload taskId={t.id} onError={setError} />
          </Section>

          <Section title="Comments">
            <ul className="mb-3 flex flex-col gap-3">
              {detail.comments.map((c) => (
                <li key={c.id} className="flex gap-2.5">
                  <Avatar name={c.authorName ?? "?"} src={c.authorImage} size="sm" />
                  <div className={`flex-1 rounded-xl border-2 px-3 py-2 text-sm ${c.internal ? "border-line bg-ground" : "border-marigold bg-tint"}`}>
                    <p className="mb-0.5 text-xs text-muted">
                      <strong className="text-text">{c.authorName}</strong> · {timeAgo(c.createdAt)} {c.internal ? "· internal" : "· visible to client"}
                    </p>
                    <p className="whitespace-pre-wrap">{c.body}</p>
                  </div>
                </li>
              ))}
            </ul>
            <CommentBox taskId={t.id} canInternal={canSeeInternal} />
          </Section>

          <Section title="History">
            <ul className="flex flex-col gap-1 text-xs text-muted">
              {detail.activity.map((a) => (
                <li key={a.id}>
                  <strong className="text-text">{a.actorName ?? "System"}</strong> {a.action.replace(/^task\./, "").replace("_", " ")} · {timeAgo(a.createdAt)}
                </li>
              ))}
            </ul>
          </Section>

          <div className="mt-6 border-t border-line pt-4">
            <Button
              variant="ghost"
              size="sm"
              onClick={() =>
                start(async () => {
                  await deleteTask(t.id);
                  close();
                })
              }
            >
              <Trash2 /> Delete task
            </Button>
          </div>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <Label>{label}</Label>
      {children}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-6">
      <h3 className="label-mono mb-2 text-muted">{title}</h3>
      {children}
    </section>
  );
}

function AddLine({ placeholder, onAdd }: { placeholder: string; onAdd: (v: string) => void }) {
  const [v, setV] = useState("");
  return (
    <form
      className="mt-2 flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (v.trim()) onAdd(v.trim());
        setV("");
      }}
    >
      <Input value={v} onChange={(e) => setV(e.target.value)} placeholder={placeholder} className="h-9" aria-label={placeholder} />
      <Button type="submit" size="sm" variant="secondary" aria-label="Add">
        <Plus />
      </Button>
    </form>
  );
}

function Timer({ taskId, logged }: { taskId: string; logged: number }) {
  const router = useRouter();
  const key = `kt-timer-${taskId}`;
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const tick = useRef<ReturnType<typeof setInterval>>(undefined);
  useEffect(() => {
    const v = localStorage.getItem(key);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- restore a running timer from storage
    if (v) setStartedAt(Number(v));
  }, [key]);
  useEffect(() => {
    if (startedAt) tick.current = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick.current);
  }, [startedAt]);
  const running = startedAt ? Math.floor((now - startedAt) / 1000) : 0;
  return (
    <Field label={`Time · ${Math.floor(logged / 60)}h ${logged % 60}m logged`}>
      <Button
        type="button"
        variant={startedAt ? "marigold" : "secondary"}
        className="w-full"
        onClick={async () => {
          if (!startedAt) {
            const t = Date.now();
            localStorage.setItem(key, String(t));
            setStartedAt(t);
          } else {
            localStorage.removeItem(key);
            setStartedAt(null);
            await logTime(taskId, Math.max(1, Math.round(running / 60)));
            router.refresh();
          }
        }}
      >
        {startedAt ? (
          <>
            <Pause /> {String(Math.floor(running / 60)).padStart(2, "0")}:{String(running % 60).padStart(2, "0")}
          </>
        ) : (
          <>
            <Play /> Start timer
          </>
        )}
      </Button>
    </Field>
  );
}

function Upload({ taskId, onError }: { taskId: string; onError: (e: string) => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <label className="inline-flex cursor-pointer items-center gap-2 rounded-[var(--radius-control)] border-2 border-outline px-3 py-1.5 text-sm font-semibold">
      <Paperclip className="size-4" /> {pending ? "Uploading…" : "Attach file"}
      <input
        type="file"
        className="sr-only"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          const fd = new FormData();
          fd.set("file", f);
          fd.set("entityType", "task");
          fd.set("entityId", taskId);
          start(async () => {
            const r = await uploadAttachment(fd);
            if (!r.ok) onError(r.error);
            router.refresh();
          });
        }}
      />
    </label>
  );
}

function CommentBox({ taskId, canInternal }: { taskId: string; canInternal: boolean }) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [internal, setInternal] = useState(true);
  const [pending, start] = useTransition();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!body.trim()) return;
        start(async () => {
          await addComment("task", taskId, body, internal);
          setBody("");
          router.refresh();
        });
      }}
      className="flex flex-col gap-2"
    >
      <Textarea value={body} onChange={(e) => setBody(e.target.value)} rows={3} placeholder="Write a comment. @name to mention someone." aria-label="Comment" />
      <div className="flex items-center gap-3">
        {canInternal && (
          <label className="flex items-center gap-1.5 text-xs">
            <input type="checkbox" checked={!internal} onChange={(e) => setInternal(!e.target.checked)} className="accent-[var(--accent)]" /> Visible to client
          </label>
        )}
        <Button type="submit" size="sm" disabled={pending} className="ml-auto">
          Comment
        </Button>
      </div>
    </form>
  );
}
