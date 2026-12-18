import { TasksView } from "@/modules/projects/components/tasks-view";

export default async function Page({ params, searchParams }: PageProps<"/projects/[id]/list">) {
  const { id } = await params;
  return <TasksView projectId={id} mode="list" searchParams={await searchParams} />;
}
