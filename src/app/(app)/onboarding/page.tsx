import type { Metadata } from "next";
import { Check } from "lucide-react";
import { Card, CardTitle, PageTitle } from "@/components/ui/primitives";
import { AvatarCropper } from "@/modules/people/components/avatar-cropper";
import { ProfileForm } from "@/modules/people/components/profile-form";
import { getMyProfile } from "@/modules/people/server/queries";
import { getCurrentMember } from "@/server/session";

export const metadata: Metadata = { title: "Welcome" };

const STEPS = [
  ["photo", "Add a profile photo"],
  ["profile", "Check your name and title"],
  ["hours", "Set your time zone and working hours"],
  ["phone", "Add an emergency phone number"],
] as const;

export default async function OnboardingPage() {
  const me = await getCurrentMember();
  const p = await getMyProfile(me);
  const done = STEPS.filter(([k]) => p.checklist[k]).length;
  return (
    <div className="flex max-w-5xl flex-col gap-6">
      <PageTitle eyebrow={`Welcome to ${me.workspaceName}`}>Let&apos;s get you set up</PageTitle>
      <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        <div className="flex flex-col gap-6">
          <Card>
            <CardTitle>1 · Your photo</CardTitle>
            <AvatarCropper name={p.name} current={p.image} />
          </Card>
          <Card>
            <CardTitle>2 · About you</CardTitle>
            <ProfileForm profile={p} onboarding />
          </Card>
        </div>
        <Card className="h-fit bg-tint">
          <CardTitle>
            Welcome checklist · {done}/{STEPS.length}
          </CardTitle>
          <ul className="flex flex-col gap-3">
            {STEPS.map(([k, label]) => (
              <li key={k} className="flex items-center gap-3 text-sm">
                <span className={`grid size-6 place-items-center rounded-full border-2 border-outline ${p.checklist[k] ? "bg-success text-white" : "bg-surface"}`}>
                  {p.checklist[k] && <Check className="size-3.5" aria-label="done" />}
                </span>
                <span className={p.checklist[k] ? "line-through opacity-70" : ""}>{label}</span>
              </li>
            ))}
            <li className="flex items-center gap-3 text-sm">
              <span className="grid size-6 place-items-center rounded-full border-2 border-outline bg-surface" />
              Say hi in #general (Team chat)
            </li>
          </ul>
        </Card>
      </div>
    </div>
  );
}
