"use server";
import { and, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { run, UserError } from "@/server/action";
import { logActivity } from "@/server/activity";
import { db, schema as s } from "@/server/db";
import { can, ForbiddenError } from "@/server/rbac/can";
import { requirePermission, type CurrentMember } from "@/server/session";

function touch() {
  revalidatePath("/qa", "layout");
}

async function checkProject(me: CurrentMember, projectId: string | null | undefined) {
  if (!projectId) return null;
  const [p] = await db.select({ id: s.project.id }).from(s.project).where(and(eq(s.project.id, projectId), eq(s.project.workspaceId, me.workspaceId)));
  if (!p || !can(me, "project:view", { workspaceId: me.workspaceId, projectId })) throw new ForbiddenError("project:view");
  return p.id;
}

const CaseInput = z.object({
  title: z.string().trim().min(3, "Give the test case a title.").max(200),
  suite: z.string().trim().max(80).optional().transform((v) => v || "General"),
  steps: z.string().max(5000).default(""),
  expected: z.string().max(2000).default(""),
  projectId: z.string().nullable().optional(),
});

export async function saveTestCase(input: z.input<typeof CaseInput> & { id?: string }) {
  return run(async () => {
    const me = await requirePermission("test:manage");
    const c = CaseInput.parse(input);
    const projectId = await checkProject(me, c.projectId);
    if (input.id) {
      const r = await db
        .update(s.testCase)
        .set({ title: c.title, suite: c.suite, steps: c.steps, expected: c.expected, projectId })
        .where(and(eq(s.testCase.id, input.id), eq(s.testCase.workspaceId, me.workspaceId)))
        .returning({ id: s.testCase.id });
      if (!r.length) throw new UserError("That test case no longer exists.");
    } else {
      const [row] = await db.insert(s.testCase).values({ workspaceId: me.workspaceId, title: c.title, suite: c.suite, steps: c.steps, expected: c.expected, projectId }).returning({ id: s.testCase.id });
      await logActivity({ workspaceId: me.workspaceId, actorId: me.userId, entityType: "test_case", entityId: row!.id, action: "created", after: { title: c.title } });
    }
    touch();
  });
}

export async function deleteTestCase(id: string) {
  return run(async () => {
    const me = await requirePermission("test:manage");
    await db.delete(s.testCase).where(and(eq(s.testCase.id, id), eq(s.testCase.workspaceId, me.workspaceId)));
    touch();
  });
}

const RunInput = z.object({
  name: z.string().trim().min(2, "Name the run, e.g. “Release 2.4 regression”.").max(120),
  environment: z.string().trim().max(200).optional(),
  projectId: z.string().nullable().optional(),
  suite: z.string().optional(),
});

/** Start a run with one untested result per matching case. */
export async function createTestRun(input: z.input<typeof RunInput>) {
  return run(async () => {
    const me = await requirePermission("test:manage");
    const r = RunInput.parse(input);
    const projectId = await checkProject(me, r.projectId);
    const cases = await db
      .select({ id: s.testCase.id })
      .from(s.testCase)
      .where(
        and(
          eq(s.testCase.workspaceId, me.workspaceId),
          projectId ? sql`(${s.testCase.projectId} = ${projectId} or ${s.testCase.projectId} is null)` : undefined,
          r.suite ? eq(s.testCase.suite, r.suite) : undefined,
        ),
      );
    if (!cases.length) throw new UserError("There are no test cases to run yet. Add some first.");
    const id = await db.transaction(async (tx) => {
      const [row] = await tx.insert(s.testRun).values({ workspaceId: me.workspaceId, name: r.name, environment: r.environment || null, projectId, createdBy: me.userId }).returning({ id: s.testRun.id });
      await tx.insert(s.testResult).values(cases.map((c) => ({ workspaceId: me.workspaceId, runId: row!.id, caseId: c.id })));
      await logActivity({ workspaceId: me.workspaceId, actorId: me.userId, entityType: "test_run", entityId: row!.id, action: "created", after: { name: r.name, cases: cases.length } }, tx);
      return row!.id;
    });
    touch();
    return { id };
  });
}

async function ownResult(me: CurrentMember, resultId: string) {
  const [r] = await db.select({ id: s.testResult.id, runId: s.testResult.runId }).from(s.testResult).where(and(eq(s.testResult.id, resultId), eq(s.testResult.workspaceId, me.workspaceId)));
  if (!r) throw new UserError("That result no longer exists.");
  return r;
}

export async function setTestResult(resultId: string, status: "untested" | "passed" | "failed" | "blocked", note?: string | null) {
  return run(async () => {
    const me = await requirePermission("test:manage");
    z.enum(["untested", "passed", "failed", "blocked"]).parse(status);
    const r = await ownResult(me, resultId);
    await db
      .update(s.testResult)
      .set({ status, ...(note !== undefined ? { note: note?.slice(0, 2000) || null } : {}), testedBy: status === "untested" ? null : me.userId })
      .where(eq(s.testResult.id, r.id));
    revalidatePath(`/qa/runs/${r.runId}`);
    touch();
  });
}

/** Link the bug filed from a failing result. The bug itself is created by createBug. */
export async function linkResultBug(resultId: string, bugId: string) {
  return run(async () => {
    const me = await requirePermission("test:manage");
    const r = await ownResult(me, resultId);
    const [b] = await db.select({ id: s.bug.id }).from(s.bug).where(and(eq(s.bug.id, bugId), eq(s.bug.workspaceId, me.workspaceId)));
    if (!b) throw new UserError("Bug not found.");
    await db.update(s.testResult).set({ bugId: b.id, status: "failed", testedBy: me.userId }).where(eq(s.testResult.id, r.id));
    revalidatePath(`/qa/runs/${r.runId}`);
    touch();
  });
}
