import Link from "next/link";
import { TaskPanelLoader } from "@/modules/projects/components/task-panel-loader";
import { getProjectDetail, getProjectTasks } from "@/modules/projects/server/queries";
import { getCurrentMember } from "@/server/session";

const DAY = 86_400_000;

export default async function ProjectCalendar({ params, searchParams }: PageProps<"/projects/[id]/calendar">) {
  const { id } = await params;
  const { task, m } = await searchParams;
  const me = await getCurrentMember();
  const [d, tasks] = await Promise.all([getProjectDetail(me, id), getProjectTasks(me, id)]);
  const now = new Date();
  const month = typeof m === "string" ? new Date(m + "-01T12:00") : new Date(now.getFullYear(), now.getMonth(), 1, 12);
  const first = new Date(month.getFullYear(), month.getMonth(), 1, 12);
  const gridStart = new Date(first.getTime() - ((first.getDay() + 6) % 7) * DAY);
  const cells = Array.from({ length: 42 }, (_, i) => new Date(gridStart.getTime() + i * DAY));
  const key = (x: Date) => x.toDateString();
  const done = new Set(d.statuses.filter((s) => s.isDone).map((s) => s.id));
  const items = [
    ...tasks.filter((t) => t.dueAt).map((t) => ({ id: t.id, day: key(new Date(t.dueAt!)), label: t.title, kind: done.has(t.statusId) ? "done" : t.priority })),
    ...d.stages.filter((s) => s.dueDate).map((s) => ({ id: s.id, day: key(s.dueDate!), label: `◆ ${s.name}`, kind: "stage" })),
  ];
  const ym = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}`;
  return (
    <div className="card p-4">
      <div className="mb-3 flex items-center justify-between">
        <Link href={`?m=${ym(new Date(first.getFullYear(), first.getMonth() - 1, 1))}`} className="font-semibold hover:underline">
          ← Prev
        </Link>
        <h2 className="font-display text-xl font-bold">{first.toLocaleString("en-GB", { month: "long", year: "numeric" })}</h2>
        <Link href={`?m=${ym(new Date(first.getFullYear(), first.getMonth() + 1, 1))}`} className="font-semibold hover:underline">
          Next →
        </Link>
      </div>
      <div className="grid grid-cols-7 gap-1 text-xs">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
          <div key={d} className="label-mono p-1 text-muted">
            {d}
          </div>
        ))}
        {cells.map((c) => (
          <div key={c.toISOString()} className={`min-h-24 rounded-lg border border-line p-1 ${c.getMonth() !== first.getMonth() ? "opacity-40" : ""} ${key(c) === key(now) ? "border-2 border-accent" : ""}`}>
            <div className="mb-1 font-mono text-[11px] font-semibold">{c.getDate()}</div>
            {items
              .filter((i) => i.day === key(c))
              .map((i) =>
                i.kind === "stage" ? (
                  <p key={i.id} className="mb-0.5 truncate rounded bg-ink px-1 text-[10px] font-semibold text-white dark:bg-marigold dark:text-ink">
                    {i.label}
                  </p>
                ) : (
                  <Link key={i.id} href={`?task=${i.id}${typeof m === "string" ? `&m=${m}` : ""}`} scroll={false} className={`mb-0.5 block truncate rounded px-1 text-[10px] ${i.kind === "done" ? "bg-success-bg text-success line-through" : i.kind === "high" ? "bg-accent text-on-accent" : "bg-tint"}`}>
                    {i.label}
                  </Link>
                ),
              )}
          </div>
        ))}
      </div>
      {typeof task === "string" && <TaskPanelLoader taskId={task} />}
    </div>
  );
}
