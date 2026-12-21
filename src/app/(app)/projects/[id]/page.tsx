import { Avatar } from "@/components/ui/avatar";
import { Card, CardTitle } from "@/components/ui/primitives";
import { MemberPicker } from "@/modules/projects/components/member-picker";
import { ProjectSettings } from "@/modules/projects/components/project-settings";
import { StagesEditor } from "@/modules/projects/components/stages-editor";
import { TaskPanelLoader } from "@/modules/projects/components/task-panel-loader";
import { getProjectDetail, listClientsAndPeople } from "@/modules/projects/server/queries";
import { can } from "@/server/rbac/can";
import { getCurrentMember } from "@/server/session";

export default async function ProjectOverview({ params, searchParams }: PageProps<"/projects/[id]">) {
  const { id } = await params;
  const { task } = await searchParams;
  const me = await getCurrentMember();
  const [d, { people, clients }] = await Promise.all([getProjectDetail(me, id), listClientsAndPeople(me.workspaceId)]);
  const res = { workspaceId: me.workspaceId, projectId: id };
  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[3fr_2fr]">
      <Card>
        <CardTitle>Stages</CardTitle>
        <p className="mb-4 text-sm text-muted">Each step has an owner. The current step and its owner show on the dashboard and in the client portal.</p>
        <StagesEditor projectId={id} stages={d.stages} people={people} canEdit={can(me, "project:manage_stages", res)} />
      </Card>
      <div className="flex flex-col gap-6">
        <Card>
          <CardTitle>Details</CardTitle>
          <ProjectSettings project={d.project} people={people} clients={clients} seesValue={can(me, "project:view_value")} canEdit={can(me, "project:edit", res)} />
        </Card>
        <Card>
          <CardTitle>Team · {d.members.length}</CardTitle>
          <ul className="mb-3 flex flex-wrap gap-3">
            {d.members.map((m) => (
              <li key={m.id} className="flex items-center gap-2 text-sm">
                <Avatar name={m.name} src={m.image} size="sm" /> {m.name}
              </li>
            ))}
          </ul>
          {can(me, "project:edit", res) && <MemberPicker projectId={id} people={people} memberIds={d.members.map((m) => m.id)} />}
        </Card>
      </div>
      {typeof task === "string" && <TaskPanelLoader taskId={task} />}
    </div>
  );
}
