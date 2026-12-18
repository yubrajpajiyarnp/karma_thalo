"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { FormMessage, Input, Label, Textarea } from "@/components/ui/primitives";
import { toInputDateTime } from "@/lib/format";
import { cancelMeeting, rescheduleMeeting, updateMeetingNotes } from "../server/actions";

export function MeetingNotes({ id, notes, agenda, canEdit }: { id: string; notes: string | null; agenda: string | null; canEdit: boolean }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ error?: string; ok?: string }>({});
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        start(async () => {
          const r = await updateMeetingNotes(id, { agenda: String(f.get("agenda") ?? ""), notes: String(f.get("notes") ?? "") });
          setMsg(r.ok ? { ok: "Saved." } : { error: r.error });
        });
      }}
    >
      <div>
        <Label htmlFor="mt-agenda">Agenda</Label>
        <Textarea id="mt-agenda" name="agenda" rows={4} defaultValue={agenda ?? ""} readOnly={!canEdit} />
      </div>
      <div>
        <Label htmlFor="mt-notes">Notes and decisions</Label>
        <Textarea id="mt-notes" name="notes" rows={8} defaultValue={notes ?? ""} readOnly={!canEdit} placeholder="Who decided what, and the next steps." />
      </div>
      {canEdit && (
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={pending}>
            Save notes
          </Button>
          <FormMessage error={msg.error} success={msg.ok} />
        </div>
      )}
    </form>
  );
}

export function MeetingControls({ id, startsAt, endsAt }: { id: string; startsAt: Date; endsAt: Date }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const len = endsAt.getTime() - startsAt.getTime();
  return (
    <div className="flex flex-col gap-3">
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const st = new Date(String(new FormData(e.currentTarget).get("start")));
          start(async () => {
            const r = await rescheduleMeeting(id, st.toISOString(), new Date(st.getTime() + len).toISOString());
            if (!r.ok) return setError(r.error);
            router.refresh();
          });
        }}
      >
        <div>
          <Label htmlFor="mt-move">Move to</Label>
          <Input id="mt-move" name="start" type="datetime-local" defaultValue={toInputDateTime(startsAt)} required />
        </div>
        <Button type="submit" variant="secondary" disabled={pending}>
          Reschedule
        </Button>
      </form>
      <Button
        variant="critical"
        size="sm"
        className="w-fit"
        disabled={pending}
        onClick={() => {
          if (!confirm("Cancel this meeting? Everyone gets a cancellation.")) return;
          start(async () => {
            const r = await cancelMeeting(id);
            if (!r.ok) return setError(r.error);
            router.push("/calendar");
          });
        }}
      >
        Cancel meeting
      </Button>
      <FormMessage error={error} />
    </div>
  );
}
