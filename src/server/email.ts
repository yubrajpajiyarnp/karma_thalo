import "server-only";
import nodemailer from "nodemailer";

// TODO(phase-7): Resend adapter behind this same interface when RESEND_API_KEY is set.
const transport = nodemailer.createTransport({
  host: process.env.SMTP_HOST ?? "localhost",
  port: Number(process.env.SMTP_PORT ?? 1025),
  secure: false,
});

/** `ics` attaches a calendar invite (mail clients show Accept / Decline for METHOD:REQUEST). */
export async function sendEmail(msg: { to: string; subject: string; text: string; html?: string; ics?: { method: "REQUEST" | "CANCEL" | "PUBLISH"; content: string } }) {
  const { ics, ...rest } = msg;
  try {
    await transport.sendMail({
      from: process.env.EMAIL_FROM ?? "no-reply@karmathalo.test",
      ...rest,
      ...(ics ? { icalEvent: { method: ics.method, filename: "invite.ics", content: ics.content } } : {}),
    });
  } catch (err) {
    // Email must never break the request that triggered it. Log without the recipient (personal data).
    console.error("[email] send failed:", (err as Error).message);
  }
}
