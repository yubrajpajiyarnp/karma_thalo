import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Chip } from "@/components/ui/chip";
import { Card, PageTitle } from "@/components/ui/primitives";
import { getCalendarFilters } from "@/modules/calendar/server/queries";
import { RunResults } from "@/modules/qa/components/run-results";
import { getRun } from "@/modules/qa/server/queries";
import { can } from "@/server/rbac/can";
import { requirePagePermission } from "@/server/session";

export const metadata: Metadata = { title: "Test run" };

export default async function RunPage({ params }: PageProps<"/qa/runs/[id]">) {
  const me = await requirePagePermission("bug:view");
  const { id } = await params;
  const [run, { projects, people }] = await Promise.all([getRun(me, id), getCalendarFilters(me)]);
  if (!run) notFound();
  const c = { untested: 0, passed: 0, failed: 0, blocked: 0 };
  for (const r of run.results) c[r.status]++;

  return (
    <div className="flex flex-col gap-6">
      <Link href="/qa" className="inline-flex items-center gap-1 text-sm font-semibold text-muted hover:text-text">
        <ArrowLeft className="size-4" /> QA & Testing
      </Link>
      <div>
        <PageTitle eyebrow={[run.projectName, run.environment].filter(Boolean).join(" · ") || "Test run"}>{run.name}</PageTitle>
        <div className="mt-3 flex flex-wrap gap-2" aria-live="polite">
          <Chip tone="success">{c.passed} passed</Chip>
          <Chip tone="critical">{c.failed} failed</Chip>
          <Chip tone="warning">{c.blocked} blocked</Chip>
          <Chip tone="muted">{c.untested} untested</Chip>
        </div>
      </div>
      <Card>
        <RunResults
          results={run.results}
          canManage={can(me, "test:manage")}
          canReport={can(me, "bug:create")}
          run={{ name: run.name, environment: run.environment, projectId: run.projectId }}
          projects={projects}
          people={people.map((p) => ({ id: p.id, name: p.name }))}
        />
      </Card>
    </div>
  );
}
