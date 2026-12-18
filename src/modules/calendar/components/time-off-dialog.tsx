"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { FormMessage, Input, Label, Select } from "@/components/ui/primitives";
import { toInputDate } from "@/lib/format";
import { createCalendarEvent } from "../server/actions";

/** Leave for yourself; holidays (admins) and milestones (project editors) for everyone. */
export function TimeOffDialog({ canHoliday, projects }: { canHoliday: boolean; projects: { id: string; name: string }[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<"leave" | "holiday" | "milestone">("leave");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [today] = useState(() => toInputDate(new Date()));

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="secondary">
          <CalendarOff /> Add time off
        </Button>
      </DialogTrigger>
      <DialogContent title="Add to the calendar" description="Leave blocks your booking slots and shows on the Team view.">
        <form
          className="grid gap-4 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const from = new Date(`${f.get("from")}T00:00`);
            const to = new Date(`${f.get("to") || f.get("from")}T23:59`);
            start(async () => {
              const r = await createCalendarEvent({
                kind,
                title: String(f.get("title") || (kind === "leave" ? "On leave" : "Holiday")),
                startsAt: from.toISOString(),
                endsAt: to.toISOString(),
                projectId: String(f.get("projectId") || "") || null,
              });
              if (!r.ok) return setError(r.error);
              setOpen(false);
              router.refresh();
            });
          }}
        >
          <div className="sm:col-span-2">
            <Label htmlFor="to-kind">What</Label>
            <Select id="to-kind" value={kind} onChange={(e) => setKind(e.target.value as "leave")}>
              <option value="leave">My leave</option>
              {canHoliday && <option value="holiday">Studio holiday</option>}
              {projects.length > 0 && <option value="milestone">Project milestone</option>}
            </Select>
          </div>
          {kind === "milestone" && (
            <div className="sm:col-span-2">
              <Label htmlFor="to-project">Project</Label>
              <Select id="to-project" name="projectId" required>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </div>
          )}
          <div className="sm:col-span-2">
            <Label htmlFor="to-title">Label</Label>
            <Input id="to-title" name="title" placeholder={kind === "leave" ? "Annual leave" : kind === "holiday" ? "Dashain" : "Beta to client"} />
          </div>
          <div>
            <Label htmlFor="to-from">From</Label>
            <Input id="to-from" name="from" type="date" required defaultValue={today} />
          </div>
          <div>
            <Label htmlFor="to-to">To</Label>
            <Input id="to-to" name="to" type="date" defaultValue={today} />
          </div>
          <div className="flex items-center justify-between gap-3 sm:col-span-2">
            <FormMessage error={error} />
            <Button type="submit" disabled={pending} className="ml-auto">
              Add
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
