"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LogOut, Moon, Siren, UserPlus, UserRound } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { LogoMark } from "@/components/brand/logo-mark";
import { NAV } from "@/lib/nav";
import { cn } from "@/lib/utils";

export type SidebarCounts = { inbox?: number; criticalBugs?: number; openIncidents?: number; chat?: number };

export function Sidebar({ workspaceName, counts, canInvite, drawer }: { workspaceName: string; counts: SidebarCounts; canInvite: boolean; drawer?: boolean }) {
  const pathname = usePathname();
  const router = useRouter();
  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(href + "/"));

  return (
    <nav aria-label="Main" className="flex h-full flex-col gap-1 bg-sidebar p-4 text-sidebar-text">
      <Link href="/" className="mb-1 flex items-center gap-2.5 px-2 py-1 text-white">
        <LogoMark className="size-9 shrink-0 rounded-xl ring-2 ring-white/80" />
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

      {drawer && (
        // Phones: the top bar is kept to search + SOS, so profile, theme and sign-out live here.
        <div className="mt-4 grid grid-cols-3 gap-2 text-[12px]">
          <Link href="/settings/profile" className="flex flex-col items-center gap-1 rounded-xl border-2 border-white/30 py-2.5 hover:bg-sidebar-hover">
            <UserRound className="size-5" aria-hidden /> Profile
          </Link>
          <button
            type="button"
            className="flex flex-col items-center gap-1 rounded-xl border-2 border-white/30 py-2.5 hover:bg-sidebar-hover"
            onClick={() => {
              const dark = document.documentElement.classList.toggle("dark");
              localStorage.setItem("kt-theme", dark ? "dark" : "light");
            }}
          >
            <Moon className="size-5" aria-hidden /> Theme
          </button>
          <button
            type="button"
            className="flex flex-col items-center gap-1 rounded-xl border-2 border-white/30 py-2.5 hover:bg-sidebar-hover"
            onClick={async () => {
              await authClient.signOut();
              router.push("/sign-in");
              router.refresh();
            }}
          >
            <LogOut className="size-5" aria-hidden /> Sign out
          </button>
        </div>
      )}

      {canInvite && (
        <div className={cn("mt-auto rounded-2xl border-2 border-white/80 bg-sidebar-hover p-4 text-white", drawer && "mt-4")}>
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
