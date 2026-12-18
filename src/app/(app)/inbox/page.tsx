import type { Metadata } from "next";
import Link from "next/link";
import { Settings } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, PageTitle } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import { InboxList } from "@/modules/inbox/components/inbox-list";
import { inboxCounts, listNotifications, type InboxView } from "@/modules/inbox/server/queries";
import { getCurrentMember } from "@/server/session";

export const metadata: Metadata = { title: "Inbox" };

export default async function InboxPage({ searchParams }: PageProps<"/inbox">) {
  const me = await getCurrentMember();
  const sp = await searchParams;
  const view: InboxView = sp.view === "all" || sp.view === "archived" ? sp.view : "unread";
  const [items, counts] = await Promise.all([listNotifications(me, view), inboxCounts(me)]);
  const tabs: [InboxView, string][] = [
    ["unread", `Unread · ${counts.unread}`],
    ["all", `All · ${counts.all}`],
    ["archived", "Archived"],
  ];
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <div className="flex items-end justify-between gap-4">
        <PageTitle>Inbox</PageTitle>
        <Button variant="secondary" asChild>
          <Link href="/settings/notifications">
            <Settings /> Preferences
          </Link>
        </Button>
      </div>
      <nav aria-label="Inbox views" className="flex w-fit gap-1 rounded-full border-2 border-outline bg-surface p-1">
        {tabs.map(([k, label]) => (
          <Link key={k} href={k === "unread" ? "/inbox" : `/inbox?view=${k}`} aria-current={view === k ? "page" : undefined} className={cn("rounded-full px-4 py-1.5 text-sm font-semibold", view === k ? "bg-ink text-white" : "hover:bg-tint")}>
            {label}
          </Link>
        ))}
      </nav>
      <Card className="p-3">
        <InboxList key={view} items={items} view={view} userId={me.userId} />
      </Card>
    </div>
  );
}
