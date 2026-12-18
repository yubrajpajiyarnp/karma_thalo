import type { Metadata } from "next";
import { ChannelSidebar } from "@/modules/chat/components/channel-sidebar";
import { ChannelSwitcher } from "@/modules/chat/components/channel-switcher";
import { listChannels } from "@/modules/chat/server/queries";
import { ensureChannel } from "@/modules/chat/server/system";
import { listStaff } from "@/modules/calendar/server/queries";
import { getOpenIncidents } from "@/modules/incidents/server/queries";
import { requirePagePermission } from "@/server/session";

export const metadata: Metadata = { title: "Team chat" };

export default async function ChatLayout({ children }: LayoutProps<"/chat">) {
  const me = await requirePagePermission("chat:use");
  await Promise.all([
    ensureChannel(me.workspaceId, "general", "public", "Studio-wide chat"),
    ensureChannel(me.workspaceId, "announcements", "announcements", "News from the studio"),
    ensureChannel(me.workspaceId, "incident-room", "incident", "Emergencies. Everyone gets an alert."),
  ]);
  const [channels, people, incidents] = await Promise.all([listChannels(me), listStaff(me.workspaceId), getOpenIncidents(me)]);
  const people2 = people.map((p) => ({ id: p.id, name: p.name, image: p.image, presence: p.presence }));
  return (
    <div className="-mx-4 -my-6 flex h-[calc(100dvh-66px)] min-h-[480px] sm:-mx-6 lg:-mx-8">
      <div className="hidden w-64 shrink-0 border-r-2 border-outline bg-surface/60 md:block">
        <ChannelSidebar channels={channels} people={people2} me={me.userId} workspaceId={me.workspaceId} incidentOpen={incidents.length > 0} />
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="border-b-2 border-outline p-2 md:hidden">
          <ChannelSwitcher channels={channels.map((c) => ({ name: c.name, label: c.kind === "dm" ? `@ ${c.dmWith?.name ?? "DM"}` : `# ${c.name}`, unread: c.unread }))} />
        </div>
        {children}
      </div>
    </div>
  );
}
