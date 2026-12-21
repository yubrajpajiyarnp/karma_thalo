"use client";
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { CheckSquare, MessageSquare, Pencil, SendHorizontal, Siren, SmilePlus, Trash2, X } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { FormMessage, Label, Select } from "@/components/ui/primitives";
import { fmt, taskKey } from "@/lib/format";
import { useRealtime } from "@/lib/use-realtime";
import { cn } from "@/lib/utils";
import { deleteMessage, editMessage, messageToTask, sendMessage, toggleReaction } from "../server/actions";
import type { ChatMessage } from "../server/queries";
import { MessageBody } from "./message-body";

const QUICK = ["👍", "✅", "👀", "🙏", "🎉"];
const noopSubscribe = () => () => {};

type Ctx = { me: string; meName: string; meImage: string | null; channelId: string; channelName: string; projects: { id: string; name: string }[] };

// Messages live in this component's state: a new message fetches only what's new from
// /api/chat/messages (a few KB) instead of re-rendering the whole page for everyone.
const ChatSync = createContext<() => void>(() => {});

type Json = Omit<ChatMessage, "createdAt" | "editedAt" | "lastReplyAt"> & { createdAt: string; editedAt: string | null; lastReplyAt: string | null };
const revive = (m: Json): ChatMessage => ({ ...m, createdAt: new Date(m.createdAt), editedAt: m.editedAt ? new Date(m.editedAt) : null, lastReplyAt: m.lastReplyAt ? new Date(m.lastReplyAt) : null });
const isTmp = (m: ChatMessage) => m.id.startsWith("tmp-");

function markReadSoon(channelId: string) {
  void fetch("/api/chat/read", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ channelId }), keepalive: true }).catch(() => {});
}

export function ChatRoom({
  ctx,
  messages: initial,
  thread: initialThread,
  canPost,
  urgentAllowed,
  placeholder,
}: {
  ctx: Ctx;
  messages: ChatMessage[];
  thread: ChatMessage[] | null;
  canPost: boolean;
  urgentAllowed: boolean;
  placeholder: string;
}) {
  const [msgs, setMsgs] = useState(initial);
  const [thread, setThread] = useState(initialThread);
  // New server props (navigation, thread opened/closed): start from them.
  const [seed, setSeed] = useState({ initial, initialThread });
  if (seed.initial !== initial || seed.initialThread !== initialThread) {
    setSeed({ initial, initialThread });
    setMsgs(initial);
    setThread(initialThread);
  }
  const list = useRef<HTMLDivElement>(null);
  const [toTask, setToTask] = useState<ChatMessage | null>(null);
  const latest = useRef({ msgs, threadId: thread?.[0]?.id ?? null });
  useEffect(() => {
    latest.current = { msgs, threadId: thread?.[0]?.id ?? null };
  });

  // One fetch at a time; events arriving meanwhile collapse into one follow-up fetch.
  const queue = useRef<{ busy: boolean; next: "after" | "full" | null }>({ busy: false, next: null });
  const load = useCallback(
    async (mode: "after" | "full") => {
      const qd = queue.current;
      if (qd.busy) {
        qd.next = qd.next === "full" || mode === "full" ? "full" : "after";
        return;
      }
      qd.busy = true;
      try {
        const { msgs: cur, threadId } = latest.current;
        const q = new URLSearchParams({ channel: ctx.channelId });
        const last = cur.filter((m) => !isTmp(m)).at(-1);
        if (mode === "after" && last) q.set("after", new Date(last.createdAt).toISOString());
        if (threadId) q.set("thread", threadId);
        const res = await fetch(`/api/chat/messages?${q}`, { cache: "no-store" });
        if (res.ok) {
          const body = (await res.json()) as { messages: Json[]; thread: Json[] | null; partial: boolean };
          const incoming = body.messages.map(revive);
          setMsgs((now) => {
            // Drop my pending copies once the real message is here.
            const pending = now.filter((m) => isTmp(m) && !incoming.some((i) => i.mine && i.body === m.body));
            if (!body.partial) return [...incoming, ...pending];
            const have = new Set(now.map((m) => m.id));
            return [...now.filter((m) => !isTmp(m)), ...incoming.filter((m) => !have.has(m.id)), ...pending];
          });
          if (body.thread) setThread(body.thread.map(revive));
        }
      } finally {
        qd.busy = false;
        const next = qd.next;
        qd.next = null;
        if (next) void load(next);
      }
    },
    [ctx.channelId],
  );
  const sync = useCallback(() => void load("full"), [load]);

  useRealtime(
    [`channel:${ctx.channelId}`],
    (_c, data) => {
      const d = data as { type?: string; id?: string; parentId?: string | null };
      // A new top-level message: fetch only what's after the last one (unless it's already here).
      if (d.type === "message" && d.id && !d.parentId) {
        if (latest.current.msgs.some((m) => m.id === d.id)) return;
        void load("after");
      } else void load("full"); // edits, deletes, reactions, thread replies
    },
    sync, // (re)connected: catch up on anything missed
  );

  // Mark read when opening, when someone else's message arrives, and when the tab comes back.
  const lastOther = msgs.filter((m) => !m.mine && !isTmp(m)).at(-1)?.id;
  useEffect(() => {
    if (!document.hidden) markReadSoon(ctx.channelId);
  }, [ctx.channelId, lastOther]);
  useEffect(() => {
    const onVis = () => !document.hidden && markReadSoon(ctx.channelId);
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [ctx.channelId]);

  // Keep the view pinned to the bottom when it was already there (or I just sent something).
  const pinned = useRef(true);
  useLayoutEffect(() => {
    const el = list.current;
    if (el && (pinned.current || msgs.at(-1)?.mine)) el.scrollTop = el.scrollHeight;
  }, [msgs, ctx.channelId]);

  return (
    <ChatSync.Provider value={sync}>
      <div className="flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col">
          <div
            ref={list}
            onScroll={(e) => {
              const el = e.currentTarget;
              pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
            }}
            className="min-h-0 flex-1 overflow-y-auto px-4 py-4"
            aria-live="polite"
            aria-relevant="additions"
          >
            <MessageList messages={msgs} onTask={setToTask} />
          </div>
          {canPost ? (
            <Composer
              ctx={ctx}
              placeholder={placeholder}
              urgentAllowed={urgentAllowed}
              onSend={(body, urgent) => {
                const id = `tmp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
                setMsgs((now) => [
                  ...now,
                  {
                    id,
                    body,
                    authorId: ctx.me,
                    authorName: ctx.meName,
                    authorImage: ctx.meImage,
                    createdAt: new Date(),
                    editedAt: null,
                    urgent,
                    system: false,
                    parentId: null,
                    reactions: [],
                    replyCount: 0,
                    lastReplyAt: null,
                    task: null,
                    mine: true,
                  },
                ]);
                return id;
              }}
              onSent={(tmpId, sent) =>
                setMsgs((now) => {
                  if (!tmpId) return now;
                  if (!sent) return now.filter((m) => m.id !== tmpId); // failed: the text goes back in the box
                  if (now.some((m) => m.id === sent.id)) return now.filter((m) => m.id !== tmpId); // the live copy won the race
                  return now.map((m) => (m.id === tmpId ? { ...m, id: sent.id, createdAt: new Date(sent.createdAt) } : m));
                })
              }
            />
          ) : (
            <p className="border-t-2 border-outline px-4 py-3 text-sm text-muted">Only people who can post announcements write here. React or reply in a thread instead.</p>
          )}
        </div>
        {thread && thread.length > 0 && <ThreadPanel thread={thread} ctx={ctx} onTask={setToTask} />}
        <MessageToTaskDialog msg={toTask} ctx={ctx} onClose={() => setToTask(null)} />
      </div>
    </ChatSync.Provider>
  );
}

function MessageList({ messages, onTask, inThread }: { messages: ChatMessage[]; onTask: (m: ChatMessage) => void; inThread?: boolean }) {
  if (!messages.length) return <p className="py-16 text-center text-muted">No messages yet. Say hello.</p>;
  return (
    <ol className="flex flex-col">
      {messages.map((m, i) => {
        const day = new Date(m.createdAt).toDateString();
        const prev = messages[i - 1];
        const showDay = !prev || new Date(prev.createdAt).toDateString() !== day;
        const compact = !showDay && prev && !prev.system && !m.system && prev.authorId === m.authorId && new Date(m.createdAt).getTime() - new Date(prev.createdAt).getTime() < 5 * 60_000 && !m.urgent;
        return (
          <li key={m.id}>
            {showDay && (
              <div className="my-3 flex items-center gap-3" role="separator">
                <span className="h-px flex-1 bg-line" />
                <span className="label-mono text-muted">{new Date(m.createdAt).toDateString() === new Date().toDateString() ? "Today" : fmt.weekday.format(new Date(m.createdAt))}</span>
                <span className="h-px flex-1 bg-line" />
              </div>
            )}
            <Message m={m} compact={!!compact} onTask={onTask} inThread={inThread} />
          </li>
        );
      })}
    </ol>
  );
}

function Message({ m, compact, onTask, inThread }: { m: ChatMessage; compact: boolean; onTask: (m: ChatMessage) => void; inThread?: boolean }) {
  const sync = useContext(ChatSync);
  const pathname = usePathname();
  const sp = useSearchParams();
  const [editing, setEditing] = useState(false);
  const [pickEmoji, setPickEmoji] = useState(false);
  const [, start] = useTransition();
  const pending = m.id.startsWith("tmp-");
  const threadHref = () => {
    const q = new URLSearchParams(sp);
    q.set("thread", m.id);
    return `${pathname}?${q}`;
  };

  if (m.system)
    return (
      <div className="my-1.5 flex items-start gap-2 rounded-xl bg-tint px-3 py-2 text-sm">
        <span className="label-mono shrink-0 pt-0.5 text-[10px] text-muted">{fmt.time.format(new Date(m.createdAt))}</span>
        <span className="min-w-0">
          <MessageBody text={m.body} />
        </span>
      </div>
    );

  return (
    <div className={cn("group relative flex gap-3 rounded-xl px-2 hover:bg-tint/60", compact ? "py-0.5" : "mt-2 py-1.5", m.urgent && "border-l-4 border-critical bg-critical/5", pending && "opacity-60")}>
      <div className="w-9 shrink-0">{!compact && <Avatar name={m.authorName} src={m.authorImage} size="sm" />}</div>
      <div className="min-w-0 flex-1">
        {!compact && (
          <p className="flex flex-wrap items-baseline gap-2">
            <span className="font-semibold">{m.authorName}</span>
            <time className="font-mono text-[11px] text-muted" dateTime={new Date(m.createdAt).toISOString()}>
              {fmt.time.format(new Date(m.createdAt))}
            </time>
            {m.urgent && (
              <span className="inline-flex items-center gap-1 rounded-full bg-critical px-2 font-mono text-[10px] font-semibold text-on-critical uppercase">
                <Siren className="size-3" /> urgent
              </span>
            )}
          </p>
        )}
        {editing ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const body = String(new FormData(e.currentTarget).get("body"));
              start(async () => {
                await editMessage(m.id, body);
                setEditing(false);
                sync();
              });
            }}
            className="flex flex-col gap-2"
          >
            <textarea name="body" defaultValue={m.body} aria-label="Edit message" rows={2} className="w-full rounded-lg border-2 border-outline bg-surface px-2 py-1 text-sm" autoFocus />
            <div className="flex gap-2">
              <Button size="sm" type="submit">
                Save
              </Button>
              <Button size="sm" variant="ghost" type="button" onClick={() => setEditing(false)}>
                Cancel
              </Button>
            </div>
          </form>
        ) : (
          <div className="text-[15px] leading-relaxed break-words">
            <MessageBody text={m.body} />
            {m.editedAt && <span className="ml-1 text-[11px] text-muted">(edited)</span>}
          </div>
        )}
        {m.task && (
          <Link href={m.task.projectId ? `/projects/${m.task.projectId}/board?task=${m.task.id}` : `/my-work?task=${m.task.id}`} className="mt-1 inline-flex items-center gap-1 rounded-full border-2 border-outline bg-surface px-2 py-0.5 font-mono text-[11px] font-semibold hover:bg-tint">
            <CheckSquare className="size-3" /> {taskKey(m.task.number)}
          </Link>
        )}
        {m.reactions.length > 0 && (
          <div className="mt-1 flex flex-wrap gap-1">
            {m.reactions.map((r) => (
              <button
                key={r.emoji}
                type="button"
                title={r.names.join(", ")}
                aria-pressed={r.mine}
                onClick={() => start(async () => void (await toggleReaction(m.id, r.emoji), sync()))}
                className={cn("rounded-full border-2 px-2 text-sm", r.mine ? "border-outline bg-marigold/50 text-on-marigold" : "border-line bg-surface hover:border-outline")}
              >
                {r.emoji} <span className="font-mono text-xs">{r.count}</span>
              </button>
            ))}
          </div>
        )}
        {!inThread && m.replyCount > 0 && (
          <Link href={threadHref()} scroll={false} className="mt-1 inline-flex items-center gap-1.5 text-sm font-semibold text-accent hover:underline">
            <MessageSquare className="size-3.5" /> {m.replyCount} {m.replyCount === 1 ? "reply" : "replies"}
            {m.lastReplyAt && <span className="font-normal text-muted">· last {fmt.time.format(new Date(m.lastReplyAt))}</span>}
          </Link>
        )}
      </div>
      {!pending && (
        <div className="absolute -top-3 right-2 hidden items-center gap-0.5 rounded-lg border-2 border-outline bg-surface p-0.5 shadow-hard-sm group-focus-within:flex group-hover:flex">
          {pickEmoji ? (
            QUICK.map((e) => (
              <button key={e} type="button" aria-label={`React ${e}`} className="rounded px-1 text-base hover:bg-tint" onClick={() => start(async () => void (setPickEmoji(false), await toggleReaction(m.id, e), sync()))}>
                {e}
              </button>
            ))
          ) : (
            <>
              <IconBtn label="Add reaction" onClick={() => setPickEmoji(true)}>
                <SmilePlus />
              </IconBtn>
              {!inThread && (
                <IconBtn label="Reply in thread" href={threadHref()}>
                  <MessageSquare />
                </IconBtn>
              )}
              {!m.task && (
                <IconBtn label="Make a task" onClick={() => onTask(m)}>
                  <CheckSquare />
                </IconBtn>
              )}
              {m.mine && (
                <IconBtn label="Edit" onClick={() => setEditing(true)}>
                  <Pencil />
                </IconBtn>
              )}
              {m.mine && (
                <IconBtn label="Delete" onClick={() => confirm("Delete this message?") && start(async () => void (await deleteMessage(m.id), sync()))}>
                  <Trash2 />
                </IconBtn>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

function IconBtn({ label, onClick, href, children }: { label: string; onClick?: () => void; href?: string; children: React.ReactNode }) {
  const cls = "grid size-7 place-items-center rounded-md hover:bg-tint [&_svg]:size-4";
  return href ? (
    <Link href={href} scroll={false} aria-label={label} title={label} className={cls}>
      {children}
    </Link>
  ) : (
    <button type="button" aria-label={label} title={label} onClick={onClick} className={cls}>
      {children}
    </button>
  );
}

function Composer({
  ctx,
  placeholder,
  urgentAllowed,
  parentId,
  onSend,
  onSent,
}: {
  ctx: Ctx;
  placeholder: string;
  urgentAllowed: boolean;
  parentId?: string;
  /** Show the message at once; returns its temporary id. */
  onSend?: (body: string, urgent: boolean) => string;
  onSent?: (tmpId: string | undefined, sent: { id: string; createdAt: Date | string } | null) => void;
}) {
  const sync = useContext(ChatSync);
  const [body, setBody] = useState("");
  const [urgent, setUrgent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLTextAreaElement>(null);
  const hydrated = useSyncExternalStore(noopSubscribe, () => true, () => false);

  // Not a transition: the box clears and is ready for the next message straight away.
  async function submit() {
    const text = body.trim();
    if (!text) return;
    setBody("");
    setError(null);
    setUrgent(false);
    ref.current?.focus();
    const tmpId = onSend?.(text, urgent);
    inFlight(+1);
    const r = await sendMessage({ channelId: ctx.channelId, body: text, parentId: parentId ?? null, urgent })
      .catch(() => ({ ok: false as const, error: "Couldn't reach the server. Check your connection and send again." }))
      .finally(() => inFlight(-1));
    if (!r.ok) {
      setBody((now) => now || text);
      setError(r.error);
      onSent?.(tmpId, null);
      return;
    }
    onSent?.(tmpId, r.data ?? null);
    if (parentId) sync(); // thread reply: refresh the thread and its reply count
  }

  return (
    <form
      data-hydrated={hydrated}
      className={cn("border-t-2 border-outline p-3", urgent && "bg-critical/5")}
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <FormMessage error={error} />
      <div className={cn("flex items-end gap-2 rounded-[var(--radius-control)] border-2 bg-surface p-1.5", urgent ? "border-critical" : "border-outline")}>
        <textarea
          ref={ref}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void submit();
            }
          }}
          rows={1}
          aria-label={placeholder}
          placeholder={placeholder}
          className="max-h-40 min-h-9 flex-1 resize-none bg-transparent px-2 py-1.5 text-[15px] outline-none field-sizing-content"
        />
        {urgentAllowed && (
          <button
            type="button"
            aria-pressed={urgent}
            onClick={() => setUrgent((u) => !u)}
            title="Urgent: notifies everyone mentioned even on do-not-disturb"
            className={cn("rounded-lg border-2 px-2 py-1 font-mono text-[11px] font-semibold uppercase", urgent ? "border-outline bg-critical text-on-critical" : "border-line text-muted hover:border-outline")}
          >
            Urgent
          </button>
        )}
        <Button type="submit" size="icon" className="size-9" disabled={!body.trim()} aria-label="Send">
          <SendHorizontal />
        </Button>
      </div>
      <p className="mt-1 hidden px-1 text-[11px] text-muted sm:block">Enter to send · Shift+Enter for a new line · @name to mention · @here for everyone</p>
    </form>
  );
}

function ThreadPanel({ thread, ctx, onTask }: { thread: ChatMessage[]; ctx: Ctx; onTask: (m: ChatMessage) => void }) {
  const pathname = usePathname();
  const sp = useSearchParams();
  const q = new URLSearchParams(sp);
  q.delete("thread");
  const root = thread[0];
  return (
    <aside aria-label="Thread" className="flex w-full max-w-sm shrink-0 flex-col border-l-2 border-outline bg-surface">
      <div className="flex items-center justify-between border-b-2 border-outline px-4 py-3">
        <h2 className="font-display font-bold">Thread</h2>
        <Link href={`${pathname}${q.size ? `?${q}` : ""}`} scroll={false} aria-label="Close thread" className="rounded-lg p-1 hover:bg-tint">
          <X className="size-5" />
        </Link>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
        <MessageList messages={thread} onTask={onTask} inThread />
      </div>
      {root && <Composer ctx={ctx} placeholder="Reply in thread" urgentAllowed={false} parentId={root.id} />}
    </aside>
  );
}

function MessageToTaskDialog({ msg, ctx, onClose }: { msg: ChatMessage | null; ctx: Ctx; onClose: () => void }) {
  const sync = useContext(ChatSync);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Dialog open={!!msg} onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Make a task" description="The task links back to this message, and the message shows the task.">
        {msg && (
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              const projectId = String(new FormData(e.currentTarget).get("projectId") || "") || null;
              start(async () => {
                const r = await messageToTask(msg.id, projectId);
                if (!r.ok) return setError(r.error);
                onClose();
                sync();
              });
            }}
          >
            <blockquote className="rounded-xl border-l-4 border-accent bg-tint px-3 py-2 text-sm">{msg.body.slice(0, 280)}</blockquote>
            <div>
              <Label htmlFor="mt-project">Project</Label>
              <Select id="mt-project" name="projectId" defaultValue="">
                <option value="">No project (my own task)</option>
                {ctx.projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </div>
            <FormMessage error={error} />
            <Button type="submit" disabled={pending} className="w-fit">
              Create task
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

// Messages still on their way. Leaving the page then would drop them, so the browser asks first.
let sending = 0;
function warnIfSending(e: BeforeUnloadEvent) {
  if (sending > 0) e.preventDefault();
}
function inFlight(delta: 1 | -1) {
  sending = Math.max(0, sending + delta);
  if (sending === 1 && delta === 1) window.addEventListener("beforeunload", warnIfSending);
  if (sending === 0) window.removeEventListener("beforeunload", warnIfSending);
}
