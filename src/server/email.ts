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

/** `ics` attaches a calendar invite (mail clients show Accept / Decline for METHOD:REQUEST). */
export async function sendEmail(msg: EmailMessage) {
  try {
    await mailer.send(msg);
  } catch (err) {
    // Email must never break the request that triggered it. Log without the recipient (personal data).
    console.error("[email] send failed:", (err as Error).message);
  }
}
