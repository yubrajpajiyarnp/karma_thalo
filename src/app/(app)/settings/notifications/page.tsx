import type { Metadata } from "next";
import { eq } from "drizzle-orm";
import { PageTitle } from "@/components/ui/primitives";
import { NotificationPrefs } from "@/modules/settings/components/notification-prefs";
import { db, schema as s } from "@/server/db";
import { emailTransport } from "@/server/email";
import { vapidPublicKey } from "@/server/notifier";
import { EmailDelivery } from "@/modules/settings/components/email-delivery";
import { getCurrentMember } from "@/server/session";

export const metadata: Metadata = { title: "Notifications" };

export default async function NotificationSettingsPage() {
  const me = await getCurrentMember();
  const [[pref], [u], subs] = await Promise.all([
    db.select().from(s.notificationPreference).where(eq(s.notificationPreference.userId, me.userId)),
    db.select({ tz: s.user.timezone }).from(s.user).where(eq(s.user.id, me.userId)),
    db.select({ id: s.pushSubscription.id }).from(s.pushSubscription).where(eq(s.pushSubscription.userId, me.userId)).limit(1),
  ]);
  const now = new Date();
  const mail = emailTransport();
  // The test inbox link is only useful on the machine running Mailpit.
  const catcherUrl = mail.kind === "catcher" && process.env.NODE_ENV !== "production" ? (process.env.MAILPIT_URL ?? "http://localhost:8025") : null;
  const dndLabel =
    pref?.dndUntil && pref.dndUntil > now
      ? new Intl.DateTimeFormat("en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: u?.tz || "UTC" }).format(pref.dndUntil)
      : null;
  return (
    <div className="flex flex-col gap-6">
      <PageTitle eyebrow="Settings">Notifications</PageTitle>
      <NotificationPrefs initial={pref?.prefs ?? {}} digest={pref?.digest ?? "daily"} dndLabel={dndLabel} vapidKey={vapidPublicKey} hasPush={subs.length > 0} />
      <EmailDelivery kind={mail.kind} host={mail.host} from={mail.from} problem={mail.problem} catcherUrl={catcherUrl} />
    </div>
  );
}
