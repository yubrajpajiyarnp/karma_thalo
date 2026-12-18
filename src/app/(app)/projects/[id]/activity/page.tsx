import { Avatar } from "@/components/ui/avatar";
import { Card, Empty } from "@/components/ui/primitives";
import { fmt } from "@/lib/format";
import { getProjectActivity } from "@/modules/projects/server/queries";
import { getCurrentMember } from "@/server/session";

const LABEL: Record<string, string> = {
  "project.created": "created the project",
  "project.updated": "updated project details",
  "stage.added": "added a step",
  "stage.updated": "updated a step",
  "stage.deleted": "removed a step",
  "task.created": "created a task",
  "task.updated": "updated a task",
  "task.moved": "moved a task",
  "task.deleted": "deleted a task",
  "comment.added": "commented",
  "file.uploaded": "uploaded a file",
  "time.logged": "logged time",
  "member.added": "added a member",
  "member.removed": "removed a member",
};

export default async function ActivityPage({ params }: PageProps<"/projects/[id]/activity">) {
  const { id } = await params;
  const me = await getCurrentMember();
  const items = await getProjectActivity(me, id);
  return (
    <Card>
      <h2 className="mb-4 font-display text-xl font-bold">Track record</h2>
      {items.length === 0 ? (
        <Empty>Nothing has happened yet.</Empty>
      ) : (
        <ol className="flex flex-col gap-3">
          {items.map((a) => {
            const after = (a.after ?? {}) as Record<string, unknown>;
            const detail = (after.title ?? after.name ?? after.status ?? "") as string;
            return (
              <li key={a.id} className="flex items-center gap-3 text-sm">
                <Avatar name={a.actorName ?? "System"} src={a.actorImage} size="sm" />
                <p className="flex-1">
                  <strong>{a.actorName ?? "System"}</strong> {LABEL[a.action] ?? a.action}
                  {detail ? <span className="text-muted"> · {String(detail)}</span> : null}
                </p>
                <time className="font-mono text-xs text-muted">{fmt.dayTime.format(a.createdAt)}</time>
              </li>
            );
          })}
        </ol>
      )}
    </Card>
  );
}
