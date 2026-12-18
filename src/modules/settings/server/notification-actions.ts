"use server";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { NOTIFICATION_KINDS } from "@/lib/catalog";
import { rateLimit, run, UserError } from "@/server/action";
import { notify } from "@/server/activity";
import { db, schema as s } from "@/server/db";
import { emailTransport, sendEmailOrThrow } from "@/server/email";
import { getCurrentMember } from "@/server/session";

const KINDS = NOTIFICATION_KINDS.map((k) => k.kind) as string[];

const Prefs = z.object({
  prefs: z.record(z.string(), z.object({ email: z.boolean(), push: z.boolean() })),
  digest: z.enum(["off", "daily", "weekly"]),
});

export async function savePreferences(input: z.input<typeof Prefs>) {
  return run(async () => {
    const me = await getCurrentMember();
    const p = Prefs.parse(input);
    const prefs = Object.fromEntries(Object.entries(p.prefs).filter(([k]) => KINDS.includes(k)));
    await db
      .insert(s.notificationPreference)
      .values({ userId: me.userId, prefs, digest: p.digest })
      .onConflictDoUpdate({ target: s.notificationPreference.userId, set: { prefs, digest: p.digest } });
    revalidatePath("/settings/notifications");
  });
}

/** `minutes` null turns do-not-disturb off. Emergencies always get through. */
export async function setDnd(until: string | null) {
  return run(async () => {
    const me = await getCurrentMember();
    const d = until ? new Date(until) : null;
    if (d && (isNaN(d.getTime()) || d.getTime() > Date.now() + 30 * 86_400_000)) throw new UserError("Pick a time within the next 30 days.");
    await db
      .insert(s.notificationPreference)
      .values({ userId: me.userId, dndUntil: d })
      .onConflictDoUpdate({ target: s.notificationPreference.userId, set: { dndUntil: d } });
    revalidatePath("/settings/notifications");
  });
}

const Sub = z.object({ endpoint: z.string().url().max(1000), keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }) });

export async function savePushSubscription(sub: z.input<typeof Sub>) {
  return run(async () => {
    const me = await getCurrentMember();
    const v = Sub.parse(sub);
    await db
      .insert(s.pushSubscription)
      .values({ userId: me.userId, endpoint: v.endpoint, keys: v.keys })
      .onConflictDoUpdate({ target: s.pushSubscription.endpoint, set: { userId: me.userId, keys: v.keys } });
  });
}

export async function removePushSubscription(endpoint: string) {
  return run(async () => {
    const me = await getCurrentMember();
    await db.delete(s.pushSubscription).where(and(eq(s.pushSubscription.userId, me.userId), eq(s.pushSubscription.endpoint, endpoint)));
  });
}

export async function sendTestNotification() {
  return run(async () => {
    const me = await getCurrentMember();
    await notify({ workspaceId: me.workspaceId, userIds: [me.userId], kind: "assigned", title: "Test notification: it works", body: "This is how notifications reach you.", href: "/inbox" });
  });
}

/** Sends a test email to the signed-in person only, and reports a delivery error instead of hiding it. */
export async function sendTestEmail() {
  return run(async () => {
    const me = await getCurrentMember();
    rateLimit(`test-email:${me.userId}`, 3, 10 * 60_000);
    const [u] = await db.select({ email: s.user.email, name: s.user.name }).from(s.user).where(eq(s.user.id, me.userId));
    if (!u) throw new UserError("Couldn't find your account.");
    try {
      await sendEmailOrThrow({ to: u.email, subject: "Test email from कर्म थलो", text: `Hi ${u.name.split(" ")[0]}, email delivery works.` });
    } catch (err) {
      throw new UserError(`The email server refused the message: ${(err as Error).message}`);
    }
    return { to: u.email, kind: emailTransport().kind };
  });
}
