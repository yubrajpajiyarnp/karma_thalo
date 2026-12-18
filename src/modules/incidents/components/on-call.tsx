"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormMessage, Input, Label, Select } from "@/components/ui/primitives";
import { toInputDateTime } from "@/lib/format";
import { addOnCallShift, deleteOnCallShift, setAckEscalationMinutes } from "../server/actions";

export function AddShiftForm({ people }: { people: { id: string; name: string }[] }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [defaults] = useState(() => {
    const s = new Date();
    s.setHours(9, 0, 0, 0);
    return { start: toInputDateTime(s), end: toInputDateTime(new Date(s.getTime() + 7 * 86_400_000)) };
  });
  return (
    <form
      className="grid gap-3 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        start(async () => {
          const r = await addOnCallShift({ userId: String(f.get("userId")), startsAt: new Date(String(f.get("startsAt"))).toISOString(), endsAt: new Date(String(f.get("endsAt"))).toISOString() });
          if (!r.ok) return setError(r.error);
          setError(null);
          router.refresh();
        });
      }}
    >
      <div>
        <Label htmlFor="oc-user">Who</Label>
        <Select id="oc-user" name="userId">
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
      </div>
      <div>
        <Label htmlFor="oc-start">From</Label>
        <Input id="oc-start" name="startsAt" type="datetime-local" required defaultValue={defaults.start} />
      </div>
      <div>
        <Label htmlFor="oc-end">Until</Label>
        <Input id="oc-end" name="endsAt" type="datetime-local" required defaultValue={defaults.end} />
      </div>
      <Button type="submit" disabled={pending}>
        Add shift
      </Button>
      <div className="sm:col-span-4">
        <FormMessage error={error} />
      </div>
    </form>
  );
}

export function DeleteShift({ id }: { id: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button variant="ghost" size="icon" className="size-8" aria-label="Remove shift" disabled={pending} onClick={() => start(async () => void (await deleteOnCallShift(id), router.refresh()))}>
      <Trash2 />
    </Button>
  );
}

export function EscalationSetting({ minutes }: { minutes: number }) {
  const router = useRouter();
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  const [pending, start] = useTransition();
  return (
    <form
      className="flex flex-wrap items-end gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        const n = Number(new FormData(e.currentTarget).get("minutes"));
        start(async () => {
          const r = await setAckEscalationMinutes(n);
          setMsg(r.ok ? { ok: "Saved." } : { error: r.error });
          router.refresh();
        });
      }}
    >
      <div>
        <Label htmlFor="esc-min">Escalate after (minutes)</Label>
        <Input id="esc-min" name="minutes" type="number" min={1} max={60} defaultValue={minutes} className="w-32" />
      </div>
      <Button type="submit" variant="secondary" disabled={pending}>
        Save
      </Button>
      <FormMessage error={msg.error} success={msg.ok} />
    </form>
  );
}
