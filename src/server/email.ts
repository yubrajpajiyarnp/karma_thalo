import "server-only";
import nodemailer from "nodemailer";

export type EmailMessage = { to: string; subject: string; text: string; html?: string; ics?: { method: "REQUEST" | "CANCEL" | "PUBLISH"; content: string } };
interface Mailer {
  send(m: EmailMessage): Promise<void>;
}

const FROM = process.env.EMAIL_FROM ?? "no-reply@karmathalo.test";

/** SMTP (Mailpit in dev, any SMTP server in production). */
class SmtpMailer implements Mailer {
  private transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST ?? "localhost",
    port: Number(process.env.SMTP_PORT ?? 1025),
    secure: process.env.SMTP_SECURE === "true",
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS ?? "" } : undefined,
  });
  async send({ ics, ...rest }: EmailMessage) {
    await this.transport.sendMail({ from: FROM, ...rest, ...(ics ? { icalEvent: { method: ics.method, filename: "invite.ics", content: ics.content } } : {}) });
  }
}

/** Resend's HTTP API, used when RESEND_API_KEY is set. */
class ResendMailer implements Mailer {
  constructor(private key: string) {}
  async send({ ics, ...m }: EmailMessage) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${this.key}`, "content-type": "application/json" },
      body: JSON.stringify({
        from: FROM,
        to: [m.to],
        subject: m.subject,
        text: m.text,
        ...(m.html ? { html: m.html } : {}),
        ...(ics ? { attachments: [{ filename: "invite.ics", content: Buffer.from(ics.content).toString("base64"), content_type: `text/calendar; method=${ics.method}` }] } : {}),
      }),
    });
    if (!res.ok) throw new Error(`Resend ${res.status}`);
  }
}

const mailer: Mailer = process.env.RESEND_API_KEY ? new ResendMailer(process.env.RESEND_API_KEY) : new SmtpMailer();

/**
 * Where email goes. "catcher" = a local test inbox such as Mailpit (nothing reaches real people);
 * "smtp" / "resend" = real delivery. Never includes credentials.
 */
export function emailTransport(): { kind: "resend" | "smtp" | "catcher"; host: string | null; from: string } {
  if (process.env.RESEND_API_KEY) return { kind: "resend", host: "api.resend.com", from: FROM };
  const host = process.env.SMTP_HOST ?? "localhost";
  const port = Number(process.env.SMTP_PORT ?? 1025);
  const local = ["localhost", "127.0.0.1", "mailpit"].includes(host) && port === 1025;
  return { kind: local ? "catcher" : "smtp", host: `${host}:${port}`, from: FROM };
}

/** Like sendEmail but reports failure, for the "send a test email" button. */
export async function sendEmailOrThrow(msg: EmailMessage) {
  await mailer.send(msg);
}

/** `ics` attaches a calendar invite (mail clients show Accept / Decline for METHOD:REQUEST). */
export async function sendEmail(msg: EmailMessage) {
  try {
    await mailer.send(msg);
  } catch (err) {
    // Email must never break the request that triggered it. Log without the recipient (personal data).
    console.error("[email] send failed:", (err as Error).message);
  }
}
