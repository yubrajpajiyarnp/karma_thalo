import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { timeAgo } from "@/lib/format";
import { DocEditor } from "@/modules/docs/components/doc-editor";
import { getDoc } from "@/modules/docs/server/queries";
import { can } from "@/server/rbac/can";
import { requirePagePermission } from "@/server/session";

export const metadata: Metadata = { title: "Doc" };

export default async function DocPage({ params }: PageProps<"/docs/[id]">) {
  const me = await requirePagePermission("project:view");
  const { id } = await params;
  const d = await getDoc(me, id);
  if (!d) notFound();
  return (
    <DocEditor
      key={d.id}
      doc={{ id: d.id, title: d.title, content: d.content, version: d.version, projectId: d.projectId, projectName: d.projectName, editor: d.editor }}
      revisions={d.revisions.map((r) => ({ id: r.id, version: r.version, title: r.title, when: timeAgo(r.createdAt), by: r.by }))}
      me={{ id: me.userId }}
      canEdit={can(me, "doc:edit")}
      canDelete={can(me, "doc:edit") && (d.createdBy === me.userId || can(me, "project:edit"))}
    />
  );
}
