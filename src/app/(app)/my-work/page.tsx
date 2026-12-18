import type { Metadata } from "next";
import Link from "next/link";
import { Chip } from "@/components/ui/chip";
import { Card, Empty, PageTitle } from "@/components/ui/primitives";
import { fmt, taskKey } from "@/lib/format";
import { QuickAddMine } from "@/modules/projects/components/quick-add-mine";
import { TaskPanelLoader } from "@/modules/projects/components/task-panel-loader";
import { getMyWork } from "@/modules/projects/server/queries";
import { getCurrentMember } from "@/server/session";

export const metadata: Metadata = { title: "My Work" };

export default async function MyWorkPage({ searchParams }: PageProps<"/my-work">) {
  const me = await getCurrentMember();
  const { task } = await searchParams;
  const tasks = await getMyWork(me);
  const now = new Date();
  const eod = new Date(now);
  eod.setHours(23, 59, 59, 999);
  const eow = new Date(eod.getTime() + 6 * 86_400_000);
  const groups = [
    ["Overdue", tasks.filter((t) => t.dueAt && t.dueAt < new Date(now.toDateString()))],
    ["Today", tasks.filter((t) => t.dueAt && t.dueAt >= new Date(now.toDateString()) && t.dueAt <= eod)],
    ["This week", tasks.filter((t) => t.dueAt && t.dueAt > eod && t.dueAt <= eow)],
    ["Later", tasks.filter((t) => t.dueAt && t.dueAt > eow)],
    ["No date", tasks.filter((t) => !t.dueAt)],
  ] as const;

  return (
    <div className="flex flex-col gap-6">
      <PageTitle eyebrow={`${tasks.length} open`}>My Work</PageTitle>
      <QuickAddMine />
      {tasks.length === 0 && <Empty>Inbox zero, task zero. Treat yourself.</Empty>}
      {groups.map(([label, list]) =>
        list.length ? (
          <Card key={label}>
            <h2 className={`mb-3 font-display text-xl font-bold ${label === "Overdue" ? "text-critical-text" : ""}`}>
              {label} <span className="font-mono text-sm text-muted">{list.length}</span>
            </h2>
            <ul className="divide-y divide-line">
              {list.map((t) => (
                <li key={t.id} className="flex items-center gap-3 py-2.5">
                  <span className="w-12 font-mono text-xs text-muted">{taskKey(t.number)}</span>
                  <Link href={`?task=${t.id}`} scroll={false} className="min-w-0 flex-1 truncate font-medium hover:underline">
                    {t.title}
                  </Link>
                  <span className="hidden text-xs text-muted sm:inline">{t.projectName ?? "No project"}</span>
                  <Chip tone="tint">{t.statusName}</Chip>
                  <Chip tone={t.priority === "high" ? "accent" : t.priority === "medium" ? "warning" : "success"}>{t.priority}</Chip>
                  <span className="w-16 text-right font-mono text-xs">{t.dueAt ? fmt.day.format(t.dueAt) : ""}</span>
                </li>
              ))}
            </ul>
          </Card>
        ) : null,
      )}
      {typeof task === "string" && <TaskPanelLoader taskId={task} />}
    </div>
  );
}
