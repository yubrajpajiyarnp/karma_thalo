"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { FormMessage, Input, Label, Select, Textarea } from "@/components/ui/primitives";
import { toInputDateTime } from "@/lib/format";
import { createMeeting } from "../server/actions";

type Person = { id: string; name: string };

function nextHalfHour() {
  const d = new Date();
  d.setMinutes(d.getMinutes() < 30 ? 30 : 60, 0, 0);
  return d;
}

export function MeetingDialog({ people, clients, me }: { people: Person[]; clients: { id: string; name: string }[]; me: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [attendees, setAttendees] = useState<string[]>([]);
  const [external, setExternal] = useState<{ name: string; email: string }[]>([]);
  const [start0] = useState(() => nextHalfHour());

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setError(null);
      }}
    >
      <DialogTrigger asChild>
        <Button>
          <Plus /> Schedule meeting
        </Button>
      </DialogTrigger>
      <DialogContent title="Schedule a meeting" description="Attendees get a notification and an email invite they can add to any calendar." className="max-w-2xl">
        <form
          className="grid max-h-[70vh] gap-4 overflow-y-auto pr-1 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const st = new Date(String(f.get("startsAt")));
            const en = new Date(st.getTime() + Number(f.get("duration")) * 60_000);
            start(async () => {
              const r = await createMeeting({
                title: String(f.get("title")),
                kind: f.get("kind") as "internal",
                startsAt: st.toISOString(),
                endsAt: en.toISOString(),
                location: String(f.get("location") || "") || null,
                videoUrl: String(f.get("videoUrl") || ""),
                clientId: String(f.get("clientId") || "") || null,
                agenda: String(f.get("agenda") || "") || null,
                recurrence: (String(f.get("recurrence") || "") || null) as "weekly" | null,
                attendeeIds: attendees,
                external: external.filter((x) => x.name && x.email),
              });
              if (!r.ok) return setError(r.error);
              setOpen(false);
              setAttendees([]);
              setExternal([]);
              router.refresh();
            });
          }}
        >
          <div className="sm:col-span-2">
            <Label htmlFor="m-title">Title</Label>
            <Input id="m-title" name="title" required minLength={2} placeholder="Design review · Lumen" />
          </div>
          <div>
            <Label htmlFor="m-start">Starts</Label>
            <Input id="m-start" name="startsAt" type="datetime-local" required defaultValue={toInputDateTime(start0)} />
          </div>
          <div>
            <Label htmlFor="m-dur">Length</Label>
            <Select id="m-dur" name="duration" defaultValue="30">
              {[15, 30, 45, 60, 90, 120].map((m) => (
                <option key={m} value={m}>
                  {m < 60 ? `${m} min` : `${m / 60} h`}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="m-kind">Kind</Label>
            <Select id="m-kind" name="kind" defaultValue="internal">
              <option value="internal">Internal</option>
              <option value="client">Client</option>
              <option value="onboarding">Onboarding</option>
            </Select>
          </div>
          <div>
            <Label htmlFor="m-rec">Repeats</Label>
            <Select id="m-rec" name="recurrence" defaultValue="">
              <option value="">Never</option>
              <option value="daily">Every day</option>
              <option value="weekdays">Every weekday</option>
              <option value="weekly">Every week</option>
            </Select>
          </div>
          <div>
            <Label htmlFor="m-client">Client</Label>
            <Select id="m-client" name="clientId" defaultValue="">
              <option value="">None</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="m-loc">Room or place</Label>
            <Input id="m-loc" name="location" placeholder="Studio, table 2" />
          </div>
          <div className="sm:col-span-2">
            <Label htmlFor="m-video">Video link</Label>
            <Input id="m-video" name="videoUrl" type="url" placeholder="https://meet.example.com/…" />
          </div>
          <fieldset className="sm:col-span-2">
            <legend className="label-mono mb-2 text-muted">Team attendees</legend>
            <div className="flex flex-wrap gap-1.5">
              {people
                .filter((p) => p.id !== me)
                .map((p) => {
                  const on = attendees.includes(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setAttendees((a) => (on ? a.filter((x) => x !== p.id) : [...a, p.id]))}
                      className={`rounded-full border-2 border-outline px-3 py-1 text-sm font-medium ${on ? "bg-ink text-white dark:bg-marigold dark:text-on-marigold" : "bg-surface hover:bg-tint"}`}
                    >
                      {p.name}
                    </button>
                  );
                })}
            </div>
          </fieldset>
          <fieldset className="sm:col-span-2">
            <legend className="label-mono mb-2 text-muted">Guests outside the studio</legend>
            <div className="flex flex-col gap-2">
              {external.map((x, i) => (
                <div key={i} className="flex gap-2">
                  <Input aria-label="Guest name" placeholder="Name" value={x.name} onChange={(e) => setExternal((l) => l.map((y, j) => (j === i ? { ...y, name: e.target.value } : y)))} />
                  <Input aria-label="Guest email" type="email" placeholder="email@client.com" value={x.email} onChange={(e) => setExternal((l) => l.map((y, j) => (j === i ? { ...y, email: e.target.value } : y)))} />
                  <Button type="button" variant="ghost" size="icon" aria-label="Remove guest" onClick={() => setExternal((l) => l.filter((_, j) => j !== i))}>
                    <X />
                  </Button>
                </div>
              ))}
              <Button type="button" variant="secondary" size="sm" className="w-fit" onClick={() => setExternal((l) => [...l, { name: "", email: "" }])}>
                <Plus /> Add guest
              </Button>
            </div>
          </fieldset>
          <div className="sm:col-span-2">
            <Label htmlFor="m-agenda">Agenda</Label>
            <Textarea id="m-agenda" name="agenda" rows={3} placeholder="What should we decide?" />
          </div>
          <div className="flex items-center justify-between gap-3 sm:col-span-2">
            <FormMessage error={error} />
            <Button type="submit" disabled={pending} className="ml-auto">
              {pending ? "Sending invites…" : "Schedule and invite"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
