// Sends one email straight through the configured transport, to check delivery apart from the UI.
//   pnpm test-email you@example.com            log in, then send a short test message
//   pnpm test-email you@example.com --invite   a sample invite email (same template as the app)
// (pnpm email:test is the same script.) Uses .env: SMTP_* and MAIL_FROM, or MAIL_TRANSPORT.
// Never prints SMTP_PASS. Exits 0 when the server accepted the message, 1 otherwise.
import { parseArgs } from "node:util";
import { inviteEmail } from "../src/lib/emails/invite";
import { maskEmail, resolveTransport, sendMail, verifyTransport } from "../src/server/mailer";

// `pnpm test-email -- you@x --invite` passes a literal "--" through; drop it so flags still parse.
const args = process.argv.slice(2).filter((a) => a !== "--");
const { values, positionals } = parseArgs({ args, allowPositionals: true, options: { invite: { type: "boolean", default: false } } });
const to = positionals[0];

async function main() {
  if (!to || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) {
    console.error("Usage: pnpm test-email you@example.com [--invite]");
    process.exit(2);
  }
  const t = resolveTransport();
  console.log(`Transport: ${t.kind} via ${t.target}`);
  console.log(`To:        ${maskEmail(to)}`);
  // The address is SMTP_USER: printed masked, like every credential-ish value.
  console.log(`From:      ${t.fromName} <${maskEmail(t.fromAddress)}>`);
  if (t.problem) console.log(`Warning:   ${t.problem}`);
  if (t.kind === "mailpit") console.log("Note:      Mailpit keeps the email locally; it will NOT reach the real inbox. Open http://localhost:8025");

  const v = await verifyTransport();
  if (!v.ok) {
    console.error(`✗ Can't log in to the mail server: ${v.error}`);
    console.error(`  ${v.hint}`);
    process.exit(1);
  }
  console.log(`Login:     OK (${v.target})`);

  const base = process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
  const msg = values.invite
    ? inviteEmail({
        inviterName: "Test Sender",
        workspaceName: "Test Studio",
        roleName: "Member",
        teamName: "Design",
        startDate: new Date(new Date().toISOString().slice(0, 10)),
        url: `${base}/invite/this-is-a-sample-link-it-does-not-work`,
        expiresAt: new Date(Date.now() + 7 * 86_400_000),
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      })
    : {
        subject: `कर्म थलो test email (${new Date().toISOString()})`,
        text: `This is a test email from कर्म थलो sent with the ${t.kind} transport. If you can read this, delivery works.`,
        html: `<p>This is a test email from <strong>कर्म थलो</strong> sent with the <code>${t.kind}</code> transport.</p><p>If you can read this, delivery works.</p>`,
      };

  const r = await sendMail({ to, ...msg });
  if (r.ok) {
    console.log(`✓ Accepted by ${r.transport}${r.id ? ` (id ${r.id})` : ""}.`);
    if (r.response) console.log(`  Server said: ${r.response}`);
    if (r.transport !== "mailpit") console.log("  Check the inbox and the spam folder. If it never arrives, check the provider's logs for this id.");
    process.exit(0);
  }
  console.error(`✗ Not sent (${r.transport ?? "no transport"}${r.status ? `, status ${r.status}` : ""}${r.code ? `, ${r.code}` : ""}): ${r.error}`);
  process.exit(1);
}

void main();
