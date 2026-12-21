"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, ChevronDown, Plus, Trash2 } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { FormMessage, Input, Select } from "@/components/ui/primitives";
import { toInputDate } from "@/lib/format";
import { addStage, deleteStage, moveStage, updateStage } from "../server/actions";

type Stage = { id: string; name: string; order: number; status: "todo" | "in_progress" | "done" | "blocked"; note: string | null; dueDate: Date | null; ownerId: string | null; ownerName: string | null; ownerImage: string | null };

const STATUS = { todo: "To do", in_progress: "In progress", done: "Done", blocked: "Blocked" } as const;

export function StagesEditor({ projectId, stages, people, canEdit }: { projectId: string; stages: Stage[]; people: { id: string; name: string }[]; canEdit: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  // On phones each step is a one-line summary; tapping it opens the fields. Desktop always shows them.
  const [open, setOpen] = useState<string | null>(null);
  const current = stages.findIndex((s) => s.status !== "done");

  const act = (fn: () => Promise<{ ok: boolean; error?: string }>) =>
    start(async () => {
      const r = await fn();
      setError(r.ok ? null : (r.error ?? "Failed"));
      router.refresh();
    });

  return (
    <div className="flex flex-col gap-3">
      <FormMessage error={error} />
      <ol className="flex flex-col gap-2.5">
        {stages.map((st, i) => (
          <li key={st.id} className={`rounded-2xl border-2 border-outline p-3 sm:grid sm:grid-cols-[auto_1fr_auto] sm:items-center sm:gap-3 ${i === current ? "bg-tint" : "bg-surface"}`}>
            <span className={`hidden size-9 place-items-center rounded-full border-2 border-outline font-mono text-sm font-bold sm:grid ${dotTone(st.status, i === current)}`}>{i + 1}</span>
            <button type="button" className="flex w-full items-center gap-3 text-left sm:hidden" aria-expanded={open === st.id} onClick={() => setOpen(open === st.id ? null : st.id)}>
              <span className={`grid size-8 shrink-0 place-items-center rounded-full border-2 border-outline font-mono text-xs font-bold ${dotTone(st.status, i === current)}`}>{i + 1}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{st.name}</span>
                <span className="block truncate text-xs text-muted">
                  {STATUS[st.status]} · {st.ownerName ?? "No owner"}
                  {st.note ? ` · ${st.note}` : ""}
                </span>
              </span>
              <ChevronDown className={`size-4 shrink-0 transition-transform ${open === st.id ? "rotate-180" : ""}`} />
            </button>
            <div className={`${open === st.id ? "mt-3 grid" : "hidden"} gap-2 sm:mt-0 sm:grid sm:grid-cols-[1.4fr_1fr_1fr_1fr]`}>
              <Input defaultValue={st.name} disabled={!canEdit} aria-label="Step name" className="h-9 font-semibold" onBlur={(e) => e.target.value !== st.name && act(() => updateStage(st.id, { name: e.target.value }))} />
              <div className="flex items-center gap-2">
                {st.ownerName && <Avatar name={st.ownerName} src={st.ownerImage} size="xs" />}
                <Select value={st.ownerId ?? ""} disabled={!canEdit || pending} aria-label="Step owner" className="h-9 text-xs" onChange={(e) => act(() => updateStage(st.id, { ownerId: e.target.value || null }))}>
                  <option value="">No owner</option>
                  {people.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </Select>
              </div>
              <Select value={st.status} disabled={!canEdit || pending} aria-label="Step status" className="h-9 text-xs" onChange={(e) => act(() => updateStage(st.id, { status: e.target.value as Stage["status"] }))}>
                {Object.entries(STATUS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </Select>
              <Input type="date" defaultValue={toInputDate(st.dueDate)} disabled={!canEdit} aria-label="Step due date" className="h-9 text-xs" onChange={(e) => act(() => updateStage(st.id, { dueDate: e.target.value || null }))} />
              <Input defaultValue={st.note ?? ""} disabled={!canEdit} placeholder="Short note, e.g. waiting on client" aria-label="Step note" className="h-9 text-xs sm:col-span-4" onBlur={(e) => e.target.value !== (st.note ?? "") && act(() => updateStage(st.id, { note: e.target.value || null }))} />
            </div>
            {canEdit && (
              <div className={`${open === st.id ? "mt-2 flex" : "hidden"} gap-1 sm:mt-0 sm:flex`}>
                <Button size="icon" variant="ghost" aria-label="Move up" disabled={i === 0} onClick={() => act(() => moveStage(st.id, -1))}>
                  <ArrowUp />
                </Button>
                <Button size="icon" variant="ghost" aria-label="Move down" disabled={i === stages.length - 1} onClick={() => act(() => moveStage(st.id, 1))}>
                  <ArrowDown />
                </Button>
                <Button size="icon" variant="ghost" aria-label="Delete step" onClick={() => confirm(`Delete the step “${st.name}”?`) && act(() => deleteStage(st.id))}>
                  <Trash2 />
                </Button>
              </div>
            )}
          </li>
        ))}
      </ol>
      {canEdit && (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return;
            act(() => addStage(projectId, name));
            setName("");
          }}
        >
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="New step, e.g. QA" aria-label="New step" />
          <Button type="submit" variant="secondary" disabled={pending}>
            <Plus /> Add step
          </Button>
        </form>
      )}
    </div>
  );
}

function dotTone(status: Stage["status"], isCurrent: boolean) {
  return status === "done" ? "bg-success text-white" : status === "blocked" ? "bg-critical text-white" : isCurrent ? "bg-marigold" : "";
}
