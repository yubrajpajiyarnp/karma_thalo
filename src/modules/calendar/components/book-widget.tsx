"use client";
import { useMemo, useState, useSyncExternalStore, useTransition } from "react";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormMessage, Input, Label, Textarea } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import { bookSlot } from "../server/actions";

const noop = () => () => {};

/** Public slot picker. Times render in the visitor's own timezone, so it only draws on the client. */
export function BookWidget({ slug, slots, durationMin }: { slug: string; slots: string[]; durationMin: number }) {
  const isClient = useSyncExternalStore(noop, () => true, () => false);
  const tz = isClient ? Intl.DateTimeFormat().resolvedOptions().timeZone : "";
  const byDay = useMemo(() => {
    const m = new Map<string, Date[]>();
    if (!isClient) return m;
    for (const s of slots) {
      const d = new Date(s);
      const key = d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
      m.set(key, [...(m.get(key) ?? []), d]);
    }
    return m;
  }, [slots, isClient]);
  const dayKeys = [...byDay.keys()];
  const [day, setDay] = useState<string | null>(null);
  const [picked, setPicked] = useState<Date | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const activeDay = day ?? dayKeys[0] ?? null;
  const time = (d: Date) => d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });

  if (!isClient) return <p className="py-10 text-center text-muted">Loading free times…</p>;
  if (done)
    return (
      <div role="status" className="flex flex-col items-center gap-3 py-10 text-center">
        <CheckCircle2 className="size-12 text-success" />
        <p className="font-display text-2xl font-bold">You&apos;re booked.</p>
        <p className="text-muted">{done}. A calendar invite is on its way to your inbox.</p>
      </div>
    );
  if (!dayKeys.length) return <p className="py-10 text-center text-muted">No free times in the next while. Please check back soon.</p>;

  return (
    <div className="grid gap-6 md:grid-cols-[1fr_1fr]">
      <div>
        <p className="label-mono mb-2 text-muted">Pick a day · times in {tz}</p>
        <div className="mb-4 flex flex-wrap gap-1.5">
          {dayKeys.map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={k === activeDay}
              onClick={() => {
                setDay(k);
                setPicked(null);
              }}
              className={cn("rounded-xl border-2 border-outline px-3 py-1.5 text-sm font-semibold", k === activeDay ? "bg-ink text-white dark:bg-marigold dark:text-on-marigold" : "bg-surface hover:bg-tint")}
            >
              {k}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Times">
          {(activeDay ? byDay.get(activeDay)! : []).map((d) => (
            <button
              key={d.toISOString()}
              type="button"
              role="radio"
              aria-checked={picked?.getTime() === d.getTime()}
              onClick={() => setPicked(d)}
              className={cn("rounded-lg border-2 border-outline py-1.5 font-mono text-sm", picked?.getTime() === d.getTime() ? "bg-accent text-on-accent" : "bg-surface hover:bg-tint")}
            >
              {time(d)}
            </button>
          ))}
        </div>
      </div>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!picked) return setError("Pick a time first.");
          const f = new FormData(e.currentTarget);
          start(async () => {
            const r = await bookSlot({ slug, start: picked.toISOString(), name: String(f.get("name")), email: String(f.get("email")), note: String(f.get("note") || "") || null });
            if (!r.ok) return setError(r.error);
            setDone(`${new Date(r.data!.start).toLocaleString(undefined, { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })} for ${durationMin} minutes`);
          });
        }}
      >
        <p className="font-display text-lg font-bold">{picked ? `${activeDay}, ${time(picked)}` : "Choose a time"}</p>
        <div>
          <Label htmlFor="bk-name">Your name</Label>
          <Input id="bk-name" name="name" required autoComplete="name" />
        </div>
        <div>
          <Label htmlFor="bk-email">Email</Label>
          <Input id="bk-email" name="email" type="email" required autoComplete="email" />
        </div>
        <div>
          <Label htmlFor="bk-note">Anything we should know? (optional)</Label>
          <Textarea id="bk-note" name="note" rows={3} />
        </div>
        <FormMessage error={error} />
        <Button type="submit" disabled={pending || !picked}>
          {pending ? "Booking…" : "Confirm booking"}
        </Button>
      </form>
    </div>
  );
}
