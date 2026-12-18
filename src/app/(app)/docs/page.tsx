import type { Metadata } from "next";
import Link from "next/link";
import { Download, FileText } from "lucide-react";
import { Chip } from "@/components/ui/chip";
import { Card, Empty, PageTitle } from "@/components/ui/primitives";
import { fmt, timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";
import { getCalendarFilters } from "@/modules/calendar/server/queries";
import { ClientVisibleToggle, NewDocDialog, UploadFiles } from "@/modules/docs/components/docs-actions";
import { listDocs } from "@/modules/docs/server/queries";
import { listFiles } from "@/modules/files/server/queries";
import { can } from "@/server/rbac/can";
import { requirePagePermission } from "@/server/session";

export const metadata: Metadata = { title: "Docs & files" };

function size(n: number) {
  return n < 1024 ? `${n} B` : n < 1024 ** 2 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1024 ** 2).toFixed(1)} MB`;
}
const FROM: Record<string, string> = { library: "Library", task: "Task", bug: "Bug" };

export default async function DocsPage({ searchParams }: PageProps<"/docs">) {
  const me = await requirePagePermission("project:view");
  const sp = await searchParams;
  const projectId = typeof sp.project === "string" ? sp.project : null;
  const q = typeof sp.q === "string" ? sp.q : null;
  const tab = sp.tab === "files" ? "files" : "docs";
  const [{ projects }, docs, files] = await Promise.all([getCalendarFilters(me), tab === "docs" ? listDocs(me, projectId) : Promise.resolve([]), tab === "files" ? listFiles(me, { projectId, q }) : Promise.resolve([])]);
  const edit = can(me, "doc:edit");
  const href = (patch: Record<string, string | null>) => {
    const p = new URLSearchParams();
    const m = { tab: tab === "files" ? "files" : null, project: projectId, ...patch };
    for (const [k, v] of Object.entries(m)) if (v) p.set(k, v);
    return `/docs${p.size ? `?${p}` : ""}`;
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageTitle>Docs & files</PageTitle>
        {edit && tab === "docs" && <NewDocDialog projects={projects} defaultProjectId={projectId} />}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <nav aria-label="Docs sections" className="flex gap-1 rounded-full border-2 border-outline bg-surface p-1">
          {(
            [
              ["docs", "Docs"],
              ["files", "Files"],
            ] as const
          ).map(([k, label]) => (
            <Link key={k} href={href({ tab: k === "files" ? "files" : null })} aria-current={tab === k ? "page" : undefined} className={cn("rounded-full px-4 py-1.5 text-sm font-semibold", tab === k ? "bg-ink text-white" : "hover:bg-tint")}>
              {label}
            </Link>
          ))}
        </nav>
        <nav aria-label="Project" className="flex flex-wrap gap-1.5 text-sm">
          <Link href={href({ project: null })} className={cn("rounded-full border-2 border-outline px-3 py-1", !projectId ? "bg-marigold text-on-marigold" : "bg-surface")}>
            All
          </Link>
          {projects.map((p) => (
            <Link key={p.id} href={href({ project: p.id })} className={cn("rounded-full border-2 border-outline px-3 py-1", projectId === p.id ? "bg-marigold text-on-marigold" : "bg-surface")}>
              {p.name}
            </Link>
          ))}
        </nav>
      </div>

      {tab === "docs" ? (
        docs.length === 0 ? (
          <Card>
            <Empty>No docs here yet.</Empty>
          </Card>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {docs.map((d) => (
              <li key={d.id}>
                <Link href={`/docs/${d.id}`} className="card flex h-full gap-3 p-5 transition-transform hover:-translate-y-0.5">
                  <FileText className="size-6 shrink-0 text-accent" aria-hidden />
                  <span className="min-w-0">
                    <span className="block font-display text-lg font-bold">{d.title}</span>
                    <span className="block text-xs text-muted">
                      {d.projectName ?? "Whole studio"} · edited {timeAgo(d.updatedAt)}
                      {d.editor ? ` by ${d.editor}` : ""}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )
      ) : (
        <Card className="flex flex-col gap-4 p-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            {edit ? <UploadFiles projects={projects} defaultProjectId={projectId} /> : <span />}
            <form action="/docs" className="flex gap-2">
              <input type="hidden" name="tab" value="files" />
              {projectId && <input type="hidden" name="project" value={projectId} />}
              <input name="q" defaultValue={q ?? ""} aria-label="Search files" placeholder="Search files" className="h-10 rounded-[var(--radius-control)] border-2 border-outline bg-surface px-3 text-sm" />
            </form>
          </div>
          {files.length === 0 ? (
            <Empty>No files {q ? "match" : "yet"}.</Empty>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead>
                  <tr className="label-mono text-left text-muted">
                    {["File", "From", "Project", "Size", "Uploaded", ...(can(me, "project:invite_client") ? ["Client"] : [])].map((h) => (
                      <th key={h} scope="col" className="border-b-2 border-outline px-2 py-2">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {files.map((f) => (
                    <tr key={f.id} className="align-top">
                      <td className="border-b border-line px-2 py-2">
                        <a href={`/api/files/${f.key}`} className="inline-flex items-center gap-1.5 font-semibold hover:underline" download={f.name}>
                          <Download className="size-3.5" /> {f.name}
                        </a>
                        {f.version > 1 && <Chip tone="tint" className="ml-2">v{f.version}</Chip>}
                        {f.older.length > 0 && (
                          <details className="mt-1 text-xs text-muted">
                            <summary className="cursor-pointer">{f.older.length} older {f.older.length === 1 ? "version" : "versions"}</summary>
                            <ul className="mt-1 flex flex-col gap-0.5">
                              {f.older.map((o) => (
                                <li key={o.id}>
                                  <a href={`/api/files/${o.key}`} className="underline" download={o.name}>
                                    v{o.version}
                                  </a>{" "}
                                  · {fmt.day.format(o.createdAt)} · {o.by}
                                </li>
                              ))}
                            </ul>
                          </details>
                        )}
                      </td>
                      <td className="border-b border-line px-2 py-2 text-xs">{FROM[f.entityType] ?? f.entityType}</td>
                      <td className="border-b border-line px-2 py-2 text-xs">{f.projectName ?? "Whole studio"}</td>
                      <td className="border-b border-line px-2 py-2 font-mono text-xs">{size(f.size)}</td>
                      <td className="border-b border-line px-2 py-2 text-xs">
                        {timeAgo(f.createdAt)}
                        {f.by ? ` · ${f.by}` : ""}
                      </td>
                      {can(me, "project:invite_client") && (
                        <td className="border-b border-line px-2 py-2">{f.projectId ? <ClientVisibleToggle id={f.id} visible={f.clientVisible} name={f.name} /> : null}</td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
