"use client";
import { useMemo, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowUpDown } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Select } from "@/components/ui/primitives";
import { celebrate } from "@/lib/confetti";
import { fmt, taskKey } from "@/lib/format";
import type { ProjectTask } from "../server/queries";
import { bulkUpdateTasks } from "../server/actions";

type Status = { id: string; name: string; isDone: boolean };
const PRI = { high: 0, medium: 1, low: 2 } as const;

export function TaskList({ tasks, statuses, people, mode }: { tasks: ProjectTask[]; statuses: Status[]; people: { id: string; name: string }[]; mode: "list" | "table" }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [sort, setSort] = useState<{ key: "number" | "title" | "priority" | "dueAt" | "assigneeName"; dir: 1 | -1 }>({ key: "number", dir: 1 });
  const [pending, start] = useTransition();
  const statusName = (id: string) => statuses.find((s) => s.id === id)?.name ?? "";

  const sorted = useMemo(() => {
    const val = (t: ProjectTask) =>
      sort.key === "priority" ? PRI[t.priority] : sort.key === "dueAt" ? (t.dueAt ? new Date(t.dueAt).getTime() : Infinity) : sort.key === "number" ? (t.number ?? 0) : (t[sort.key] ?? "");
    return [...tasks].sort((a, b) => (val(a) > val(b) ? sort.dir : val(a) < val(b) ? -sort.dir : 0));
  }, [tasks, sort]);

  const open = (id: string) => {
    const q = new URLSearchParams(sp);
    q.set("task", id);
    router.push(`${pathname}?${q}`, { scroll: false });
  };
  const toggle = (id: string) => setSel((s) => (s.has(id) ? new Set([...s].filter((x) => x !== id)) : new Set([...s, id])));

  function bulk(patch: Parameters<typeof bulkUpdateTasks>[1]) {
    start(async () => {
      const r = await bulkUpdateTasks([...sel], patch);
      if (r.ok && patch.statusId && statuses.find((s) => s.id === patch.statusId)?.isDone) celebrate();
      setSel(new Set());
      router.refresh();
    });
  }

  const th = (k: typeof sort.key, children: React.ReactNode) => (
    <th key={k} scope="col" className="label-mono border-b-2 border-outline px-3 py-2 text-left text-muted">
      <button type="button" className="inline-flex items-center gap-1" onClick={() => setSort((s) => ({ key: k, dir: s.key === k ? (-s.dir as 1 | -1) : 1 }))}>
        {children} <ArrowUpDown className="size-3" />
      </button>
    </th>
  );

  const rows = (list: ProjectTask[]) =>
    list.map((t) => (
      <tr key={t.id} className="group hover:bg-tint">
        <td className="border-b border-line px-3 py-2">
          <input type="checkbox" checked={sel.has(t.id)} onChange={() => toggle(t.id)} aria-label={`Select ${t.title}`} className="size-4 accent-[var(--accent)]" />
        </td>
        <td className="border-b border-line px-3 py-2 font-mono text-xs text-muted">{taskKey(t.number)}</td>
        <td className="border-b border-line px-3 py-2">
          <button type="button" onClick={() => open(t.id)} className="text-left font-medium group-hover:underline">
            {t.title}
          </button>
        </td>
        {mode === "table" && <td className="border-b border-line px-3 py-2 text-sm">{statusName(t.statusId)}</td>}
        <td className="border-b border-line px-3 py-2">
          <Chip tone={t.priority === "high" ? "accent" : t.priority === "medium" ? "warning" : "success"}>{t.priority}</Chip>
        </td>
        <td className="border-b border-line px-3 py-2">
          {t.assigneeName ? (
            <span className="flex items-center gap-2 text-sm">
              <Avatar name={t.assigneeName} src={t.assigneeImage} size="xs" /> {t.assigneeName}
            </span>
          ) : (
            <span className="text-sm text-muted">—</span>
          )}
        </td>
        <td className="border-b border-line px-3 py-2 font-mono text-xs">{t.dueAt ? fmt.day.format(new Date(t.dueAt)) : "—"}</td>
        {mode === "table" && (
          <>
            <td className="border-b border-line px-3 py-2 font-mono text-xs">{t.estimateMin ? `${t.estimateMin / 60}h` : "—"}</td>
            <td className="border-b border-line px-3 py-2 text-xs">{t.labels.map((l) => l.name).join(", ") || "—"}</td>
          </>
        )}
      </tr>
    ));

  const head = (
    <thead>
      <tr>
        <th className="w-8 border-b-2 border-outline px-3 py-2">
          <span className="sr-only">Select</span>
        </th>
        {th("number", "ID")}
        {th("title", "Task")}
        {mode === "table" && (
          <th scope="col" className="label-mono border-b-2 border-outline px-3 py-2 text-left text-muted">
            Status
          </th>
        )}
        {th("priority", "Priority")}
        {th("assigneeName", "Assignee")}
        {th("dueAt", "Due")}
        {mode === "table" && (
          <>
            <th scope="col" className="label-mono border-b-2 border-outline px-3 py-2 text-left text-muted">
              Estimate
            </th>
            <th scope="col" className="label-mono border-b-2 border-outline px-3 py-2 text-left text-muted">
              Labels
            </th>
          </>
        )}
      </tr>
    </thead>
  );

  return (
    <div className="flex flex-col gap-4">
      {sel.size > 0 && (
        <div className="sticky top-20 z-10 flex flex-wrap items-center gap-2 rounded-xl border-2 border-outline bg-marigold p-2 text-on-marigold shadow-hard-sm">
          <span className="px-2 text-sm font-semibold">{sel.size} selected</span>
          <Select className="h-8 w-auto text-xs" defaultValue="" disabled={pending} onChange={(e) => e.target.value && bulk({ statusId: e.target.value })} aria-label="Move to">
            <option value="">Move to…</option>
            {statuses.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
          <Select className="h-8 w-auto text-xs" defaultValue="" disabled={pending} onChange={(e) => e.target.value && bulk({ assigneeId: e.target.value === "none" ? null : e.target.value })} aria-label="Assign to">
            <option value="">Assign to…</option>
            <option value="none">Unassigned</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
          <Button size="sm" variant="critical" disabled={pending} onClick={() => bulk({ delete: true })}>
            Delete
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setSel(new Set())}>
            Clear
          </Button>
        </div>
      )}
      {mode === "table" ? (
        <div className="card overflow-x-auto p-2">
          <table className="w-full min-w-[820px] border-separate border-spacing-0 text-sm">
            {head}
            <tbody>{rows(sorted)}</tbody>
          </table>
        </div>
      ) : (
        statuses.map((st) => {
          const list = sorted.filter((t) => t.statusId === st.id);
          return (
            <section key={st.id} className="card overflow-x-auto p-2">
              <h3 className="px-3 pt-2 pb-1 font-display font-bold">
                {st.name} <span className="font-mono text-xs text-muted">{list.length}</span>
              </h3>
              {list.length > 0 && (
                <table className="w-full min-w-[640px] border-separate border-spacing-0 text-sm">
                  {head}
                  <tbody>{rows(list)}</tbody>
                </table>
              )}
            </section>
          );
        })
      )}
    </div>
  );
}
