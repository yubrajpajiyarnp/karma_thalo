"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Copy, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { FormMessage, Input, Label, Select, Textarea } from "@/components/ui/primitives";
import { createBookingLink, deleteBookingLink, setBookingLinkActive } from "../server/actions";

export function NewBookingLinkForm({ people }: { people: { id: string; name: string }[] }) {
  const router = useRouter();
  const [hosts, setHosts] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className="grid gap-3 sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const f = new FormData(form);
        start(async () => {
          const r = await createBookingLink({
            title: String(f.get("title")),
            slug: String(f.get("slug")),
            description: String(f.get("description") || "") || null,
            durationMin: Number(f.get("durationMin")),
            bufferMin: Number(f.get("bufferMin")),
            minNoticeHours: Number(f.get("minNoticeHours")),
            daysAhead: Number(f.get("daysAhead")),
            mode: f.get("mode") as "round_robin",
            hostIds: hosts,
          });
          if (!r.ok) return setError(r.error);
          setError(null);
          form.reset();
          setHosts([]);
          router.refresh();
        });
      }}
    >
      <div>
        <Label htmlFor="bl-title">Title</Label>
        <Input id="bl-title" name="title" required placeholder="Intro call with design" />
      </div>
      <div>
        <Label htmlFor="bl-slug">Link name</Label>
        <Input id="bl-slug" name="slug" required pattern="[a-z0-9][a-z0-9\-]*" placeholder="design" />
      </div>
      <div className="sm:col-span-2">
        <Label htmlFor="bl-desc">What clients see</Label>
        <Textarea id="bl-desc" name="description" rows={2} placeholder="A 30-minute call to talk through your project." />
      </div>
      <div>
        <Label htmlFor="bl-dur">Length (min)</Label>
        <Select id="bl-dur" name="durationMin" defaultValue="30">
          {[15, 20, 30, 45, 60, 90].map((m) => (
            <option key={m}>{m}</option>
          ))}
        </Select>
      </div>
      <div>
        <Label htmlFor="bl-mode">Who takes it</Label>
        <Select id="bl-mode" name="mode" defaultValue="round_robin">
          <option value="round_robin">Round-robin (one free host)</option>
          <option value="everyone">Everyone (all hosts free)</option>
        </Select>
      </div>
      <div>
        <Label htmlFor="bl-buf">Buffer between (min)</Label>
        <Input id="bl-buf" name="bufferMin" type="number" min={0} max={120} defaultValue={10} />
      </div>
      <div>
        <Label htmlFor="bl-notice">Minimum notice (hours)</Label>
        <Input id="bl-notice" name="minNoticeHours" type="number" min={0} max={336} defaultValue={4} />
      </div>
      <div>
        <Label htmlFor="bl-days">Bookable days ahead</Label>
        <Input id="bl-days" name="daysAhead" type="number" min={1} max={60} defaultValue={14} />
      </div>
      <fieldset className="sm:col-span-2">
        <legend className="label-mono mb-2 text-muted">Hosts</legend>
        <div className="flex flex-wrap gap-1.5">
          {people.map((p) => {
            const on = hosts.includes(p.id);
            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={on}
                onClick={() => setHosts((h) => (on ? h.filter((x) => x !== p.id) : [...h, p.id]))}
                className={`rounded-full border-2 border-outline px-3 py-1 text-sm font-medium ${on ? "bg-ink text-white dark:bg-marigold dark:text-on-marigold" : "bg-surface hover:bg-tint"}`}
              >
                {p.name}
              </button>
            );
          })}
        </div>
      </fieldset>
      <div className="flex items-center gap-3 sm:col-span-2">
        <Button type="submit" disabled={pending}>
          Create link
        </Button>
        <FormMessage error={error} />
      </div>
    </form>
  );
}

export function BookingLinkRow({ link, url, hostNames }: { link: { id: string; title: string; slug: string; active: boolean; durationMin: number; mode: string; bookings: number }; url: string; hostNames: string[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [copied, setCopied] = useState(false);
  return (
    <li className="flex flex-wrap items-center gap-3 py-3">
      <div className="min-w-0 flex-1">
        <p className="font-semibold">
          {link.title} {!link.active && <Chip tone="muted">paused</Chip>}
        </p>
        <p className="truncate font-mono text-xs text-muted">
          {url} · {link.durationMin} min · {link.mode === "round_robin" ? "round-robin" : "everyone"} · {hostNames.join(", ")} · {link.bookings} booked
        </p>
      </div>
      <Button
        variant="secondary"
        size="sm"
        onClick={async () => {
          await navigator.clipboard.writeText(url);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        }}
      >
        <Copy /> {copied ? "Copied" : "Copy"}
      </Button>
      <Button variant="secondary" size="sm" disabled={pending} onClick={() => start(async () => void (await setBookingLinkActive(link.id, !link.active), router.refresh()))}>
        {link.active ? "Pause" : "Resume"}
      </Button>
      <Button
        variant="ghost"
        size="sm"
        aria-label={`Delete ${link.title}`}
        disabled={pending}
        onClick={() => confirm(`Delete "${link.title}"? Past bookings stay on the calendar.`) && start(async () => void (await deleteBookingLink(link.id), router.refresh()))}
      >
        <Trash2 />
      </Button>
    </li>
  );
}
