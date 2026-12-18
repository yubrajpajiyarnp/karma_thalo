import type { Metadata } from "next";
import { Card, CardTitle, PageTitle } from "@/components/ui/primitives";
import { AvatarCropper } from "@/modules/people/components/avatar-cropper";
import { ProfileForm } from "@/modules/people/components/profile-form";
import { getMyProfile } from "@/modules/people/server/queries";
import { getCurrentMember } from "@/server/session";

export const metadata: Metadata = { title: "Your profile" };

export default async function ProfilePage() {
  const me = await getCurrentMember();
  const p = await getMyProfile(me);
  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <PageTitle eyebrow="Settings">Your profile</PageTitle>
      <Card>
        <CardTitle>Photo</CardTitle>
        <AvatarCropper name={p.name} current={p.image} />
      </Card>
      <Card>
        <CardTitle>Details</CardTitle>
        <ProfileForm profile={p} />
      </Card>
    </div>
  );
}
