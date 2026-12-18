import { NextResponse } from "next/server";
import { getObject } from "@/server/storage";
import { getSession } from "@/server/session";
import { db, schema as s } from "@/server/db";
import { and, eq } from "drizzle-orm";

// Files are private: served only to signed-in members of the workspace in the key (ws/<id>/...).
export async function GET(_req: Request, ctx: RouteContext<"/api/files/[...key]">) {
  const { key } = await ctx.params;
  if (key[0] !== "ws" || !key[1] || key.some((k) => k === ".." || k === "")) return new NextResponse("Bad key", { status: 400 });
  const session = await getSession();
  if (!session) return new NextResponse("Unauthorized", { status: 401 });
  const [m] = await db
    .select({ id: s.membership.id })
    .from(s.membership)
    .where(and(eq(s.membership.userId, session.user.id), eq(s.membership.workspaceId, key[1]), eq(s.membership.active, true)))
    .limit(1);
  if (!m) return new NextResponse("Forbidden", { status: 403 });
  try {
    const obj = await getObject(key.join("/"));
    return new NextResponse(obj.body as ReadableStream, {
      headers: { "content-type": obj.contentType, "cache-control": "private, max-age=3600" },
    });
  } catch {
    return new NextResponse("Not found", { status: 404 });
  }
}
