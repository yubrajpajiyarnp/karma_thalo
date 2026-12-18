import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { SceneElement } from "@/lib/scene";
import { getCalendarFilters } from "@/modules/calendar/server/queries";
import { BoardCanvas } from "@/modules/whiteboards/components/board-canvas";
import { getBoard } from "@/modules/whiteboards/server/queries";
import { can } from "@/server/rbac/can";
import { requirePagePermission } from "@/server/session";

export async function generateMetadata({ params }: PageProps<"/whiteboards/[id]">): Promise<Metadata> {
  void params;
  return { title: "Whiteboard" };
}

export default async function BoardPage({ params }: PageProps<"/whiteboards/[id]">) {
  const me = await requirePagePermission("project:view");
  const { id } = await params;
  const [b, { projects, people }] = await Promise.all([getBoard(me, id), getCalendarFilters(me)]);
  if (!b) notFound();
  const scene = b.scene as { elements?: SceneElement[]; files?: Record<string, unknown>; skeleton?: unknown[] };
  return (
    <BoardCanvas
      board={{ id: b.id, title: b.title, projectId: b.projectId, projectName: b.projectName, clientVisible: b.clientVisible, shareToken: b.shareToken, elements: scene.elements ?? [], files: scene.files ?? {}, skeleton: scene.skeleton ?? null }}
      links={b.links}
      me={{ id: me.userId, name: me.name }}
      canEdit={can(me, "whiteboard:edit")}
      canShareClient={can(me, "project:invite_client")}
      projects={projects}
      people={people.map((p) => ({ id: p.id, name: p.name }))}
    />
  );
}
