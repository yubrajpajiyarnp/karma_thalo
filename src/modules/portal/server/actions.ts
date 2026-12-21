"use server";
import { and, asc, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { rateLimit, run, UserError } from "@/server/action";
import { logActivity, notify } from "@/server/activity";
import { db, schema as s } from "@/server/db";
import { ensureStatuses } from "@/server/statuses";
import { assertCan } from "@/server/rbac/can";
import { getCurrentMember, type CurrentMember } from "@/server/session";

/** The project, if it belongs to this client contact's client. */
async function clientProject(me: CurrentMember, projectId: string) {
  if (!me.clientId) throw new UserError("Only client contacts can do this.");
  const [p] = await db
    .select({ id: s.project.id, name: s.project.name, leadId: s.project.leadId })
    .from(s.project)
    .where(and(eq(s.project.id, projectId), eq(s.project.workspaceId, me.workspaceId), eq(s.project.clientId, me.clientId)));
  if (!p) throw new UserError("That project isn't available.");
  return p;
}

const Respond = z.object({ id: z.string(), decision: z.enum(["approved", "changes_requested"]), comment: z.string().trim().max(2000).optional() });

export async function respondToApproval(input: z.input<typeof Respond>) {
  return run(async () => {
    const me = await getCurrentMember();
    assertCan(me, "approval:respond");
    const r = Respond.parse(input);
    if (r.decision === "changes_requested" && !r.comment) throw new UserError("Tell the team what to change.");
    const [a] = await db.select().from(s.approval).where(and(eq(s.approval.id, r.id), eq(s.approval.workspaceId, me.workspaceId)));
    if (!a) throw new UserError("That approval no longer exists.");
    const p = await clientProject(me, a.projectId);
    if (a.status !== "pending") throw new UserError("This was already answered.");
    await db.update(s.approval).set({ status: r.decision, respondedBy: me.userId, respondedAt: new Date(), responseComment: r.comment || null }).where(eq(s.approval.id, a.id));
    await logActivity({ workspaceId: me.workspaceId, actorId: me.userId, entityType: "approval", entityId: a.id, action: r.decision, after: { comment: r.comment } });
    await notify({
      workspaceId: me.workspaceId,
      userIds: [a.requestedBy, p.leadId].filter((x): x is string => !!x),
      kind: "approval",
      title: r.decision === "approved" ? `${me.name} approved “${a.title}”` : `${me.name} asked for changes to “${a.title}”`,
      body: r.comment || p.name,
      href: `/clients/${me.clientId}`,
    });
    revalidatePath("/portal");
  });
}

const Req = z.object({
  projectId: z.string(),
  kind: z.enum(["bug", "change", "idea"]),
  title: z.string().trim().min(3, "Give it a short title.").max(200),
  body: z.string().trim().max(5000).optional(),
});

/** A client's bug report, change request or idea lands as a task in the project's first column. */
export async function createClientRequest(input: z.input<typeof Req>) {
  return run(async () => {
    const me = await getCurrentMember();
    assertCan(me, "request:create");
    rateLimit(`request:${me.userId}`, 10, 60 * 60_000);
    const r = Req.parse(input);
    const p = await clientProject(me, r.projectId);
    await ensureStatuses(db, me.workspaceId);
    const [first] = await db.select({ id: s.status.id }).from(s.status).where(and(eq(s.status.workspaceId, me.workspaceId), eq(s.status.isDone, false))).orderBy(asc(s.status.order)).limit(1);
    const label = r.kind === "bug" ? "Bug report" : r.kind === "idea" ? "Idea" : "Change request";
    await db.transaction(async (tx) => {
      // Same numbering as tasks made in the app (T-12).
      const [{ n }] = (await tx.select({ n: sql<number>`coalesce(max(${s.task.number}), 0)::int + 1` }).from(s.task).where(eq(s.task.workspaceId, me.workspaceId))) as [{ n: number }];
      const [t] = await tx
        .insert(s.task)
        .values({
          workspaceId: me.workspaceId,
          projectId: p.id,
          statusId: first!.id,
          number: n,
          title: `[Client] ${r.title}`,
          description: `${label} from ${me.name}.\n\n${r.body ?? ""}`.trim(),
          priority: r.kind === "bug" ? "high" : "medium",
          clientVisible: true,
          createdBy: me.userId,
        })
        .returning({ id: s.task.id });
      await tx.insert(s.clientRequest).values({ workspaceId: me.workspaceId, projectId: p.id, kind: r.kind, title: r.title, body: r.body || null, createdBy: me.userId, taskId: t!.id });
      await logActivity({ workspaceId: me.workspaceId, actorId: me.userId, entityType: "client_request", entityId: t!.id, action: "created", after: { kind: r.kind, title: r.title } }, tx);
    });
    if (p.leadId) await notify({ workspaceId: me.workspaceId, userIds: [p.leadId], kind: "client_request", title: `${label} from ${me.name}: ${r.title}`, body: p.name, href: `/projects/${p.id}` });
    revalidatePath("/portal");
  });
}
