import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BoardViewer } from "@/modules/whiteboards/components/board-viewer";
import { getSharedBoard } from "@/modules/whiteboards/server/queries";

export const metadata: Metadata = { title: "Shared board", robots: { index: false, follow: false } };

export default async function SharedBoardPage({ params }: PageProps<"/share/board/[token]">) {
  const { token } = await params;
  const b = await getSharedBoard(token);
  if (!b) notFound();
  const scene = b.scene as { elements?: unknown[]; files?: Record<string, unknown> };
  return (
    <div className="flex h-dvh flex-col">
      <header className="flex items-center justify-between gap-3 border-b-2 border-outline bg-surface px-4 py-3">
        <h1 className="font-display text-xl font-bold">{b.title}</h1>
        <span className="font-mono text-xs text-muted">View only · कर्म थलो</span>
      </header>
      <main className="min-h-0 flex-1">
        <BoardViewer elements={(scene.elements ?? []).filter((e) => !(e as { isDeleted?: boolean }).isDeleted)} files={scene.files ?? {}} />
      </main>
    </div>
  );
}
