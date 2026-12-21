"use client";
import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Hash, Lock, Megaphone, Plus, Siren, Users } from "lucide-react";
import { Avatar, PRESENCE, type Presence } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { FormMessage, Input, Label } from "@/components/ui/primitives";
import { useRealtime } from "@/lib/use-realtime";
import { cn } from "@/lib/utils";
import { createChannel, openDm } from "../server/actions";

type Item = {
  id: string;
  name: string;
  kind: string;
  isPrivate: boolean;
  unread: number;
  urgentUnread: number;
  dmWith: { id: string; name: string; image: string | null; presence: Presence | null } | null;
};

export function ChannelSidebar({
  channels,
  people,
  me,
  workspaceId,
  incidentOpen,
}: {
  channels: Item[];
  people: { id: string; name: string; image: string | null; presence: Presence }[];
  me: string;
  workspaceId: string;
  incidentOpen: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const current = decodeURIComponent(pathname.split("/")[2] ?? "");

  // Unread counts update in place; only a channel this sidebar doesn't know about yet (someone
  // just created it) or an emergency re-renders the page.
  const [counts, setCounts] = useState<Record<string, { unread: number; urgentUnread: number }>>({});
  const [seed, setSeed] = useState(channels);
  if (seed !== channels) {
    setSeed(channels);
    setCounts({});
  }
  const fetching = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const refreshCounts = () => {
    clearTimeout(fetching.current);
    fetching.current = setTimeout(async () => {
      const res = await fetch("/api/chat/unread", { cache: "no-store" }).catch(() => null);
      if (!res?.ok) return;
      const body = (await res.json()) as { channels: Record<string, { unread: number; urgentUnread: number }> };
      if (Object.keys(body.channels).some((id) => !channels.some((c) => c.id === id))) return router.refresh();
      setCounts(body.channels);
    }, 400); // a burst of messages → one request
  };
  useRealtime([`ws:${workspaceId}`, `user:${me}`], (_c, data) => {
    const d = data as { type?: string; channelId?: string };
    if (d.type === "chat.unread") {
      const open = channels.find((c) => c.name === current);
      if (d.channelId && open?.id === d.channelId) return; // the open room marks itself read
      refreshCounts();
    } else if (d.type === "chat.read" && d.channelId) {
      const id = d.channelId;
      setCounts((cur) => ({ ...cur, [id]: { unread: 0, urgentUnread: 0 } }));
    } else if (d.type === "incident.changed") router.refresh();
  });
  const withCounts = (c: Item): Item => (counts[c.id] ? { ...c, ...counts[c.id] } : c);

  const live = channels.map(withCounts);
  const room = live.find((c) => c.kind === "incident");
  const regular = live.filter((c) => c.kind !== "incident" && c.kind !== "dm");
  const dms = live.filter((c) => c.kind === "dm");

  const row = (c: Item, label: React.ReactNode, icon: React.ReactNode) => (
    <li key={c.id}>
      <Link
        href={`/chat/${c.name}`}
        aria-current={current === c.name ? "page" : undefined}
        className={cn(
          "flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm",
          current === c.name ? "bg-ink font-semibold text-white dark:bg-marigold dark:text-on-marigold" : "hover:bg-tint",
          c.unread > 0 && current !== c.name && "font-semibold",
        )}
      >
        {icon}
        <span className="min-w-0 flex-1 truncate">{label}</span>
        {c.unread > 0 && current !== c.name && (
          <span className={cn("rounded-full px-1.5 font-mono text-[11px] font-semibold", c.urgentUnread ? "bg-critical text-on-critical" : "bg-accent text-on-accent")}>{c.unread}</span>
        )}
      </Link>
    </li>
  );

  return (
    <nav aria-label="Channels" className="flex h-full flex-col gap-4 overflow-y-auto p-3">
      <section>
        <h2 className="label-mono mb-1 px-2 text-critical-text">Emergency</h2>
        <ul>
          {room ? (
            <li>
              <Link
                href={`/chat/${room.name}`}
                aria-current={current === room.name ? "page" : undefined}
                className={cn(
                  "flex items-center gap-2 rounded-lg border-2 px-2 py-1.5 text-sm font-semibold",
                  incidentOpen ? "border-outline bg-critical text-on-critical" : current === room.name ? "border-outline bg-ink text-white" : "border-transparent hover:bg-tint",
                )}
              >
                <Siren className="size-4" />
                <span className="flex-1"># {room.name}</span>
                {incidentOpen && (
                  <span className="flex items-center gap-1 font-mono text-[10px] uppercase">
                    <span className="size-2 animate-pulse rounded-full bg-white motion-reduce:animate-none" /> Live
                  </span>
                )}
              </Link>
            </li>
          ) : null}
          <li>
            <Link href="/chat/on-call" aria-current={current === "on-call" ? "page" : undefined} className={cn("flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm", current === "on-call" ? "bg-ink font-semibold text-white dark:bg-marigold dark:text-on-marigold" : "hover:bg-tint")}>
              <Users className="size-4" /> On-call rota
            </Link>
          </li>
        </ul>
      </section>

      <section>
        <div className="mb-1 flex items-center justify-between px-2">
          <h2 className="label-mono text-muted">Channels</h2>
          <NewChannelDialog people={people.filter((p) => p.id !== me)} />
        </div>
        <ul>{regular.map((c) => row(c, c.name, c.kind === "announcements" ? <Megaphone className="size-4 shrink-0" /> : c.isPrivate ? <Lock className="size-4 shrink-0" /> : <Hash className="size-4 shrink-0" />))}</ul>
      </section>

      <section>
        <div className="mb-1 flex items-center justify-between px-2">
          <h2 className="label-mono text-muted">Direct messages</h2>
          <NewDmDialog people={people.filter((p) => p.id !== me)} />
        </div>
        <ul>
          {dms.map((c) =>
            row(
              c,
              c.dmWith?.name ?? "Direct message",
              <span className="relative">
                <Avatar name={c.dmWith?.name ?? "?"} src={c.dmWith?.image} size="xs" />
                {c.dmWith?.presence && <span className={cn("absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full ring-2 ring-surface", PRESENCE[c.dmWith.presence].dot)} aria-label={PRESENCE[c.dmWith.presence].label} />}
              </span>,
            ),
          )}
          {!dms.length && <li className="px-2 text-xs text-muted">Start one with +</li>}
        </ul>
      </section>
    </nav>
  );
}

function NewChannelDialog({ people }: { people: { id: string; name: string }[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [priv, setPriv] = useState(false);
  const [members, setMembers] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" className="size-7" aria-label="New channel">
          <Plus />
        </Button>
      </DialogTrigger>
      <DialogContent title="New channel" description="Public channels are open to the whole studio.">
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            start(async () => {
              const r = await createChannel({ name: String(f.get("name")), topic: String(f.get("topic") || "") || null, isPrivate: priv, memberIds: members });
              if (!r.ok) return setError(r.error);
              setOpen(false);
              router.push(`/chat/${r.data}`);
            });
          }}
        >
          <div>
            <Label htmlFor="ch-name">Name</Label>
            <Input id="ch-name" name="name" required placeholder="brand-refresh" />
          </div>
          <div>
            <Label htmlFor="ch-topic">What&apos;s it for?</Label>
            <Input id="ch-topic" name="topic" placeholder="Everything about the brand refresh" />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="size-4 accent-[var(--accent)]" checked={priv} onChange={(e) => setPriv(e.target.checked)} /> Private: only invited people can see it
          </label>
          {priv && (
            <fieldset>
              <legend className="label-mono mb-2 text-muted">Invite</legend>
              <div className="flex flex-wrap gap-1.5">
                {people.map((p) => {
                  const on = members.includes(p.id);
                  return (
                    <button key={p.id} type="button" aria-pressed={on} onClick={() => setMembers((m) => (on ? m.filter((x) => x !== p.id) : [...m, p.id]))} className={cn("rounded-full border-2 border-outline px-3 py-1 text-sm", on ? "bg-ink text-white dark:bg-marigold dark:text-on-marigold" : "bg-surface hover:bg-tint")}>
                      {p.name}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          )}
          <FormMessage error={error} />
          <Button type="submit" disabled={pending} className="w-fit">
            Create channel
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function NewDmDialog({ people }: { people: { id: string; name: string; image: string | null; presence: Presence }[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" className="size-7" aria-label="New direct message">
          <Plus />
        </Button>
      </DialogTrigger>
      <DialogContent title="Message someone">
        <Input autoFocus aria-label="Search people" placeholder="Search people" value={q} onChange={(e) => setQ(e.target.value)} />
        <ul className="mt-3 max-h-72 overflow-y-auto">
          {people
            .filter((p) => p.name.toLowerCase().includes(q.toLowerCase()))
            .map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  disabled={pending}
                  className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-tint"
                  onClick={() =>
                    start(async () => {
                      const r = await openDm(p.id);
                      if (!r.ok) return setError(r.error);
                      setOpen(false);
                      router.push(`/chat/${r.data}`);
                    })
                  }
                >
                  <Avatar name={p.name} src={p.image} presence={p.presence} size="sm" />
                  <span className="font-medium">{p.name}</span>
                </button>
              </li>
            ))}
        </ul>
        <FormMessage error={error} />
      </DialogContent>
    </Dialog>
  );
}
