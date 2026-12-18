import "server-only";
import { and, eq } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { inviteEmail } from "@/lib/emails/invite";
import { logActivity } from "@/server/activity";
import { db, schema as s } from "@/server/db";
import { sendMail } from "@/server/email";

export type InviteSendOutcome = { email: string; url: string; emailed: true; transport: string } | { email: string; url: string; emailed: false; error: string };

export function inviteUrl(token: string) {
  return `${process.env.BETTER_AUTH_URL ?? "http://localhost:3000"}/invite/${token}`;
}

/** Explain provider errors in words an admin can act on; the raw message stays in the server log. */
function friendly(error: string, status?: number, code?: string, transport?: string | null) {
  if (transport === "mailpit" && /ECONNECTION|ESOCKET|ETIMEDOUT/.test(code ?? "")) return "The local test inbox (Mailpit) isn't running. Start it with: docker compose up -d mailpit";
  if (code === "CONFIG") return `Email isn't set up: ${error}`;
  if (status === 403 && /testing emails|verify a domain|domain is not verified/i.test(error)) return `The email provider is in test mode or the sender domain isn't verified: ${error}`;
  if (code === "EAUTH" || status === 535 || status === 534) return "The email server rejected the login. For Gmail, SMTP_PASS must be an App Password, not the account password.";
  if (code === "ECONNECTION" || code === "ETIMEDOUT" || code === "ESOCKET") return "Couldn't reach the email server (check SMTP_HOST / SMTP_PORT / SMTP_SECURE).";
  if (code === "EENVELOPE") return `The email server refused this address: ${error}`;
  return error;
}

/**
 * Sends (or re-sends) the invite email for one invite row and records the outcome in the activity
 * log. The invite stays valid either way; the caller shows the link as a fallback when it fails.
 */
export async function sendInviteEmail(workspaceId: string, inviteId: string, actorId: string, action: "invite.sent" | "invite.resent"): Promise<InviteSendOutcome> {
  const inviter = alias(s.user, "inviter");
  const [row] = await db
    .select({
      email: s.invite.email,
      token: s.invite.token,
      expiresAt: s.invite.expiresAt,
      startDate: s.invite.startDate,
      roleId: s.invite.roleId,
      roleName: s.role.name,
      teamName: s.team.name,
      workspaceName: s.workspace.name,
      inviterName: inviter.name,
      inviterTz: inviter.timezone,
      inviterEmail: inviter.email,
    })
    .from(s.invite)
    .innerJoin(s.role, eq(s.role.id, s.invite.roleId))
    .innerJoin(s.workspace, eq(s.workspace.id, s.invite.workspaceId))
    .leftJoin(s.team, eq(s.team.id, s.invite.teamId))
    .leftJoin(inviter, eq(inviter.id, s.invite.invitedBy))
    .where(and(eq(s.invite.id, inviteId), eq(s.invite.workspaceId, workspaceId)));
  if (!row) throw new Error("Invite not found");

  const url = inviteUrl(row.token);
  const mail = inviteEmail({
    inviterName: row.inviterName ?? "Someone",
    workspaceName: row.workspaceName,
    roleName: row.roleName,
    teamName: row.teamName,
    url,
    startDate: row.startDate,
    expiresAt: row.expiresAt,
    timeZone: row.inviterTz || "UTC",
  });
  // Replies go to the admin who sent it, not to the shared sending account.
  const r = await sendMail({ to: row.email, ...mail, ...(row.inviterEmail ? { replyTo: row.inviterEmail } : {}) });
  await logActivity({
    workspaceId,
    actorId,
    entityType: "invite",
    entityId: inviteId,
    action,
    after: r.ok ? { roleId: row.roleId, emailed: true, transport: r.transport } : { roleId: row.roleId, emailed: false, transport: r.transport, status: r.status ?? null, code: r.code ?? null },
  });
  return r.ok ? { email: row.email, url, emailed: true, transport: r.transport } : { email: row.email, url, emailed: false, error: friendly(r.error, r.status, r.code, r.transport) };
}
