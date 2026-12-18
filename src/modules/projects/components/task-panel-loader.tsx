import { eq } from "drizzle-orm";
import { db, schema as s } from "@/server/db";
import { can } from "@/server/rbac/can";
import { getCurrentMember } from "@/server/session";
import { getStatuses, getTaskDetail, listClientsAndPeople } from "../server/queries";
import { TaskPanel } from "./task-panel";

/** Server loader for the task side panel (?task=<id> on any project or My Work page). */
export async function TaskPanelLoader({ taskId }: { taskId: string }) {
  const me = await getCurrentMember();
  const detail = await getTaskDetail(me, taskId).catch(() => null);
  if (!detail) return null;
  const [statuses, { people }, labels] = await Promise.all([
    getStatuses(me.workspaceId),
    listClientsAndPeople(me.workspaceId),
    db.select().from(s.label).where(eq(s.label.workspaceId, me.workspaceId)),
  ]);
  return <TaskPanel key={detail.task.id + detail.task.statusId} detail={detail} statuses={statuses} people={people} labels={labels} canSeeInternal={can(me, "comment:view_internal")} />;
}
