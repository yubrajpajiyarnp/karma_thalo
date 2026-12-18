"use client";
import { useEffect, useId, useMemo, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { CheckSquare, Eye, MessageSquare, Plus } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Chip } from "@/components/ui/chip";
import { celebrate } from "@/lib/confetti";
import { fmt, taskKey } from "@/lib/format";
import { useRealtime } from "@/lib/use-realtime";
import type { ProjectTask } from "../server/queries";
import { createTask, moveTask } from "../server/actions";

type Status = { id: string; name: string; isDone: boolean; wipLimit: number | null };

export function Board({ projectId, workspaceId, statuses, tasks }: { projectId: string; workspaceId: string; statuses: Status[]; tasks: ProjectTask[] }) {
  const router = useRouter();
  const top = useMemo(() => tasks.filter((t) => !t.parentId), [tasks]);
  const group = (list: ProjectTask[]) => Object.fromEntries(statuses.map((st) => [st.id, list.filter((t) => t.statusId === st.id).map((t) => t.id)]));
  const [cols, setCols] = useState<Record<string, string[]>>(() => group(top));
  const [activeId, setActiveId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, start] = useTransition();
  const byId = useMemo(() => Object.fromEntries(top.map((t) => [t.id, t])), [top]);

  // Server data changed (another user, or after revalidate): resync columns.
  // eslint-disable-next-line react-hooks/set-state-in-effect -- derive from fresh server props
  useEffect(() => setCols(group(top)), [top]); // eslint-disable-line react-hooks/exhaustive-deps

  useRealtime([`ws:${workspaceId}`], (_c, data) => {
    const d = data as { type?: string; id?: string };
    if (d.type === "project.changed" && d.id === projectId && !activeId) router.refresh();
  });

  const dndId = useId();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const colOf = (id: string) => (id in cols ? id : Object.keys(cols).find((c) => cols[c]!.includes(id)));

  function onDragStart(e: DragStartEvent) {
    setActiveId(String(e.active.id));
  }

  // Cards move between columns only on drop: moving them during drag-over makes
  // collision detection flip between columns and re-render forever.
  function onDragEnd(e: DragEndEvent) {
    const a = String(e.active.id);
    const o = e.over ? String(e.over.id) : null;
    setActiveId(null);
    if (!o) return;
    const from = colOf(a);
    const col = colOf(o);
    if (!from || !col) return;
    let list: string[];
    if (from === col) {
      list = cols[col]!;
      if (o !== col && o !== a) list = arrayMove(list, list.indexOf(a), list.indexOf(o));
      else if (o === a) return;
    } else {
      list = cols[col]!.filter((x) => x !== a);
      const idx = o === col ? list.length : list.indexOf(o);
      list.splice(idx < 0 ? list.length : idx, 0, a);
    }
    const next = { ...cols, [from]: cols[from]!.filter((x) => x !== a), [col]: list };
    setCols(next);
    const st = statuses.find((x) => x.id === col)!;
    if (st.wipLimit && list.length > st.wipLimit) setError(`"${st.name}" is over its WIP limit of ${st.wipLimit}.`);
    else setError(null);
    start(async () => {
      const res = await moveTask(a, col, list);
      if (!res.ok) {
        setError(res.error);
        setCols(group(top));
        return;
      }
      if (res.data?.completed) celebrate();
    });
  }

  return (
    <div className="flex flex-col gap-3">
      {error && (
        <p role="alert" className="w-fit rounded-lg border-2 border-critical bg-tint px-3 py-1.5 text-sm font-medium text-critical-text">
          {error}
        </p>
      )}
      <DndContext
        id={dndId}
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        accessibility={{
          announcements: {
            onDragStart: ({ active }) => `Picked up ${byId[String(active.id)]?.title}.`,
            onDragOver: ({ active, over }) => (over ? `${byId[String(active.id)]?.title} is over ${statuses.find((s) => s.id === colOf(String(over.id)))?.name}.` : ""),
            onDragEnd: ({ active, over }) => (over ? `Dropped ${byId[String(active.id)]?.title} in ${statuses.find((s) => s.id === colOf(String(over.id)))?.name}.` : "Cancelled."),
            onDragCancel: () => "Cancelled.",
          },
        }}
      >
        <div className="flex gap-4 overflow-x-auto pb-4">
          {statuses.map((st) => (
            <Column key={st.id} status={st} ids={cols[st.id] ?? []} byId={byId} projectId={projectId} />
          ))}
        </div>
        <DragOverlay>{activeId && byId[activeId] ? <Card task={byId[activeId]} dragging /> : null}</DragOverlay>
      </DndContext>
    </div>
  );
}

function Column({ status, ids, byId, projectId }: { status: Status; ids: string[]; byId: Record<string, ProjectTask>; projectId: string }) {
  const { setNodeRef, isOver } = useDroppable({ id: status.id });
  const over = status.wipLimit != null && ids.length > status.wipLimit;
  return (
    <section aria-label={status.name} className={`flex w-72 shrink-0 flex-col rounded-[var(--radius-card)] border-2 border-outline ${over ? "bg-tint" : "bg-surface/60"} p-3`}>
      <header className="mb-3 flex items-center justify-between">
        <h3 className="font-display font-bold">{status.name}</h3>
        <span className={`font-mono text-xs font-semibold ${over ? "text-critical-text" : "text-muted"}`}>
          {ids.length}
          {status.wipLimit ? ` / ${status.wipLimit} WIP` : ""}
        </span>
      </header>
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <ul ref={setNodeRef} className={`flex min-h-16 flex-1 flex-col gap-2.5 rounded-xl ${isOver ? "bg-tint" : ""}`}>
          {ids.map((id) => (byId[id] ? <SortableCard key={id} task={byId[id]} /> : null))}
        </ul>
      </SortableContext>
      <QuickAdd projectId={projectId} statusId={status.id} />
    </section>
  );
}

function SortableCard({ task }: { task: ProjectTask }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: task.id });
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={isDragging ? "opacity-40" : ""} {...attributes} {...listeners}>
      <Card task={task} />
    </li>
  );
}

function Card({ task, dragging }: { task: ProjectTask; dragging?: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const done = task.checklist.filter((c) => c.done).length;
  const late = task.dueAt && new Date(task.dueAt) < new Date() && !task.completedAt;
  return (
    <div
      className={`card cursor-grab rounded-2xl p-3 text-sm transition-transform ${dragging ? "rotate-2 shadow-hard" : "shadow-hard-sm hover:-translate-y-0.5"}`}
      onClick={() => {
        const q = new URLSearchParams(sp);
        q.set("task", task.id);
        router.push(`${pathname}?${q}`, { scroll: false });
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          const q = new URLSearchParams(sp);
          q.set("task", task.id);
          router.push(`${pathname}?${q}`, { scroll: false });
        }
      }}
    >
      {task.labels.length > 0 && (
        <div className="mb-1.5 flex flex-wrap gap-1">
          {task.labels.map((l) => (
            <span key={l.id} className="rounded-full border border-outline px-2 py-px font-mono text-[10px] font-semibold uppercase" style={{ background: l.color + "33" }}>
              {l.name}
            </span>
          ))}
        </div>
      )}
      <p className="font-medium">{task.title}</p>
      <div className="mt-2 flex items-center gap-2 text-xs text-muted">
        <span className="font-mono">{taskKey(task.number)}</span>
        <Chip tone={task.priority === "high" ? "accent" : task.priority === "medium" ? "warning" : "success"} className="px-1.5 text-[9px]">
          {task.priority}
        </Chip>
        {task.clientVisible && (
          <span title="Client sees this" className="inline-flex items-center gap-0.5">
            <Eye className="size-3.5" />
            <span className="sr-only">Client sees this</span>
          </span>
        )}
        {task.checklist.length > 0 && (
          <span className="inline-flex items-center gap-0.5">
            <CheckSquare className="size-3.5" /> {done}/{task.checklist.length}
          </span>
        )}
        {task.comments > 0 && (
          <span className="inline-flex items-center gap-0.5">
            <MessageSquare className="size-3.5" /> {task.comments}
          </span>
        )}
        <span className="ml-auto flex items-center gap-1.5">
          {task.dueAt && <span className={`font-mono ${late ? "font-semibold text-critical-text" : ""}`}>{fmt.day.format(new Date(task.dueAt))}</span>}
          {task.assigneeName && <Avatar name={task.assigneeName} src={task.assigneeImage} size="xs" />}
        </span>
      </div>
    </div>
  );
}

function QuickAdd({ projectId, statusId }: { projectId: string; statusId: string }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [pending, start] = useTransition();
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="mt-2 inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-sm font-semibold text-muted hover:bg-tint hover:text-text">
        <Plus className="size-4" /> Add task
      </button>
    );
  return (
    <form
      className="mt-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim()) return;
        start(async () => {
          await createTask({ projectId, statusId, title });
          setTitle("");
        });
      }}
    >
      <input
        autoFocus
        value={title}
        disabled={pending}
        onChange={(e) => setTitle(e.target.value)}
        onBlur={() => !title && setOpen(false)}
        onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
        placeholder="Task title, then Enter"
        aria-label="New task title"
        className="h-10 w-full rounded-xl border-2 border-outline bg-surface px-3 text-sm"
      />
    </form>
  );
}
