import "server-only";
import nodemailer from "nodemailer";

// TODO(phase-7): Resend adapter behind this same interface when RESEND_API_KEY is set.
const transport = nodemailer.createTransport({
  host: process.env.SMTP_HOST ?? "localhost",
  port: Number(process.env.SMTP_PORT ?? 1025),
  secure: false,
});

export async function sendEmail(msg: { to: string; subject: string; text: string; html?: string }) {
  try {
    await transport.sendMail({ from: process.env.EMAIL_FROM ?? "no-reply@karmathalo.test", ...msg });
  } catch (err) {
    // Email must never break the request that triggered it. Log without the recipient (personal data).
    console.error("[email] send failed:", (err as Error).message);
  }
}
