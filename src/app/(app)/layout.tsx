import { and, asc, eq, isNull } from "drizzle-orm";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/shell/app-shell";
import { chatUnreadTotal } from "@/modules/chat/server/queries";
import { getSidebarCounts } from "@/modules/dashboard/server/queries";
import { myPendingAlerts } from "@/modules/incidents/server/queries";
import { scopeProjects } from "@/modules/projects/server/queries";
import { db, schema as s } from "@/server/db";
import { ensureJobs } from "@/server/jobs";
import { can } from "@/server/rbac/can";
import { getCurrentMember } from "@/server/session";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const me = await getCurrentMember();
  // Client contacts (and anyone holding the Client role) live in the portal, never the studio app.
  if (me.clientId || me.roleKey === "client") redirect("/portal");
  void ensureJobs();
  const staff = !me.clientId;
  const [counts, chat, alerts, projects] = await Promise.all([
    getSidebarCounts(me),
    staff && can(me, "chat:use") ? chatUnreadTotal(me) : Promise.resolve(0),
    staff ? myPendingAlerts(me) : Promise.resolve([]),
    can(me, "incident:raise")
      ? db
          .select({ id: s.project.id, name: s.project.name })
          .from(s.project)
          .where(and(eq(s.project.workspaceId, me.workspaceId), isNull(s.project.deletedAt), scopeProjects(me)))
          .orderBy(asc(s.project.name))
      : Promise.resolve([]),
  ]);
  return (
    <AppShell
      user={{ name: me.name, image: me.image, roleName: me.roleName }}
      workspaceName={me.workspaceName}
      counts={{ ...counts, chat }}
      canInvite={can(me, "people:invite")}
      projects={projects}
      canRaise={can(me, "incident:raise")}
      alerts={alerts}
      ids={{ userId: me.userId, workspaceId: me.workspaceId }}
    >
      {children}
    </AppShell>
  );
}
