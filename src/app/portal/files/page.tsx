import type { Metadata } from "next";
import Link from "next/link";
import { Download, PenTool } from "lucide-react";
import { Card, CardTitle, Empty } from "@/components/ui/primitives";
import { timeAgo } from "@/lib/format";
import { PortalShell } from "@/modules/portal/components/portal-shell";
import { portalFiles } from "@/modules/portal/server/queries";
import { getPortalViewer } from "@/modules/portal/server/viewer";

export const metadata: Metadata = { title: "Files" };

function size(n: number) {
  return n < 1024 ** 2 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 ** 2).toFixed(1)} MB`;
}

export default async function PortalFiles({ searchParams }: PageProps<"/portal/files">) {
  const sp = await searchParams;
  const v = await getPortalViewer(typeof sp.client === "string" ? sp.client : null);
  const { files, boards } = await portalFiles(v);
  const q = v.preview ? `?client=${v.clientId}` : "";
  return (
    <PortalShell clientName={v.clientName} workspaceName={v.me.workspaceName} user={{ name: v.me.name, image: v.me.image }} preview={v.preview ? v.clientId : null}>
      <h1 className="mb-6 font-display text-3xl font-bold">Files & boards</h1>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Card>
          <CardTitle>Shared files</CardTitle>
          {files.length === 0 ? (
            <Empty>The team hasn&apos;t shared files yet.</Empty>
          ) : (
            <ul className="flex flex-col">
              {files.map((f) => (
                <li key={f.id} className="flex items-center gap-3 border-b border-line py-2.5 last:border-0">
                  <Download className="size-4 shrink-0 text-accent" aria-hidden />
                  <a href={`/api/files/${f.key}`} download={f.name} className="min-w-0 flex-1 truncate font-semibold hover:underline">
                    {f.name}
                  </a>
                  <span className="text-xs text-muted">
                    {f.version > 1 ? `v${f.version} · ` : ""}
                    {size(f.size)} · {f.projectName} · {timeAgo(f.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <CardTitle>Whiteboards</CardTitle>
          {boards.length === 0 ? (
            <Empty>No shared boards.</Empty>
          ) : (
            <ul className="flex flex-col gap-2">
              {boards.map((b) => (
                <li key={b.id}>
                  <Link href={`/portal/boards/${b.id}${q}`} className="flex items-center gap-3 rounded-[var(--radius-control)] border-2 border-outline p-3 hover:bg-tint">
                    <PenTool className="size-5 text-accent" aria-hidden />
                    <span>
                      <span className="block font-semibold">{b.title}</span>
                      <span className="text-xs text-muted">
                        {b.projectName} · updated {timeAgo(b.updatedAt)}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </PortalShell>
  );
}
