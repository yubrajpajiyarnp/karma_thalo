"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Dialog as D } from "radix-ui";
import { EmergencyAlert } from "@/modules/incidents/components/raise-emergency";
import { BottomNav } from "./bottom-nav";
import { NotificationToaster } from "./notification-toaster";
import { Sidebar, type SidebarCounts } from "./sidebar";
import { TopBar } from "./top-bar";

export function AppShell({
  user,
  workspaceName,
  counts,
  canInvite,
  projects,
  canRaise,
  alerts,
  ids,
  children,
}: {
  user: { name: string; image: string | null; roleName: string };
  workspaceName: string;
  counts: SidebarCounts;
  canInvite: boolean;
  projects: { id: string; name: string }[];
  canRaise: boolean;
  alerts: { incidentId: string; title: string; severity: string; startedAt: Date }[];
  ids: { userId: string; workspaceId: string };
  children: React.ReactNode;
}) {
  const [navOpen, setNavOpen] = useState(false);
  const pathname = usePathname();
  // eslint-disable-next-line react-hooks/set-state-in-effect -- close mobile nav after navigating
  useEffect(() => setNavOpen(false), [pathname]);

  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 overflow-y-auto lg:block">
        <Sidebar workspaceName={workspaceName} counts={counts} canInvite={canInvite} />
      </aside>
      <D.Root open={navOpen} onOpenChange={setNavOpen}>
        <D.Portal>
          <D.Overlay className="fixed inset-0 z-40 bg-[#1b1f4b]/40 lg:hidden" />
          <D.Content className="fixed inset-y-0 left-0 z-50 w-72 overflow-y-auto lg:hidden">
            <D.Title className="sr-only">Navigation</D.Title>
            <D.Description className="sr-only">Main navigation</D.Description>
            <Sidebar workspaceName={workspaceName} counts={counts} canInvite={canInvite} drawer />
          </D.Content>
        </D.Portal>
      </D.Root>
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar user={user} projects={projects} canRaise={canRaise} />
        <main id="main" className="mx-auto w-full max-w-[1400px] flex-1 px-4 pt-5 pb-[calc(5.5rem+env(safe-area-inset-bottom))] sm:px-6 sm:pt-6 lg:px-8 lg:pb-6">
          {children}
        </main>
      </div>
      <BottomNav chatUnread={counts.chat ?? 0} sos={Boolean(counts.openIncidents)} onMore={() => setNavOpen(true)} />
      <EmergencyAlert pending={alerts} userId={ids.userId} workspaceId={ids.workspaceId} />
      <NotificationToaster userId={ids.userId} />
    </div>
  );
}
