import "server-only";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { db, schema as s } from "@/server/db";
import { scopeProjects } from "@/modules/projects/server/queries";
import type { CurrentMember } from "@/server/session";

export type ResultStatus = "untested" | "passed" | "failed" | "blocked";
export const RESULT_STATUS: Record<ResultStatus, { label: string; tone: "muted" | "success" | "critical" | "warning" }> = {
  untested: { label: "Untested", tone: "muted" },
  passed: { label: "Passed", tone: "success" },
  failed: { label: "Failed", tone: "critical" },
  blocked: { label: "Blocked", tone: "warning" },
};

/** Cases a member may see: workspace-wide ones plus those in projects they can view. */
function caseScope(me: CurrentMember) {
  const sc = scopeProjects(me);
  return and(eq(s.testCase.workspaceId, me.workspaceId), sc ? sql`(${s.testCase.projectId} is null or ${sc})` : undefined);
}

export async function listCases(me: CurrentMember, projectId?: string | null) {
  const rows = await db
    .select({ id: s.testCase.id, suite: s.testCase.suite, title: s.testCase.title, steps: s.testCase.steps, expected: s.testCase.expected, projectId: s.testCase.projectId, projectName: s.project.name })
    .from(s.testCase)
    .leftJoin(s.project, eq(s.project.id, s.testCase.projectId))
    .where(and(caseScope(me), projectId ? eq(s.testCase.projectId, projectId) : undefined))
    .orderBy(asc(s.testCase.suite), asc(s.testCase.createdAt));
  const suites = new Map<string, typeof rows>();
  for (const r of rows) suites.set(r.suite, [...(suites.get(r.suite) ?? []), r]);
  return [...suites].map(([name, cases]) => ({ name, cases }));
}

export async function listRuns(me: CurrentMember, projectId?: string | null) {
  const sc = scopeProjects(me);
  const runs = await db
    .select({ id: s.testRun.id, name: s.testRun.name, environment: s.testRun.environment, createdAt: s.testRun.createdAt, projectName: s.project.name, by: s.user.name })
    .from(s.testRun)
    .leftJoin(s.project, eq(s.project.id, s.testRun.projectId))
    .leftJoin(s.user, eq(s.user.id, s.testRun.createdBy))
    .where(and(eq(s.testRun.workspaceId, me.workspaceId), projectId ? eq(s.testRun.projectId, projectId) : undefined, sc ? sql`(${s.testRun.projectId} is null or ${sc})` : undefined))
    .orderBy(desc(s.testRun.createdAt))
    .limit(50);
  if (!runs.length) return [];
  const counts = await db
    .select({ runId: s.testResult.runId, status: s.testResult.status, n: sql<number>`count(*)::int` })
    .from(s.testResult)
    .where(inArray(s.testResult.runId, runs.map((r) => r.id)))
    .groupBy(s.testResult.runId, s.testResult.status);
  return runs.map((r) => {
    const c: Record<ResultStatus, number> = { untested: 0, passed: 0, failed: 0, blocked: 0 };
    for (const x of counts) if (x.runId === r.id) c[x.status] = x.n;
    return { ...r, counts: c, total: c.untested + c.passed + c.failed + c.blocked };
  });
}

export async function getRun(me: CurrentMember, id: string) {
  const sc = scopeProjects(me);
  const [run] = await db
    .select({ id: s.testRun.id, name: s.testRun.name, environment: s.testRun.environment, projectId: s.testRun.projectId, projectName: s.project.name, createdAt: s.testRun.createdAt })
    .from(s.testRun)
    .leftJoin(s.project, eq(s.project.id, s.testRun.projectId))
    .where(and(eq(s.testRun.id, id), eq(s.testRun.workspaceId, me.workspaceId), sc ? sql`(${s.testRun.projectId} is null or ${sc})` : undefined));
  if (!run) return null;
  const results = await db
    .select({
      id: s.testResult.id,
      status: s.testResult.status,
      note: s.testResult.note,
      updatedAt: s.testResult.updatedAt,
      testedBy: s.user.name,
      caseId: s.testCase.id,
      suite: s.testCase.suite,
      title: s.testCase.title,
      steps: s.testCase.steps,
      expected: s.testCase.expected,
      bugId: s.bug.id,
      bugNumber: s.bug.number,
      bugStatus: s.bug.status,
    })
    .from(s.testResult)
    .innerJoin(s.testCase, eq(s.testCase.id, s.testResult.caseId))
    .leftJoin(s.user, eq(s.user.id, s.testResult.testedBy))
    .leftJoin(s.bug, eq(s.bug.id, s.testResult.bugId))
    .where(eq(s.testResult.runId, id))
    .orderBy(asc(s.testCase.suite), asc(s.testCase.createdAt));
  return { ...run, results };
}
