import { AppShell } from "@/components/shell/app-shell";
import { getSidebarCounts } from "@/modules/dashboard/server/queries";
import { can } from "@/server/rbac/can";
import { getCurrentMember } from "@/server/session";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const me = await getCurrentMember();
  const counts = await getSidebarCounts(me);
  return (
    <AppShell
      user={{ name: me.name, image: me.image, roleName: me.roleName }}
      workspaceName={me.workspaceName}
      counts={counts}
      canInvite={can(me, "people:invite")}
    >
      {children}
    </AppShell>
  );
}
