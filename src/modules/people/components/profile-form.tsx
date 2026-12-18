"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { FormMessage, Input, Label, Select } from "@/components/ui/primitives";
import { updateProfile } from "../server/actions";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const ZONES = ["Asia/Kathmandu", "Asia/Kolkata", "Asia/Dubai", "Europe/London", "Europe/Berlin", "America/New_York", "America/Los_Angeles", "Australia/Sydney", "UTC"];

type Profile = {
  name: string;
  title: string | null;
  phone: string | null;
  timezone: string;
  workingHours: { start: string; end: string; days: number[] };
  skills: string[];
  presence: "online" | "in_meeting" | "on_leave" | "offline";
};

export function ProfileForm({ profile, onboarding }: { profile: Profile; onboarding?: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [days, setDays] = useState<number[]>(profile.workingHours.days);
  const zones = ZONES.includes(profile.timezone) ? ZONES : [profile.timezone, ...ZONES];

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setError(null);
    start(async () => {
      const res = await updateProfile({
        name: String(f.get("name")),
        title: String(f.get("title") ?? ""),
        timezone: String(f.get("timezone")),
        phone: String(f.get("phone") ?? ""),
        workStart: String(f.get("workStart")),
        workEnd: String(f.get("workEnd")),
        workDays: days,
        skills: String(f.get("skills") ?? ""),
        presence: (f.get("presence") as Profile["presence"]) ?? undefined,
        finishOnboarding: onboarding,
      });
      if (!res.ok) return setError(res.error);
      setOk("Saved.");
      if (onboarding) router.push("/");
      else router.refresh();
    });
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2">
      <div>
        <Label htmlFor="p-name">Name</Label>
        <Input id="p-name" name="name" defaultValue={profile.name} required />
      </div>
      <div>
        <Label htmlFor="p-title">Job title</Label>
        <Input id="p-title" name="title" defaultValue={profile.title ?? ""} placeholder="Designer" />
      </div>
      <div>
        <Label htmlFor="p-tz">Time zone</Label>
        <Select id="p-tz" name="timezone" defaultValue={profile.timezone}>
          {zones.map((z) => (
            <option key={z}>{z}</option>
          ))}
        </Select>
      </div>
      <div>
        <Label htmlFor="p-phone">Emergency phone</Label>
        <Input id="p-phone" name="phone" type="tel" defaultValue={profile.phone ?? ""} placeholder="+977 98…" />
        <p className="mt-1 text-xs text-muted">Only used to page you in an emergency. Visible to admins and PMs.</p>
      </div>
      <div>
        <Label htmlFor="p-start">Working hours</Label>
        <div className="flex items-center gap-2">
          <Input id="p-start" name="workStart" type="time" defaultValue={profile.workingHours.start} aria-label="Start" />
          <span>to</span>
          <Input name="workEnd" type="time" defaultValue={profile.workingHours.end} aria-label="End" />
        </div>
      </div>
      <fieldset>
        <legend className="label-mono mb-1.5 text-muted">Working days</legend>
        <div className="flex flex-wrap gap-1.5">
          {DAYS.map((d, i) => (
            <button
              key={d}
              type="button"
              aria-pressed={days.includes(i)}
              onClick={() => setDays((cur) => (cur.includes(i) ? cur.filter((x) => x !== i) : [...cur, i].sort()))}
              className={`h-9 rounded-lg border-2 border-outline px-2.5 text-xs font-semibold ${days.includes(i) ? "bg-marigold text-on-marigold" : "bg-surface"}`}
            >
              {d}
            </button>
          ))}
        </div>
      </fieldset>
      <div>
        <Label htmlFor="p-skills">Skills (comma separated)</Label>
        <Input id="p-skills" name="skills" defaultValue={profile.skills.join(", ")} placeholder="Figma, React, copywriting" />
      </div>
      <div>
        <Label htmlFor="p-presence">Status</Label>
        <Select id="p-presence" name="presence" defaultValue={profile.presence}>
          <option value="online">Online</option>
          <option value="in_meeting">In a meeting</option>
          <option value="on_leave">On leave</option>
          <option value="offline">Offline</option>
        </Select>
      </div>
      <div className="flex flex-col gap-2 sm:col-span-2">
        <FormMessage error={error} success={ok} />
        <Button type="submit" disabled={pending} className="w-fit">
          {pending ? "Saving…" : onboarding ? "Finish and go to Home" : "Save profile"}
        </Button>
      </div>
    </form>
  );
}
