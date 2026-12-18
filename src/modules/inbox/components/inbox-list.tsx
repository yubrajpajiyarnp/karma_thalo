"use client";
import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Archive, ArchiveRestore, Bell, CheckCheck, Siren } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Empty, Kbd } from "@/components/ui/primitives";
import { timeAgo } from "@/lib/format";
import { useRealtime } from "@/lib/use-realtime";
import { cn } from "@/lib/utils";
import { archive, markAllRead, markRead } from "../server/actions";

export type InboxItem = { id: string; kind: string; title: string; body: string | null; href: string | null; urgent: boolean; readAt: Date | null; archivedAt: Date | null; createdAt: Date };

export function InboxList({ items, view, userId }: { items: InboxItem[]; view: "unread" | "all" | "archived"; userId: string }) {
  const router = useRouter();
  const [, start] = useTransition();
  const [list, apply] = useOptimistic(items, (state, u: { ids: string[]; op: "read" | "unread" | "archive" | "restore" }) =>
    u.op === "archive" || u.op === "restore" || (u.op === "read" && view === "unread")
      ? state.filter((i) => !u.ids.includes(i.id))
      : state.map((i) => (u.ids.includes(i.id) ? { ...i, readAt: u.op === "read" ? new Date() : null } : i)),
  );
  const [cursor, setCursor] = useState(0);
  const refs = useRef<(HTMLLIElement | null)[]>([]);
  const active = list[Math.min(cursor, list.length - 1)];

  useRealtime([`user:${userId}`], (_c, data) => {
    if ((data as { type?: string }).type === "notification") router.refresh();
  });

  function act(ids: string[], op: "read" | "unread" | "archive" | "restore") {
    start(async () => {
      apply({ ids, op });
      if (op === "archive" || op === "restore") await archive(ids, op === "archive");
      else await markRead(ids, op === "read");
      router.refresh();
    });
  }
  function open(i: InboxItem) {
    if (!i.readAt) act([i.id], "read");
    if (i.href) router.push(i.href);
  }

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement;
      if (e.metaKey || e.ctrlKey || e.altKey || t.closest("input, textarea, select, [contenteditable=true], [role=dialog]")) return;
      if (!list.length) return;
      if (e.key === "j" || e.key === "ArrowDown") setCursor((c) => Math.min(c + 1, list.length - 1));
      else if (e.key === "k" || e.key === "ArrowUp") setCursor((c) => Math.max(c - 1, 0));
      else if (e.key === "e" && active) act([active.id], view === "archived" ? "restore" : "archive");
      else if (e.key === "u" && active) act([active.id], active.readAt ? "unread" : "read");
      else if (e.key === "Enter" && active && t === document.body) open(active);
      else return;
      e.preventDefault();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  useEffect(() => {
    refs.current[cursor]?.scrollIntoView({ block: "nearest" });
  }, [cursor]);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
        <span className="flex flex-wrap items-center gap-2">
          <Kbd>J</Kbd>/<Kbd>K</Kbd> move · <Kbd>Enter</Kbd> open · <Kbd>E</Kbd> {view === "archived" ? "restore" : "archive"} · <Kbd>U</Kbd> read/unread
        </span>
        {view !== "archived" && list.some((i) => !i.readAt) && (
          <Button size="sm" variant="secondary" onClick={() => start(async () => void (await markAllRead(), router.refresh()))}>
            <CheckCheck /> Mark all read
          </Button>
        )}
      </div>
      {list.length === 0 ? (
        <Empty>{view === "unread" ? "You're all caught up." : view === "archived" ? "Nothing archived." : "No notifications yet."}</Empty>
      ) : (
        <ul className="flex flex-col" aria-label="Notifications">
          {list.map((i, idx) => (
            <li
              key={i.id}
              ref={(el) => {
                refs.current[idx] = el;
              }}
              data-testid="notification"
              aria-current={idx === cursor ? "true" : undefined}
              className={cn("group flex items-start gap-3 rounded-lg border-b border-line px-3 py-3", idx === cursor && "bg-tint ring-2 ring-accent", i.urgent && "border-l-4 border-l-critical")}
              onMouseEnter={() => setCursor(idx)}
            >
              <span className={cn("mt-1 grid size-8 shrink-0 place-items-center rounded-full border-2 border-outline", i.urgent ? "bg-critical text-on-critical" : "bg-surface")}>
                {i.urgent ? <Siren className="size-4" /> : <Bell className="size-4" />}
              </span>
              <button type="button" className="min-w-0 flex-1 text-left" onClick={() => open(i)}>
                <span className={cn("block", !i.readAt ? "font-bold" : "text-muted")}>
                  {!i.readAt && <span className="mr-1.5 inline-block size-2 rounded-full bg-accent align-middle" aria-label="Unread" />}
                  {i.title}
                </span>
                {i.body && <span className="block truncate text-sm text-muted">{i.body}</span>}
                <span className="font-mono text-[11px] text-muted">{timeAgo(i.createdAt)}</span>
              </button>
              <Button
                size="icon"
                variant="ghost"
                className="size-8 opacity-60 group-hover:opacity-100"
                aria-label={view === "archived" ? `Restore ${i.title}` : `Archive ${i.title}`}
                onClick={() => act([i.id], view === "archived" ? "restore" : "archive")}
              >
                {view === "archived" ? <ArchiveRestore /> : <Archive />}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
