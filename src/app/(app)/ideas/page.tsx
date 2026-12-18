import type { Metadata } from "next";
import { PageTitle } from "@/components/ui/primitives";
import { IdeasBoard, NewIdeaDialog } from "@/modules/ideas/components/ideas-board";
import { listIdeas } from "@/modules/ideas/server/queries";
import { listProjects } from "@/modules/projects/server/queries";
import { can } from "@/server/rbac/can";
import { getCurrentMember } from "@/server/session";

export const metadata: Metadata = { title: "Ideas" };

export default async function IdeasPage() {
  const me = await getCurrentMember();
  const canManage = can(me, "project:edit");
  const [ideas, projects] = await Promise.all([listIdeas(me), canManage ? listProjects(me) : Promise.resolve([])]);
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageTitle eyebrow={`${ideas.length} ideas`}>Ideas</PageTitle>
        {can(me, "task:create") && <NewIdeaDialog />}
      </div>
      <p className="-mt-4 max-w-2xl text-muted">Vote for what you’d like to see. Leads move ideas along and turn the best into tasks or projects.</p>
      <IdeasBoard
        ideas={ideas}
        me={me.userId}
        canManage={canManage}
        canVote={can(me, "task:create")}
        projects={projects.filter((p) => p.state !== "done").map((p) => ({ id: p.id, name: p.name }))}
      />
    </div>
  );
}
