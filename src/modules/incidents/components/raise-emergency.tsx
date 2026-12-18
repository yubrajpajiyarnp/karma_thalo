"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Eye, Siren } from "lucide-react";
import { Dialog as D } from "radix-ui";
import { Button } from "@/components/ui/button";
import { DialogContent } from "@/components/ui/dialog";
import { FormMessage, Input, Label, Select, Textarea } from "@/components/ui/primitives";
import { useRealtime } from "@/lib/use-realtime";
import { cn } from "@/lib/utils";
import { acknowledgeIncident, raiseEmergency } from "../server/actions";

const SEVS = [
  { v: "sev1", label: "SEV-1", hint: "Clients are hurt right now" },
  { v: "sev2", label: "SEV-2", hint: "Something important is broken" },
  { v: "sev3", label: "SEV-3", hint: "Needs eyes soon" },
] as const;

/** The form behind every "Raise emergency" button (top bar, palette, dashboard banner). */
export function RaiseEmergencyForm({ projects, onDone }: { projects: { id: string; name: string }[]; onDone: () => void }) {
  const router = useRouter();
  const [sev, setSev] = useState<"sev1" | "sev2" | "sev3">("sev1");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <DialogContent title="Raise emergency" description="Opens #incident-room, pins it red for everyone and alerts the whole studio. People who don't respond get an SMS, then a call." className="max-w-xl">
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          start(async () => {
            const r = await raiseEmergency({ title: String(f.get("title")), severity: sev, description: String(f.get("description") || "") || null, projectId: String(f.get("projectId") || "") || null });
            if (!r.ok) return setError(r.error);
            onDone();
            router.push("/chat/incident-room");
          });
        }}
      >
        <div>
          <Label htmlFor="em-title">What&apos;s wrong?</Label>
          <Input id="em-title" name="title" required minLength={4} placeholder="Checkout is charging cards twice" autoFocus />
        </div>
        <fieldset>
          <legend className="label-mono mb-2 text-muted">How bad?</legend>
          <div className="grid grid-cols-3 gap-2" role="radiogroup">
            {SEVS.map((s) => (
              <label key={s.v} className={cn("cursor-pointer rounded-xl border-2 border-outline p-2 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-focus", sev === s.v ? "bg-critical text-on-critical" : "bg-surface hover:bg-tint")}>
                <input type="radio" name="sev" value={s.v} checked={sev === s.v} onChange={() => setSev(s.v)} className="sr-only" />
                <span className="block font-mono text-sm font-bold">{s.label}</span>
                <span className="block text-xs opacity-90">{s.hint}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <div>
          <Label htmlFor="em-project">Project (optional)</Label>
          <Select id="em-project" name="projectId" defaultValue="">
            <option value="">Not tied to a project</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor="em-desc">What do people need to know?</Label>
          <Textarea id="em-desc" name="description" rows={3} placeholder="Who's affected, since when, what you've tried." />
        </div>
        <FormMessage error={error} />
        <Button type="submit" variant="critical" size="lg" disabled={pending}>
          <Siren /> {pending ? "Alerting everyone…" : "Raise emergency and alert everyone"}
        </Button>
      </form>
    </DialogContent>
  );
}

type Pending = { incidentId: string; title: string; severity: string; startedAt: Date };

function beep() {
  try {
    const ctx = new AudioContext();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "square";
    o.frequency.value = 880;
    g.gain.value = 0.05;
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 0.35);
  } catch {
    // Autoplay rules may block sound until the user interacts; the visual alert still shows.
  }
}

/** Full-screen alert for emergencies this person hasn't acknowledged. */
export function EmergencyAlert({ pending, userId, workspaceId }: { pending: Pending[]; userId: string; workspaceId: string }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [snoozed, setSnoozed] = useState<string[]>([]);
  const shown = useRef<string | null>(null);
  useRealtime([`user:${userId}`, `ws:${workspaceId}`], (_c, data) => {
    const d = data as { type?: string; notification?: { urgent?: boolean } };
    if (d.type === "incident.changed" || (d.type === "notification" && d.notification?.urgent)) router.refresh();
  });
  const current = pending.find((p) => !snoozed.includes(p.incidentId));
  useEffect(() => {
    if (current && shown.current !== current.incidentId) {
      shown.current = current.incidentId;
      beep();
    }
  }, [current]);
  if (!current) return null;
  return (
    <D.Root open onOpenChange={(o) => !o && setSnoozed((s) => [...s, current.incidentId])}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-[60] bg-critical/80" />
        <D.Content role="alertdialog" className="card fixed top-1/2 left-1/2 z-[61] w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 p-6 text-center">
          <Siren className="mx-auto size-12 text-critical-text motion-safe:animate-pulse" aria-hidden />
          <p className="label-mono mt-3 text-critical-text">{current.severity.toUpperCase().replace("SEV", "SEV-")} emergency</p>
          <D.Title className="mt-1 font-display text-2xl font-bold">{current.title}</D.Title>
          <D.Description className="mt-2 text-muted">Tap below so the team knows you&apos;re on it. If nobody responds, the studio starts texting and calling.</D.Description>
          <div className="mt-5 flex flex-col gap-2">
            <Button
              variant="critical"
              size="lg"
              disabled={busy}
              onClick={() =>
                start(async () => {
                  await acknowledgeIncident(current.incidentId);
                  router.push("/chat/incident-room");
                  router.refresh();
                })
              }
            >
              <Eye /> I&apos;ve seen this
            </Button>
            <D.Close asChild>
              <Button variant="ghost" size="sm">
                Not now
              </Button>
            </D.Close>
          </div>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
