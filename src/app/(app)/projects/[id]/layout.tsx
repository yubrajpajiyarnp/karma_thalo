import Link from "next/link";
import { notFound } from "next/navigation";
import { Avatar } from "@/components/ui/avatar";
import { Chip, PROJECT_STATE } from "@/components/ui/chip";
import { Dot, Progress } from "@/components/ui/primitives";
import { fmt } from "@/lib/format";
import { formatMoney } from "@/lib/utils";
import { ProjectTabs } from "@/modules/projects/components/project-tabs";
import { getProjectDetail, listProjects } from "@/modules/projects/server/queries";
import { getCurrentMember } from "@/server/session";

export default async function ProjectLayout({ children, params }: LayoutProps<"/projects/[id]">) {
  const { id } = await params;
  const me = await getCurrentMember();
  const d = await getProjectDetail(me, id).catch(() => null);
  if (!d) notFound();
  const summary = (await listProjects(me)).find((p) => p.id === id);
  const p = d.project;
  const st = PROJECT_STATE[p.state];
  const current = d.stages.find((x) => x.status !== "done");
  const idx = current ? d.stages.indexOf(current) : -1;

  return (
    <div className="flex flex-col gap-3 sm:gap-5">
      <div className="flex flex-wrap items-end justify-between gap-2 sm:gap-4">
        <div>
          <p className="label-mono mb-1 text-muted sm:mb-2">
            <Link href="/projects" className="hover:underline">
              Projects
            </Link>{" "}
            · {d.client?.name ?? "Internal"}
          </p>
          <h1 className="headline text-[30px] sm:text-[48px]">
            {p.name}
            <Dot />
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Chip tone={st.tone}>{st.label}</Chip>
          {p.valueCents != null && <span className="font-display text-xl font-bold text-accent sm:text-2xl">{formatMoney(p.valueCents, p.currency)}</span>}
          <div className="flex w-32 items-center gap-2 sm:w-40">
            <Progress value={summary?.completion ?? 0} /> <span className="font-mono text-xs font-semibold">{summary?.completion ?? 0}%</span>
          </div>
          {p.dueDate && <span className="font-mono text-xs font-semibold">DUE {fmt.day.format(p.dueDate).toUpperCase()}</span>}
        </div>
      </div>
      {current && (
        <div className={`flex flex-wrap items-center gap-3 rounded-2xl border-2 border-outline px-3 py-2 sm:px-4 sm:py-3 ${current.status === "blocked" ? "bg-critical text-on-critical" : "bg-tint"}`}>
          <span className="label-mono">
            Current step {idx + 1}/{d.stages.length}
          </span>
          <span className="font-display font-bold sm:text-lg">{current.name}</span>
          {current.ownerName && (
            <span className="flex items-center gap-2 text-sm">
              <Avatar name={current.ownerName} src={current.ownerImage} size="xs" /> {current.ownerName}
            </span>
          )}
          {current.note && <span className="text-sm opacity-90">· {current.note}</span>}
        </div>
      )}
      <ProjectTabs projectId={id} />
      <div>{children}</div>
    </div>
  );
}
