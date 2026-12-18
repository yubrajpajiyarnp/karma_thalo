import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { BoardViewer } from "@/modules/whiteboards/components/board-viewer";
import { PortalShell } from "@/modules/portal/components/portal-shell";
import { portalBoard } from "@/modules/portal/server/queries";
import { getPortalViewer } from "@/modules/portal/server/viewer";

export const metadata: Metadata = { title: "Board" };

export default async function PortalBoard({ params, searchParams }: PageProps<"/portal/boards/[id]">) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const v = await getPortalViewer(typeof sp.client === "string" ? sp.client : null);
  const b = await portalBoard(v, id);
  if (!b) notFound();
  const scene = b.scene as { elements?: { isDeleted?: boolean }[]; files?: Record<string, unknown> };
  return (
    <PortalShell clientName={v.clientName} workspaceName={v.me.workspaceName} user={{ name: v.me.name, image: v.me.image }} preview={v.preview ? v.clientId : null}>
      <Link href={`/portal/files${v.preview ? `?client=${v.clientId}` : ""}`} className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-muted hover:text-text">
        <ArrowLeft className="size-4" /> Files & boards
      </Link>
      <h1 className="mb-4 font-display text-3xl font-bold">
        {b.title} <span className="text-base font-normal text-muted">· {b.projectName}</span>
      </h1>
      <div className="card h-[70vh] overflow-hidden p-0">
        <BoardViewer elements={(scene.elements ?? []).filter((e) => !e.isDeleted)} files={scene.files ?? {}} />
      </div>
    </PortalShell>
  );
}
