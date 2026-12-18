import "server-only";
import { eq } from "drizzle-orm";
import * as webpush from "web-push";
import { db, schema as s } from "./db";
import { sendEmail } from "./email";
import { publish } from "./realtime";

const vapid = process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY;
if (vapid) webpush.setVapidDetails(process.env.VAPID_SUBJECT ?? "mailto:admin@karmathalo.test", process.env.VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);

// Kinds that email by default (others are in-app + push only unless the user opts in).
const EMAIL_DEFAULT = new Set(["assigned", "mentioned", "approval", "incident", "invite", "step_owner", "lead_followup", "critical_bug"]);

type Row = typeof s.notification.$inferSelect;

/** Fan a stored notification out to live clients, push and email, respecting preferences and do-not-disturb. */
export async function deliverNotification(n: Row) {
  publish(`user:${n.userId}`, { type: "notification", notification: { id: n.id, title: n.title, href: n.href, urgent: n.urgent } });

  const [pref] = await db.select().from(s.notificationPreference).where(eq(s.notificationPreference.userId, n.userId)).limit(1);
  const dnd = pref?.dndUntil && pref.dndUntil > new Date() && !n.urgent; // Urgent bypasses do-not-disturb
  if (dnd) return;
  const choice = pref?.prefs?.[n.kind] ?? { email: EMAIL_DEFAULT.has(n.kind), push: true };

  if (choice.push && vapid) {
    const subs = await db.select().from(s.pushSubscription).where(eq(s.pushSubscription.userId, n.userId));
    await Promise.all(
      subs.map((sub) =>
        webpush
          .sendNotification({ endpoint: sub.endpoint, keys: sub.keys }, JSON.stringify({ title: n.title, body: n.body, href: n.href }))
          .catch(async (err: { statusCode?: number }) => {
            if (err.statusCode === 404 || err.statusCode === 410) await db.delete(s.pushSubscription).where(eq(s.pushSubscription.id, sub.id));
          }),
      ),
    );
  }
  if (choice.email || n.urgent) {
    const [u] = await db.select({ email: s.user.email }).from(s.user).where(eq(s.user.id, n.userId)).limit(1);
    if (u) {
      const url = n.href ? `${process.env.BETTER_AUTH_URL ?? "http://localhost:3000"}${n.href}` : "";
      await sendEmail({ to: u.email, subject: `${n.urgent ? "[URGENT] " : ""}${n.title}`, text: `${n.body ?? ""}\n\n${url}`.trim() });
    }
  }
}

// ---- SMS / voice escalation (emergencies only). Twilio behind an interface; logs when not configured. ----
export interface EscalationChannel {
  sms(to: string, text: string): Promise<boolean>;
  call(to: string, text: string): Promise<boolean>;
}

class ConsoleChannel implements EscalationChannel {
  async sms(_to: string, text: string) {
    console.info(`[escalation] SMS (not sent, Twilio off): ${text}`);
    return false;
  }
  async call(_to: string, text: string) {
    console.info(`[escalation] CALL (not placed, Twilio off): ${text}`);
    return false;
  }
}

class TwilioChannel implements EscalationChannel {
  constructor(
    private sid: string,
    private token: string,
    private from: string,
  ) {}
  private async post(path: string, form: Record<string, string>) {
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${this.sid}/${path}.json`, {
      method: "POST",
      headers: { authorization: "Basic " + Buffer.from(`${this.sid}:${this.token}`).toString("base64") },
      body: new URLSearchParams(form),
    });
    return res.ok;
  }
  sms(to: string, text: string) {
    return this.post("Messages", { To: to, From: this.from, Body: text });
  }
  call(to: string, text: string) {
    const twiml = `<Response><Say>${text.replace(/[<>&]/g, "")}</Say></Response>`;
    return this.post("Calls", { To: to, From: this.from, Twiml: twiml });
  }
}

export const escalation: EscalationChannel =
  process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_FROM_NUMBER
    ? new TwilioChannel(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN, process.env.TWILIO_FROM_NUMBER)
    : new ConsoleChannel();
export const escalationLive = !(escalation instanceof ConsoleChannel);
