import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db, schema as s } from "@/server/db";
import { can } from "@/server/rbac/can";
import { getCurrentMember, getSession } from "@/server/session";
import { getObject } from "@/server/storage";

// Files are private (DECISIONS #15). Avatars: any member of the workspace in the key (ws/<id>/avatars/...).
// Everything else must be a known attachment the viewer may see: staff need access to its project;
// client contacts only get files shared with the client.
export async function GET(_req: Request, ctx: RouteContext<"/api/files/[...key]">) {
  const { key } = await ctx.params;
  if (key[0] !== "ws" || !key[1] || key.some((k) => k === ".." || k === "")) return new NextResponse("Bad key", { status: 400 });
  if (!(await getSession())) return new NextResponse("Unauthorized", { status: 401 });
  const me = await getCurrentMember();
  if (me.workspaceId !== key[1]) return new NextResponse("Forbidden", { status: 403 });
  const full = key.join("/");

  let filename: string | null = null;
  if (key[2] !== "avatars") {
    const [a] = await db
      .select({ name: s.attachment.name, projectId: s.attachment.projectId, clientVisible: s.attachment.clientVisible, projectClientId: s.project.clientId })
      .from(s.attachment)
      .leftJoin(s.project, eq(s.project.id, s.attachment.projectId))
      .where(and(eq(s.attachment.key, full), eq(s.attachment.workspaceId, me.workspaceId)))
      .limit(1);
    if (!a) return new NextResponse("Not found", { status: 404 });
    const allowed = me.clientId
      ? a.clientVisible && !!a.projectClientId && a.projectClientId === me.clientId
      : !a.projectId || can(me, "project:view", { workspaceId: me.workspaceId, projectId: a.projectId });
    if (!allowed) return new NextResponse("Forbidden", { status: 403 });
    filename = a.name;
  }

  try {
    const obj = await getObject(full);
    const headers: Record<string, string> = { "content-type": obj.contentType, "cache-control": "private, max-age=3600", "x-content-type-options": "nosniff" };
    if (filename) headers["content-disposition"] = `inline; filename*=UTF-8''${encodeURIComponent(filename)}`;
    return new NextResponse(obj.body as ReadableStream, { headers });
  } catch {
    return new NextResponse("Not found", { status: 404 });
  }
}
