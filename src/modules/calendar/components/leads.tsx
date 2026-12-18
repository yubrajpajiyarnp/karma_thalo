"use client";
import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Phone } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Chip, LEAD_STATUS } from "@/components/ui/chip";
import { FormMessage, Input, Label, Select } from "@/components/ui/primitives";
import { fmt, toInputDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { createLead, updateLead } from "../server/actions";

type Status = keyof typeof LEAD_STATUS;
const STATUSES = Object.keys(LEAD_STATUS) as Status[];

export function StatusPicker({ value, onChange, name }: { value: Status; onChange: (s: Status) => void; name: string }) {
  return (
    <div role="radiogroup" aria-label="Client status" className="flex flex-wrap gap-1.5">
      {STATUSES.map((s) => (
        <label
          key={s}
          className={cn(
            "cursor-pointer rounded-full border-2 border-outline px-3 py-1 text-sm font-semibold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-focus",
            value === s ? (s === "not_satisfied" ? "bg-critical text-on-critical" : s === "satisfied" ? "bg-success text-white dark:text-ink" : "bg-marigold text-on-marigold") : "bg-surface hover:bg-tint",
          )}
        >
          <input type="radio" name={name} value={s} checked={value === s} onChange={() => onChange(s)} className="sr-only" />
          {LEAD_STATUS[s].label}
        </label>
      ))}
    </div>
  );
}

export function LeadForm({ people, me }: { people: { id: string; name: string }[]; me: string }) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [status, setStatus] = useState<Status>("willing");
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [today] = useState(() => toInputDate(new Date()));

  return (
    <form
      ref={form}
      aria-label="Add a client lead"
      className="grid gap-3 sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const day = String(f.get("day"));
        const time = String(f.get("time") || "10:00");
        start(async () => {
          const r = await createLead({
            contactName: String(f.get("contactName")),
            businessName: String(f.get("businessName")),
            phone: String(f.get("phone")),
            email: String(f.get("email") || ""),
            ownerId: String(f.get("ownerId") || "") || null,
            followUpAt: day ? new Date(`${day}T${time}`).toISOString() : null,
            status,
          });
          if (!r.ok) {
            setOk(null);
            return setError(r.error);
          }
          setError(null);
          setOk(`Added. It shows on ${day ? fmt.weekday.format(new Date(`${day}T${time}`)) : "the leads list"}.`);
          form.current?.reset();
          setStatus("willing");
          router.refresh();
        });
      }}
    >
      <div>
        <Label htmlFor="l-name">Client name</Label>
        <Input id="l-name" name="contactName" required autoComplete="off" placeholder="Sita Gurung" />
      </div>
      <div>
        <Label htmlFor="l-biz">Business name</Label>
        <Input id="l-biz" name="businessName" required autoComplete="off" placeholder="Himal Tea House" />
      </div>
      <div>
        <Label htmlFor="l-phone">Phone number</Label>
        <Input id="l-phone" name="phone" type="tel" required inputMode="tel" placeholder="+977 98…" />
      </div>
      <div>
        <Label htmlFor="l-email">Email (optional)</Label>
        <Input id="l-email" name="email" type="email" placeholder="owner@business.com" />
      </div>
      <div>
        <Label htmlFor="l-owner">Lead owner</Label>
        <Select id="l-owner" name="ownerId" defaultValue={me}>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
      </div>
      <div className="grid grid-cols-[1fr_128px] gap-2">
        <div>
          <Label htmlFor="l-day">Follow-up day</Label>
          <Input id="l-day" name="day" type="date" defaultValue={today} />
        </div>
        <div>
          <Label htmlFor="l-time">Time</Label>
          <Input id="l-time" name="time" type="time" defaultValue="10:00" step={900} />
        </div>
      </div>
      <div className="sm:col-span-2">
        <span className="label-mono mb-1.5 block text-muted">Client status</span>
        <StatusPicker name="status" value={status} onChange={setStatus} />
      </div>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Adding…" : "Add to calendar"}
        </Button>
        <FormMessage error={error} success={ok} />
      </div>
    </form>
  );
}

type Lead = {
  id: string;
  contactName: string;
  businessName: string;
  phone: string;
  seesPhone: boolean;
  status: Status;
  followUpAt: Date | null;
  ownerName: string | null;
  ownerImage: string | null;
  convertedClientId: string | null;
};

export function LeadsTable({ leads, canEdit }: { leads: Lead[]; canEdit: boolean }) {
  const router = useRouter();
  const [, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  if (!leads.length) return <p className="py-6 text-center text-sm text-muted">No follow-ups this week. Add a lead above.</p>;
  return (
    <div className="overflow-x-auto">
      <FormMessage error={error} />
      <table className="w-full min-w-[640px] text-sm">
        <thead>
          <tr className="label-mono text-left text-muted">
            <th scope="col" className="border-b-2 border-outline px-3 py-2">Client</th>
            <th scope="col" className="border-b-2 border-outline px-3 py-2">Business</th>
            <th scope="col" className="border-b-2 border-outline px-3 py-2">Phone</th>
            <th scope="col" className="border-b-2 border-outline px-3 py-2">Status</th>
            <th scope="col" className="border-b-2 border-outline px-3 py-2">Follow-up</th>
          </tr>
        </thead>
        <tbody>
          {leads.map((l) => (
            <tr key={l.id} className="hover:bg-tint">
              <td className="border-b border-line px-3 py-2">
                <Link href={`/calendar/leads/${l.id}`} className="font-semibold hover:underline">
                  {l.contactName}
                </Link>
                {l.ownerName && (
                  <span className="mt-0.5 flex items-center gap-1 text-xs text-muted">
                    <Avatar name={l.ownerName} src={l.ownerImage} size="xs" /> {l.ownerName.split(" ")[0]}
                  </span>
                )}
              </td>
              <td className="border-b border-line px-3 py-2">
                {l.businessName}
                {l.convertedClientId && <Chip tone="success" className="ml-2 text-[9px]">client</Chip>}
              </td>
              <td className="border-b border-line px-3 py-2 font-mono">
                {l.seesPhone ? (
                  <a href={`tel:${l.phone.replace(/[^\d+]/g, "")}`} className="inline-flex items-center gap-1.5 font-semibold text-accent hover:underline">
                    <Phone className="size-3.5" /> {l.phone}
                  </a>
                ) : (
                  <span className="text-muted" title="Only account managers see phone numbers">
                    {l.phone}
                  </span>
                )}
              </td>
              <td className="border-b border-line px-3 py-2">
                {canEdit ? (
                  <Select
                    aria-label={`Status for ${l.businessName}`}
                    className="h-8 w-40 py-0 text-xs"
                    defaultValue={l.status}
                    onChange={(e) =>
                      start(async () => {
                        const r = await updateLead(l.id, { status: e.target.value as Status });
                        if (!r.ok) setError(r.error);
                        router.refresh();
                      })
                    }
                  >
                    {STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {LEAD_STATUS[s].label}
                      </option>
                    ))}
                  </Select>
                ) : (
                  <Chip tone={LEAD_STATUS[l.status].tone}>{LEAD_STATUS[l.status].label}</Chip>
                )}
              </td>
              <td className="border-b border-line px-3 py-2 font-mono text-xs">{l.followUpAt ? fmt.dayTime.format(l.followUpAt) : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
