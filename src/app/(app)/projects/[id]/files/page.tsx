import { FileText } from "lucide-react";
import { Card, Empty } from "@/components/ui/primitives";
import { bytes, fmt } from "@/lib/format";
import { ProjectUpload } from "@/modules/projects/components/project-upload";
import { getProjectFiles } from "@/modules/projects/server/queries";
import { getCurrentMember } from "@/server/session";

export default async function FilesPage({ params }: PageProps<"/projects/[id]/files">) {
  const { id } = await params;
  const me = await getCurrentMember();
  const files = await getProjectFiles(me, id);
  return (
    <Card>
      <div className="mb-4 flex items-center justify-between">
        <h2 className="font-display text-xl font-bold">Files · {files.length}</h2>
        <ProjectUpload projectId={id} />
      </div>
      {files.length === 0 ? (
        <Empty>No files yet. Uploading the same file name again keeps the old versions.</Empty>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {files.map((f) => (
            <li key={f.id}>
              <a href={`/api/files/${f.key}`} target="_blank" rel="noreferrer" className="flex gap-3 rounded-xl border-2 border-outline p-3 hover:bg-tint">
                {f.contentType.startsWith("image/") ? (
                  // eslint-disable-next-line @next/next/no-img-element -- private file preview through auth route
                  <img src={`/api/files/${f.key}`} alt="" className="size-14 shrink-0 rounded-lg border border-line object-cover" />
                ) : (
                  <FileText className="size-14 shrink-0 p-2 text-muted" aria-hidden />
                )}
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{f.name}</span>
                  <span className="block font-mono text-[11px] text-muted">
                    v{f.version} · {bytes(f.size)} · {fmt.day.format(f.createdAt)}
                  </span>
                  <span className="block text-xs text-muted">{f.uploader}</span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
