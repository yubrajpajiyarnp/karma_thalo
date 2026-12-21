"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { FolderKanban, Home, LayoutGrid, ListTodo, MessagesSquare } from "lucide-react";
import { cn } from "@/lib/utils";

const TABS = [
  { href: "/", label: "Home", icon: Home },
  { href: "/my-work", label: "My Work", icon: ListTodo },
  { href: "/chat", label: "Chat", icon: MessagesSquare },
  { href: "/projects", label: "Projects", icon: FolderKanban },
] as const;

/** Phones and small tablets: the four places people go most, one thumb away. "More" opens the full menu. */
export function BottomNav({ chatUnread, sos, onMore }: { chatUnread: number; sos: boolean; onMore: () => void }) {
  const pathname = usePathname();
  const active = (href: string) => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(href + "/"));
  const inTabs = TABS.some((t) => active(t.href));
  const item = "relative flex flex-1 flex-col items-center justify-center gap-0.5 pt-1.5 pb-1 text-[11px] font-medium";
  const pill = (on: boolean) => cn("grid h-7 w-12 place-items-center rounded-full transition-colors", on ? "bg-marigold text-on-marigold" : "text-muted");

  return (
    <nav aria-label="Quick" className="fixed inset-x-0 bottom-0 z-30 border-t-2 border-outline bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
      <ul className="mx-auto flex h-16 max-w-lg">
        {TABS.map(({ href, label, icon: Icon }) => {
          const on = active(href);
          return (
            <li key={href} className="flex flex-1">
              <Link href={href} aria-current={on ? "page" : undefined} className={cn(item, on ? "text-ink" : "text-muted")}>
                <span className={pill(on)}>
                  <Icon className="size-5" aria-hidden />
                </span>
                {label}
                {href === "/chat" && (sos || chatUnread > 0) && (
                  <span
                    className={cn(
                      "absolute top-1 left-[calc(50%+6px)] min-w-5 rounded-full border-2 border-surface px-1 text-center font-mono text-[10px] leading-4 font-bold text-white",
                      sos ? "bg-critical" : "bg-accent",
                    )}
                  >
                    {sos ? "SOS" : chatUnread > 99 ? "99+" : chatUnread}
                  </span>
                )}
              </Link>
            </li>
          );
        })}
        <li className="flex flex-1">
          <button type="button" onClick={onMore} className={cn(item, !inTabs ? "text-ink" : "text-muted")}>
            <span className={pill(!inTabs)}>
              <LayoutGrid className="size-5" aria-hidden />
            </span>
            More
          </button>
        </li>
      </ul>
    </nav>
  );
}
