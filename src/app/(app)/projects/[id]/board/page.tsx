import { TasksView } from "@/modules/projects/components/tasks-view";

export default async function Page({ params, searchParams }: PageProps<"/projects/[id]/board">) {
  const { id } = await params;
  return <TasksView projectId={id} mode="board" searchParams={await searchParams} />;
}
