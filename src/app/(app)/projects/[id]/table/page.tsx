import { TasksView } from "@/modules/projects/components/tasks-view";

export default async function Page({ params, searchParams }: PageProps<"/projects/[id]/table">) {
  const { id } = await params;
  return <TasksView projectId={id} mode="table" searchParams={await searchParams} />;
}
