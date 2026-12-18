// The invite email (tested in invite.test.ts). Plain HTML with inline styles that mail clients
// keep, plus a text version. Every value is escaped: names and team names are user input.

export type InviteEmailInput = {
  inviterName: string;
  workspaceName: string;
  roleName: string;
  teamName: string | null;
  url: string;
  /** First working day, if the admin set one. Stored as midnight UTC of the picked date. */
  startDate?: Date | null;
  expiresAt: Date;
  /** Time zone used to print the expiry (the inviter's); shown next to the time. */
  timeZone: string;
};

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

export function formatExpiry(d: Date, timeZone: string) {
  let tz = timeZone;
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: tz });
  } catch {
    tz = "UTC";
  }
  const when = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: tz }).format(d);
  return `${when} (${tz})`;
}

/** The picked calendar day, e.g. "Monday, 4 January 2027" (no time: it's a date, not a moment). */
export function formatStartDate(d: Date) {
  return new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(d);
}

export function inviteEmail(i: InviteEmailInput) {
  const expiry = formatExpiry(i.expiresAt, i.timeZone);
  const joinAs = i.teamName ? `${i.roleName}, ${i.teamName} team` : i.roleName;
  const start = i.startDate ? formatStartDate(i.startDate) : null;
  const subject = `${i.inviterName} invited you to join ${i.workspaceName} on कर्म थलो`;

  const text = [
    `${i.inviterName} invited you to join ${i.workspaceName} on कर्म थलो.`,
    "",
    `Team: ${i.workspaceName}`,
    `Role: ${joinAs}`,
    ...(start ? [`Start date: ${start}`] : []),
    "",
    `Accept the invite: ${i.url}`,
    "",
    `This link works until ${expiry}. After that, ask ${i.inviterName} for a new one.`,
    "If you weren't expecting this, you can ignore this email.",
  ].join("\n");

  const row = (label: string, value: string) =>
    `<tr><td style="padding:4px 12px 4px 0;color:#4d4a60;font-size:14px;">${label}</td><td style="padding:4px 0;font-size:14px;font-weight:600;color:#1b1f4b;">${esc(value)}</td></tr>`;

  const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:24px;background:#f6f2ea;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1b1f4b;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;margin:0 auto;background:#ffffff;border:2px solid #1b1f4b;border-radius:16px;">
    <tr><td style="padding:28px;">
      <p style="margin:0 0 16px;font-size:20px;font-weight:700;">कर्म थलो</p>
      <h1 style="margin:0 0 12px;font-size:22px;line-height:1.3;">${esc(i.inviterName)} invited you to join ${esc(i.workspaceName)}</h1>
      <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 20px;">
        ${row("Team", i.workspaceName)}
        ${row("Role", joinAs)}
        ${start ? row("Start date", start) : ""}
        ${row("Invited by", i.inviterName)}
      </table>
      <p style="margin:0 0 20px;"><a href="${esc(i.url)}" style="display:inline-block;background:#c2410c;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:10px;">Accept the invite</a></p>
      <p style="margin:0 0 8px;font-size:13px;color:#4d4a60;">Or paste this link into your browser:<br><a href="${esc(i.url)}" style="color:#c2410c;word-break:break-all;">${esc(i.url)}</a></p>
      <p style="margin:16px 0 0;font-size:13px;color:#4d4a60;">This link works until <strong>${esc(expiry)}</strong>. If you weren't expecting this, you can ignore this email.</p>
    </td></tr>
  </table>
</body>
</html>`;

  return { subject, text, html };
}
