"use server";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createProject, createTask } from "@/modules/projects/server/actions";
import { rateLimit, run, UserError } from "@/server/action";
import { logActivity } from "@/server/activity";
import { db, schema as s } from "@/server/db";
import { assertCan } from "@/server/rbac/can";
import { getCurrentMember } from "@/server/session";
import { IDEA_STATUSES } from "../statuses";

// Anyone who can create tasks can share and vote on ideas; moving or converting them needs project:edit (DECISIONS #30).

async function loadIdea(workspaceId: string, id: string) {
  const [idea] = await db.select().from(s.idea).where(and(eq(s.idea.id, id), eq(s.idea.workspaceId, workspaceId)));
  if (!idea) throw new UserError("That idea no longer exists.");
  return idea;
}

const IdeaInput = z.object({ title: z.string().trim().min(3, "Give it a short title.").max(140), body: z.string().trim().max(4000).optional() });

export async function createIdea(input: z.input<typeof IdeaInput>) {
  return run(async () => {
    const me = await getCurrentMember();
    assertCan(me, "task:create");
    rateLimit(`idea:${me.userId}`, 20, 60 * 60_000);
    const p = IdeaInput.parse(input);
    const [row] = await db.insert(s.idea).values({ workspaceId: me.workspaceId, title: p.title, body: p.body || null, authorId: me.userId }).returning({ id: s.idea.id });
    // The author's own vote counts.
    await db.insert(s.ideaVote).values({ ideaId: row!.id, userId: me.userId });
    await logActivity({ workspaceId: me.workspaceId, actorId: me.userId, entityType: "idea", entityId: row!.id, action: "idea.created", after: { title: p.title } });
    revalidatePath("/ideas");
    return { id: row!.id };
  });
}

export async function toggleVote(ideaId: string) {
  return run(async () => {
    const me = await getCurrentMember();
    assertCan(me, "task:create");
    await loadIdea(me.workspaceId, ideaId);
    const deleted = await db.delete(s.ideaVote).where(and(eq(s.ideaVote.ideaId, ideaId), eq(s.ideaVote.userId, me.userId))).returning();
    if (!deleted.length) await db.insert(s.ideaVote).values({ ideaId, userId: me.userId }).onConflictDoNothing();
    revalidatePath("/ideas");
    return { voted: !deleted.length };
  });
}

export async function setIdeaStatus(ideaId: string, status: string) {
  return run(async () => {
    const me = await getCurrentMember();
    assertCan(me, "project:edit");
    const st = z.enum(IDEA_STATUSES.map((x) => x.key) as [string, ...string[]]).parse(status) as (typeof IDEA_STATUSES)[number]["key"];
    const idea = await loadIdea(me.workspaceId, ideaId);
    await db.update(s.idea).set({ status: st }).where(eq(s.idea.id, ideaId));
    await logActivity({ workspaceId: me.workspaceId, actorId: me.userId, entityType: "idea", entityId: ideaId, action: "idea.status_changed", before: { status: idea.status }, after: { status: st } });
    revalidatePath("/ideas");
  });
}

/** Turn an idea into a task on a project (or a personal task), or into a new project. Marks it planned. */
export async function convertIdea(ideaId: string, to: { kind: "task"; projectId: string | null } | { kind: "project" }) {
  return run(async () => {
    const me = await getCurrentMember();
    assertCan(me, "project:edit");
    const idea = await loadIdea(me.workspaceId, ideaId);
    if (idea.taskId || idea.projectId) throw new UserError("This idea is already turned into work.");
    const description = `From the ideas board.${idea.body ? `\n\n${idea.body}` : ""}`;
    if (to.kind === "task") {
      const r = await createTask({ projectId: to.projectId, title: idea.title, description });
      if (!r.ok) throw new UserError(r.error);
      await db.update(s.idea).set({ taskId: r.data!.id, projectId: to.projectId, status: "planned" }).where(eq(s.idea.id, ideaId));
    } else {
      const r = await createProject({ name: idea.title.slice(0, 120), template: "blank" });
      if (!r.ok) throw new UserError(r.error);
      await db.update(s.idea).set({ projectId: r.data!, status: "planned" }).where(eq(s.idea.id, ideaId));
    }
    await logActivity({ workspaceId: me.workspaceId, actorId: me.userId, entityType: "idea", entityId: ideaId, action: `idea.converted_to_${to.kind}` });
    revalidatePath("/ideas");
  });
}

export async function deleteIdea(ideaId: string) {
  return run(async () => {
    const me = await getCurrentMember();
    const idea = await loadIdea(me.workspaceId, ideaId);
    if (idea.authorId !== me.userId) assertCan(me, "project:edit");
    await db.delete(s.idea).where(eq(s.idea.id, ideaId));
    await logActivity({ workspaceId: me.workspaceId, actorId: me.userId, entityType: "idea", entityId: ideaId, action: "idea.deleted", before: { title: idea.title } });
    revalidatePath("/ideas");
  });
}
