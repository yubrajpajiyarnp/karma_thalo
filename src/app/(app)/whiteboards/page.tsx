import type { Metadata } from "next";
import Link from "next/link";
import { Link2, PenTool } from "lucide-react";
import { Chip } from "@/components/ui/chip";
import { Empty, PageTitle } from "@/components/ui/primitives";
import { timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";
import { getCalendarFilters } from "@/modules/calendar/server/queries";
import { NewBoardDialog } from "@/modules/whiteboards/components/new-board-dialog";
import { listBoards } from "@/modules/whiteboards/server/queries";
import { can } from "@/server/rbac/can";
import { requirePagePermission } from "@/server/session";

export const metadata: Metadata = { title: "Whiteboards" };

export default async function WhiteboardsPage({ searchParams }: PageProps<"/whiteboards">) {
  const me = await requirePagePermission("project:view");
  const sp = await searchParams;
  const projectId = typeof sp.project === "string" ? sp.project : null;
  const [boards, { projects }] = await Promise.all([listBoards(me, projectId), getCalendarFilters(me)]);
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageTitle>Whiteboards</PageTitle>
        {can(me, "whiteboard:edit") && <NewBoardDialog projects={projects} defaultProjectId={projectId} />}
      </div>
      <p className="-mt-4 text-muted">Live canvases for brainstorms, flows and moodboards. Everyone on a board sees changes as they happen; stickies become tasks.</p>
      <nav aria-label="Project" className="flex flex-wrap gap-1.5 text-sm">
        <Link href="/whiteboards" className={cn("rounded-full border-2 border-outline px-3 py-1", !projectId ? "bg-marigold text-on-marigold" : "bg-surface")}>
          All
        </Link>
        {projects.map((p) => (
          <Link key={p.id} href={`/whiteboards?project=${p.id}`} className={cn("rounded-full border-2 border-outline px-3 py-1", projectId === p.id ? "bg-marigold text-on-marigold" : "bg-surface")}>
            {p.name}
          </Link>
        ))}
      </nav>
      {boards.length === 0 ? (
        <Empty>No boards here yet.</Empty>
      ) : (
        <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {boards.map((b) => (
            <li key={b.id}>
              <Link href={`/whiteboards/${b.id}`} className="card flex h-full flex-col gap-3 p-5 transition-transform hover:-translate-y-0.5">
                <span className="grid h-28 place-items-center rounded-[var(--radius-control)] border-2 border-dashed border-line bg-[radial-gradient(var(--line)_1px,transparent_1px)] [background-size:16px_16px]">
                  <PenTool className="size-8 text-muted" aria-hidden />
                </span>
                <span className="font-display text-lg font-bold">{b.title}</span>
                <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
                  {b.projectName ?? "Whole studio"} · {b.elements} shapes · {timeAgo(b.updatedAt)}
                  {b.clientVisible && <Chip tone="marigold">Client</Chip>}
                  {b.shared && (
                    <Chip tone="tint">
                      <Link2 className="size-3" /> Link
                    </Chip>
                  )}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
