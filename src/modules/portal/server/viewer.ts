import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db, schema as s } from "@/server/db";
import { can } from "@/server/rbac/can";
import { getCurrentMember, type CurrentMember } from "@/server/session";

export type PortalViewer = { me: CurrentMember; workspaceId: string; clientId: string; clientName: string; preview: boolean };

/**
 * Who is looking at the portal. Client contacts see their own client. Staff who manage clients can
 * preview any client's portal read-only with ?client=<id>. Everyone else goes back to the app.
 */
export async function getPortalViewer(previewClientId?: string | null): Promise<PortalViewer> {
  const me = await getCurrentMember();
  const clientId = me.clientId ?? (previewClientId && can(me, "project:invite_client") ? previewClientId : null);
  if (!clientId) redirect(me.clientId === null && me.roleKey === "client" ? "/no-workspace" : "/");
  const [c] = await db
    .select({ id: s.client.id, name: s.client.name })
    .from(s.client)
    .where(and(eq(s.client.id, clientId), eq(s.client.workspaceId, me.workspaceId), isNull(s.client.deletedAt)));
  if (!c) redirect(me.clientId ? "/no-workspace" : "/clients");
  return { me, workspaceId: me.workspaceId, clientId: c.id, clientName: c.name, preview: !me.clientId };
}
