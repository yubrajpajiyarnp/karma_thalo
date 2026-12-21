import type { Metadata } from "next";
import { ChannelSidebar } from "@/modules/chat/components/channel-sidebar";
import { ChannelSwitcher } from "@/modules/chat/components/channel-switcher";
import { listChannels } from "@/modules/chat/server/queries";
import { ensureDefaultChannels } from "@/modules/chat/server/system";
import { listStaff } from "@/modules/calendar/server/queries";
import { getOpenIncidents } from "@/modules/incidents/server/queries";
import { requirePagePermission } from "@/server/session";

export const metadata: Metadata = { title: "Team chat" };

export default async function ChatLayout({ children }: LayoutProps<"/chat">) {
  const me = await requirePagePermission("chat:use");
  await ensureDefaultChannels(me.workspaceId);
  const [channels, people, incidents] = await Promise.all([listChannels(me), listStaff(me.workspaceId), getOpenIncidents(me)]);
  const people2 = people.map((p) => ({ id: p.id, name: p.name, image: p.image, presence: p.presence }));
  return (
    // Phones: fill the space between the top bar and the bottom tab bar exactly, so the composer stays in view.
    <div className="-mx-4 -mt-5 -mb-6 flex h-[calc(100dvh-68px-4rem-env(safe-area-inset-bottom))] min-h-[360px] sm:-mx-6 sm:-mt-6 lg:-mx-8 lg:h-[calc(100dvh-66px)]">
      <div className="hidden w-64 shrink-0 border-r-2 border-outline bg-surface/60 md:block">
        <ChannelSidebar channels={channels} people={people2} me={me.userId} workspaceId={me.workspaceId} incidentOpen={incidents.length > 0} />
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="border-b-2 border-outline px-2 py-1.5 md:hidden">
          <ChannelSwitcher channels={channels.map((c) => ({ name: c.name, label: c.kind === "dm" ? `@ ${c.dmWith?.name ?? "DM"}` : `# ${c.name}`, unread: c.unread }))} />
        </div>
        {children}
      </div>
    </div>
  );
}
