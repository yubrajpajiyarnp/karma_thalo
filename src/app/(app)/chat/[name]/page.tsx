import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Hash, Lock, Megaphone, Siren } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { ChatRoom } from "@/modules/chat/components/chat-room";
import { IncidentBanner, IncidentPanel } from "@/modules/incidents/components/incident-room";
import { canPost, channelMembers, getMessages, getThread, loadChannel } from "@/modules/chat/server/queries";
import { getOpenIncidents } from "@/modules/incidents/server/queries";
import { listStaff } from "@/modules/calendar/server/queries";
import { scopeProjects } from "@/modules/projects/server/queries";
import { and, asc, eq, isNull } from "drizzle-orm";
import { db, schema as s } from "@/server/db";
import { ForbiddenError, can } from "@/server/rbac/can";
import { requirePagePermission } from "@/server/session";

export async function generateMetadata({ params }: PageProps<"/chat/[name]">): Promise<Metadata> {
  const { name } = await params;
  return { title: name.startsWith("dm-") ? "Direct message" : `#${decodeURIComponent(name)}` };
}

export default async function ChannelPage({ params, searchParams }: PageProps<"/chat/[name]">) {
  const me = await requirePagePermission("chat:use");
  const name = decodeURIComponent((await params).name);
  const { thread: threadId } = await searchParams;
  const channel = await loadChannel(me, name).catch((e) => {
    if (e instanceof ForbiddenError) notFound();
    throw e;
  });

  const isRoom = channel.kind === "incident";
  const [messages, thread, members, incidents, projects, staff] = await Promise.all([
    getMessages(me, channel.id),
    typeof threadId === "string" ? getThread(me, channel.id, threadId) : Promise.resolve(null),
    channelMembers(channel.id, me.workspaceId, channel.kind),
    isRoom ? getOpenIncidents(me) : Promise.resolve([]),
    db
      .select({ id: s.project.id, name: s.project.name })
      .from(s.project)
      .where(and(eq(s.project.workspaceId, me.workspaceId), isNull(s.project.deletedAt), scopeProjects(me)))
      .orderBy(asc(s.project.name)),
    isRoom ? listStaff(me.workspaceId) : Promise.resolve([]),
  ]);
  const incident = incidents[0] ?? null;
  const other = channel.kind === "dm" ? members.find((m) => m.id !== me.userId) : null;
  const title = other ? other.name : channel.name;
  const Icon = isRoom ? Siren : channel.kind === "announcements" ? Megaphone : channel.isPrivate ? Lock : Hash;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="hidden items-center gap-3 border-b-2 border-outline px-4 py-2.5 md:flex">
        {other ? <Avatar name={other.name} src={other.image} presence={other.presence ?? undefined} size="sm" /> : <Icon className="size-5 shrink-0" aria-hidden />}
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-display text-lg font-bold">{title}</h1>
          {channel.topic && <p className="truncate text-xs text-muted">{channel.topic}</p>}
        </div>
        <div className="hidden items-center gap-2 sm:flex" title={members.map((m) => m.name).join(", ")}>
          <span className="flex -space-x-1.5">
            {members.slice(0, 5).map((m) => (
              <Avatar key={m.id} name={m.name} src={m.image} size="xs" />
            ))}
          </span>
          <span className="font-mono text-xs text-muted">{members.length}</span>
        </div>
      </header>
      {incident && <IncidentBanner incident={incident} me={me.userId} />}
      <div className="flex min-h-0 flex-1">
        <ChatRoom
          ctx={{ me: me.userId, meName: me.name, meImage: me.image, channelId: channel.id, channelName: channel.name, projects }}
          messages={messages}
          thread={thread && thread.length ? thread : null}
          canPost={canPost(me, channel)}
          urgentAllowed={isRoom || can(me, "incident:manage")}
          placeholder={other ? `Message ${other.name.split(" ")[0]}` : `Message #${channel.name}`}
        />
        {incident && !thread && (
          <div className="hidden lg:flex">
            <IncidentPanel incident={incident} people={staff.map((p) => ({ id: p.id, name: p.name }))} canManage={can(me, "incident:manage") || incident.leadId === me.userId} />
          </div>
        )}
      </div>
    </div>
  );
}
