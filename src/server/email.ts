import "server-only";
import { resolveTransport, sendMail, type EmailMessage, type SendResult } from "./mailer";

export type { EmailMessage, SendResult };
export { sendMail };

/**
 * Where email goes, for the settings card. "catcher" = the local Mailpit inbox (nothing reaches
 * real people); "smtp" / "resend" = real delivery. Never includes credentials.
 */
export function emailTransport(): { kind: "resend" | "smtp" | "catcher"; host: string | null; from: string; problem: string | null } {
  const t = resolveTransport();
  return { kind: t.kind === "mailpit" ? "catcher" : t.kind, host: t.target, from: t.from, problem: t.problem };
}

/**
 * Fire-and-forget send for background mail (reminders, digests, alerts), where nobody is waiting
 * on the result. Failures are logged by sendMail with status and provider message.
 * Anything a person is waiting on (invites, test email) uses sendMail and shows the result.
 */
export async function sendEmail(msg: EmailMessage) {
  await sendMail(msg);
}
