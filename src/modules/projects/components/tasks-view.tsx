import { and, eq, or, isNull } from "drizzle-orm";
import { db, schema as s } from "@/server/db";
import { getCurrentMember } from "@/server/session";
import { getProjectDetail, getProjectTasks, listClientsAndPeople } from "../server/queries";
import { Board } from "./board";
import { FilterBar } from "./filter-bar";
import { TaskList } from "./task-list";
import { TaskPanelLoader } from "./task-panel-loader";

export async function TasksView({ projectId, mode, searchParams }: { projectId: string; mode: "board" | "list" | "table"; searchParams: Record<string, string | string[] | undefined> }) {
  const me = await getCurrentMember();
  const str = (k: string) => (typeof searchParams[k] === "string" ? (searchParams[k] as string) : undefined);
  const [d, tasks, { people }, views] = await Promise.all([
    getProjectDetail(me, projectId),
    getProjectTasks(me, projectId, { assignee: str("assignee"), priority: str("priority"), q: str("q"), label: str("label") }),
    listClientsAndPeople(me.workspaceId),
    db
      .select()
      .from(s.savedView)
      .where(and(eq(s.savedView.projectId, projectId), or(eq(s.savedView.userId, me.userId), isNull(s.savedView.userId)))),
  ]);
  return (
    <div className="flex flex-col gap-4">
      <FilterBar projectId={projectId} view={mode} people={people} labels={d.labels} savedViews={views} />
      {mode === "board" ? (
        <Board projectId={projectId} workspaceId={me.workspaceId} statuses={d.statuses} tasks={tasks} />
      ) : (
        <TaskList tasks={tasks.filter((t) => !t.parentId)} statuses={d.statuses} people={people} mode={mode} />
      )}
      {str("task") && <TaskPanelLoader taskId={str("task")!} />}
    </div>
  );
}
