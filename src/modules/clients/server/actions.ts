"use server";
import { randomBytes } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { rateLimit, run, UserError } from "@/server/action";
import { logActivity, notify } from "@/server/activity";
import { db, schema as s } from "@/server/db";
import { sendEmail } from "@/server/email";
import { can, ForbiddenError } from "@/server/rbac/can";
import { requirePermission, type CurrentMember } from "@/server/session";

async function clientContacts(clientId: string) {
  const rows = await db.select({ id: s.membership.userId }).from(s.membership).where(and(eq(s.membership.clientId, clientId), eq(s.membership.active, true)));
  return rows.map((r) => r.id);
}

async function managedProject(me: CurrentMember, projectId: string) {
  const [p] = await db
    .select({ id: s.project.id, name: s.project.name, clientId: s.project.clientId })
    .from(s.project)
    .where(and(eq(s.project.id, projectId), eq(s.project.workspaceId, me.workspaceId), isNull(s.project.deletedAt)));
  if (!p || !can(me, "project:view", { workspaceId: me.workspaceId, projectId })) throw new ForbiddenError("project:view");
  if (!p.clientId) throw new UserError("This project has no client.");
  return p as typeof p & { clientId: string };
}

export async function createClient(name: string) {
  return run(async () => {
    const me = await requirePermission("project:create");
    const n = z.string().trim().min(2, "Client name is too short.").max(120).parse(name);
    const [row] = await db.insert(s.client).values({ workspaceId: me.workspaceId, name: n }).returning({ id: s.client.id });
    await logActivity({ workspaceId: me.workspaceId, actorId: me.userId, entityType: "client", entityId: row!.id, action: "created", after: { name: n } });
    revalidatePath("/clients");
    return { id: row!.id };
  });
}

const Approval = z.object({
  projectId: z.string(),
  title: z.string().trim().min(3, "Say what needs approving.").max(200),
  description: z.string().trim().max(2000).optional(),
  link: z.string().trim().url("Paste a full link, starting with https://").max(1000).optional().or(z.literal("")),
});

export async function requestApproval(input: z.input<typeof Approval>) {
  return run(async () => {
    const me = await requirePermission("project:invite_client");
    const a = Approval.parse(input);
    const p = await managedProject(me, a.projectId);
    const [row] = await db
      .insert(s.approval)
      .values({ workspaceId: me.workspaceId, projectId: p.id, title: a.title, description: a.description || null, link: a.link || null, requestedBy: me.userId })
      .returning({ id: s.approval.id });
    await logActivity({ workspaceId: me.workspaceId, actorId: me.userId, entityType: "approval", entityId: row!.id, action: "requested", after: { title: a.title } });
    await notify({ workspaceId: me.workspaceId, userIds: await clientContacts(p.clientId), kind: "approval", title: `${me.name} needs your approval: ${a.title}`, body: p.name, href: "/portal" });
    revalidatePath(`/clients/${p.clientId}`);
  });
}

export async function inviteClientContact(clientId: string, email: string) {
  return run(async () => {
    const me = await requirePermission("project:invite_client");
    rateLimit(`client-invite:${me.userId}`, 20, 60 * 60_000);
    const e = z.string().trim().toLowerCase().email("Enter a valid email.").parse(email);
    const [c] = await db.select({ id: s.client.id, name: s.client.name }).from(s.client).where(and(eq(s.client.id, clientId), eq(s.client.workspaceId, me.workspaceId)));
    if (!c) throw new UserError("Client not found.");
    const [role] = await db.select({ id: s.role.id }).from(s.role).where(and(eq(s.role.workspaceId, me.workspaceId), eq(s.role.key, "client")));
    if (!role) throw new UserError("This workspace has no Client role.");
    const token = randomBytes(24).toString("base64url");
    await db.insert(s.invite).values({ workspaceId: me.workspaceId, email: e, roleId: role.id, clientId: c.id, token, invitedBy: me.userId, expiresAt: new Date(Date.now() + 14 * 86_400_000) });
    const url = `${process.env.BETTER_AUTH_URL ?? "http://localhost:3000"}/invite/${token}`;
    await sendEmail({
      to: e,
      subject: `${me.workspaceName} invited you to your project space`,
      text: `${me.name} invited you to follow ${c.name}'s projects with ${me.workspaceName}: progress, approvals, files and meetings in one place.\n\nAccept: ${url}\n\nThis link works for 14 days.`,
    });
    await logActivity({ workspaceId: me.workspaceId, actorId: me.userId, entityType: "client", entityId: c.id, action: "contact_invited", after: { email: e } });
    revalidatePath(`/clients/${c.id}`);
    return { url };
  });
}

export async function postIncidentUpdate(incidentId: string, clientId: string, body: string) {
  return run(async () => {
    const me = await requirePermission("incident:manage");
    const text = z.string().trim().min(5, "Write a sentence or two.").max(2000).parse(body);
    const [i] = await db.select({ id: s.incident.id, title: s.incident.title, shared: s.incident.shareWithClient }).from(s.incident).where(and(eq(s.incident.id, incidentId), eq(s.incident.workspaceId, me.workspaceId)));
    if (!i) throw new UserError("That emergency no longer exists.");
    if (!i.shared) throw new UserError("Turn on “Share updates with client” in the emergency room first.");
    await db.insert(s.incidentUpdate).values({ workspaceId: me.workspaceId, incidentId: i.id, clientId, body: text, authorId: me.userId });
    await logActivity({ workspaceId: me.workspaceId, actorId: me.userId, entityType: "incident", entityId: i.id, action: "client_update", after: { body: text } });
    await notify({ workspaceId: me.workspaceId, userIds: await clientContacts(clientId), kind: "incident", title: `Update: ${i.title}`, body: text, href: "/portal", urgent: false });
    revalidatePath(`/clients/${clientId}`);
  });
}
