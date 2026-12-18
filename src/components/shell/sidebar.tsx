"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Siren, UserPlus } from "lucide-react";
import { NAV } from "@/lib/nav";
import { cn } from "@/lib/utils";

export type SidebarCounts = { inbox?: number; criticalBugs?: number; openIncidents?: number; chat?: number };

export function Sidebar({ workspaceName, counts, canInvite }: { workspaceName: string; counts: SidebarCounts; canInvite: boolean }) {
  const pathname = usePathname();
  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(href + "/"));

  return (
    <nav aria-label="Main" className="flex h-full flex-col gap-1 bg-sidebar p-4 text-sidebar-text">
      <Link href="/" className="mb-1 flex items-center gap-2.5 px-2 py-1 text-white">
        <span
          aria-hidden
          className="grid size-9 place-items-center rounded-xl border-2 border-white bg-accent font-display text-lg font-bold"
        >
          क
        </span>
        <span className="font-display text-xl font-bold tracking-tight">
          कर्म थलो<span className="text-marigold">.</span>
        </span>
      </Link>
      <p className="mb-3 truncate px-2 font-mono text-[11px] tracking-wide text-sidebar-text/80 uppercase">{workspaceName}</p>

      {counts.openIncidents ? (
        <Link
          href="/chat/incident-room"
          className="mb-2 flex items-center gap-2 rounded-xl border-2 border-white bg-critical px-3 py-2 text-sm font-semibold text-white"
        >
          <Siren className="size-4" /> #incident-room · {counts.openIncidents} open
        </Link>
      ) : null}

      <ul className="flex flex-col gap-0.5">
        {NAV.map((item) => {
          const active = isActive(item.href);
          const Icon = item.icon;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-2.5 rounded-[10px] px-3 py-2 text-sm",
                  // No colour transition on the active item: it must show full contrast the moment the page lands.
                  active ? "bg-marigold font-semibold text-on-marigold" : "transition-colors hover:bg-sidebar-hover hover:text-white",
                )}
              >
                <Icon className="size-4 shrink-0" aria-hidden />
                <span className="flex-1">{item.label}</span>
                {item.href === "/inbox" && counts.inbox ? (
                  <span className="rounded-full bg-accent px-1.5 font-mono text-[11px] font-semibold text-white">{counts.inbox}</span>
                ) : null}
                {item.href === "/chat" && counts.openIncidents ? (
                  <span className="rounded-full bg-critical px-1.5 font-mono text-[10px] font-semibold text-white">SOS</span>
                ) : item.href === "/chat" && counts.chat ? (
                  <span className="rounded-full bg-accent px-1.5 font-mono text-[11px] font-semibold text-white">{counts.chat}</span>
                ) : null}
                {item.href === "/bugs" && counts.criticalBugs ? (
                  <span className="rounded-full bg-critical px-1.5 font-mono text-[10px] font-semibold text-white">
                    {counts.criticalBugs} critical
                  </span>
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>

      {canInvite && (
        <div className="mt-auto rounded-2xl border-2 border-white/80 bg-sidebar-hover p-4 text-white">
          <p className="font-display font-bold">New teammate?</p>
          <p className="mt-1 text-[13px] text-sidebar-text">Invite them, pick a role, done in a minute.</p>
          <Link
            href="/settings/people"
            className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-marigold px-3 py-1.5 text-[13px] font-semibold text-on-marigold"
          >
            <UserPlus className="size-4" /> Invite people
          </Link>
        </div>
      )}
    </nav>
  );
}
