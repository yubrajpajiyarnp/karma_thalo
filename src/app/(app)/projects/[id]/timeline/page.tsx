import Link from "next/link";
import { Avatar } from "@/components/ui/avatar";
import { Empty } from "@/components/ui/primitives";
import { fmt, taskKey } from "@/lib/format";
import { TaskPanelLoader } from "@/modules/projects/components/task-panel-loader";
import { getProjectDetail, getProjectTasks } from "@/modules/projects/server/queries";
import { getCurrentMember } from "@/server/session";

const DAY = 86_400_000;

/** Gantt: one bar per task from start (or created) to due; arrows listed as "after T-x". */
export default async function TimelinePage({ params, searchParams }: PageProps<"/projects/[id]/timeline">) {
  const { id } = await params;
  const { task } = await searchParams;
  const me = await getCurrentMember();
  const [d, tasks] = await Promise.all([getProjectDetail(me, id), getProjectTasks(me, id)]);
  const dated = tasks.filter((t) => t.dueAt && !t.parentId);
  if (!dated.length) return <Empty>No dated tasks yet. Add due dates to see the timeline.</Empty>;

  const now = Date.now(); // eslint-disable-line react-hooks/purity -- server component, render once per request
  const startOf = (t: (typeof dated)[number]) => new Date(t.startAt ?? new Date(new Date(t.dueAt!).getTime() - 3 * DAY));
  const min = new Date(Math.min(...dated.map((t) => startOf(t).getTime()), now) - 2 * DAY);
  const max = new Date(Math.max(...dated.map((t) => new Date(t.dueAt!).getTime())) + 3 * DAY);
  const days = Math.ceil((max.getTime() - min.getTime()) / DAY);
  const W = 28;
  const pos = (dt: Date) => ((dt.getTime() - min.getTime()) / DAY) * W;
  const num = Object.fromEntries(tasks.map((t) => [t.id, t.number]));
  const done = new Set(d.statuses.filter((s) => s.isDone).map((s) => s.id));
  const weeks = Array.from({ length: Math.ceil(days / 7) }, (_, i) => new Date(min.getTime() + i * 7 * DAY));

  return (
    <div className="card overflow-x-auto p-4">
      <div className="relative" style={{ width: 260 + days * W }}>
        <div className="sticky top-0 flex border-b-2 border-outline pb-1" style={{ paddingLeft: 260 }}>
          {weeks.map((w) => (
            <span key={w.toISOString()} className="font-mono text-[10px] text-muted uppercase" style={{ width: 7 * W }}>
              {fmt.day.format(w)}
            </span>
          ))}
        </div>
        <div className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-accent" style={{ left: 260 + pos(new Date(now)) }} aria-hidden title="Today" />
        <ul className="flex flex-col">
          {dated
            .sort((a, b) => startOf(a).getTime() - startOf(b).getTime())
            .map((t) => {
              const s = startOf(t);
              const e = new Date(t.dueAt!);
              const isDone = done.has(t.statusId);
              return (
                <li key={t.id} className="flex h-10 items-center border-b border-line">
                  <Link href={`?task=${t.id}`} scroll={false} className="flex w-[260px] shrink-0 items-center gap-2 truncate pr-3 text-sm hover:underline">
                    <span className="font-mono text-[10px] text-muted">{taskKey(t.number)}</span>
                    <span className="truncate">{t.title}</span>
                  </Link>
                  <div className="relative h-full flex-1">
                    <div
                      className={`absolute top-2 flex h-6 items-center gap-1 overflow-hidden rounded-full border-2 border-outline px-2 text-[10px] font-semibold ${isDone ? "bg-success-bg" : t.priority === "high" ? "bg-accent text-on-accent" : "bg-marigold text-on-marigold"}`}
                      style={{ left: pos(s), width: Math.max(W, pos(e) - pos(s)) }}
                      title={`${fmt.day.format(s)} → ${fmt.day.format(e)}`}
                    >
                      {t.assigneeName && <Avatar name={t.assigneeName} src={t.assigneeImage} size="xs" className="[&>*]:!size-4" />}
                      {t.dependsOn.length > 0 && <span className="whitespace-nowrap">after {t.dependsOn.map((x) => taskKey(num[x])).join(", ")}</span>}
                    </div>
                  </div>
                </li>
              );
            })}
        </ul>
      </div>
      {typeof task === "string" && <TaskPanelLoader taskId={task} />}
    </div>
  );
}
