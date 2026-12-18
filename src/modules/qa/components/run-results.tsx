"use client";
import { useOptimistic, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Ban, Bug, Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { FormMessage, Textarea } from "@/components/ui/primitives";
import { stepLines } from "@/lib/format";
import { cn } from "@/lib/utils";
import { BugForm } from "@/modules/bugs/components/report-bug-dialog";
import { linkResultBug, setTestResult } from "../server/actions";

type Status = "untested" | "passed" | "failed" | "blocked";
export type ResultRow = {
  id: string;
  status: Status;
  note: string | null;
  testedBy: string | null;
  suite: string;
  title: string;
  steps: string;
  expected: string;
  bugId: string | null;
  bugNumber: number | null;
};

const TONE: Record<Status, { label: string; tone: "muted" | "success" | "critical" | "warning" }> = {
  untested: { label: "Untested", tone: "muted" },
  passed: { label: "Passed", tone: "success" },
  failed: { label: "Failed", tone: "critical" },
  blocked: { label: "Blocked", tone: "warning" },
};

export function RunResults({
  results,
  canManage,
  canReport,
  run,
  projects,
  people,
}: {
  results: ResultRow[];
  canManage: boolean;
  canReport: boolean;
  run: { name: string; environment: string | null; projectId: string | null };
  projects: { id: string; name: string }[];
  people: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [rows, setOptimistic] = useOptimistic(results, (state, u: { id: string; status: Status }) => state.map((r) => (r.id === u.id ? { ...r, status: u.status } : r)));
  const [, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [filing, setFiling] = useState<ResultRow | null>(null);
  const [noteFor, setNoteFor] = useState<string | null>(null);

  function mark(r: ResultRow, status: Status) {
    setError(null);
    start(async () => {
      setOptimistic({ id: r.id, status });
      const res = await setTestResult(r.id, status);
      if (!res.ok) setError(res.error);
      router.refresh();
    });
    if (status === "failed" && !r.bugId && canReport) setFiling(r);
  }

  return (
    <>
      <FormMessage error={error} />
      <ol className="flex flex-col">
        {rows.map((r, i) => {
          const head = r.suite !== rows[i - 1]?.suite;
          return (
            <li key={r.id} className="flex flex-col">
              {head && <h2 className="label-mono mt-4 mb-1 text-muted first:mt-0">{r.suite}</h2>}
              <div data-testid="result" className={cn("flex flex-col gap-2 border-b border-line py-3 sm:flex-row sm:items-start", r.status === "failed" && "bg-critical/5")}>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 font-semibold">
                    {r.title}
                    <Chip tone={TONE[r.status].tone}>{TONE[r.status].label}</Chip>
                    {r.bugId && (
                      <Link href={`/bugs?bug=${r.bugId}`} className="font-mono text-xs font-semibold underline">
                        BUG-{r.bugNumber}
                      </Link>
                    )}
                  </p>
                  {r.steps && (
                    <ol className="mt-1 list-decimal pl-5 text-sm text-muted">
                      {stepLines(r.steps).map((s, i) => (
                        <li key={i}>{s}</li>
                      ))}
                    </ol>
                  )}
                  {r.expected && <p className="mt-1 text-sm"><span className="label-mono text-muted">Expected · </span>{r.expected}</p>}
                  {r.note && noteFor !== r.id && <p className="mt-1 rounded-md bg-tint px-2 py-1 text-sm">{r.note}</p>}
                  {noteFor === r.id && (
                    <form
                      className="mt-2 flex flex-col gap-2"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const note = String(new FormData(e.currentTarget).get("note") ?? "");
                        start(async () => {
                          const res = await setTestResult(r.id, r.status, note);
                          if (!res.ok) setError(res.error);
                          setNoteFor(null);
                          router.refresh();
                        });
                      }}
                    >
                      <Textarea name="note" aria-label="Note" rows={2} defaultValue={r.note ?? ""} autoFocus />
                      <div className="flex gap-2">
                        <Button size="sm" type="submit">Save note</Button>
                        <Button size="sm" variant="ghost" type="button" onClick={() => setNoteFor(null)}>Cancel</Button>
                      </div>
                    </form>
                  )}
                  {r.testedBy && <p className="mt-1 text-xs text-muted">Marked by {r.testedBy}</p>}
                </div>
                {canManage && (
                  <div className="flex shrink-0 flex-wrap gap-1.5" role="group" aria-label={`Result for ${r.title}`}>
                    <Button size="sm" variant={r.status === "passed" ? "primary" : "secondary"} aria-pressed={r.status === "passed"} onClick={() => mark(r, "passed")}>
                      <Check /> Pass
                    </Button>
                    <Button size="sm" variant={r.status === "failed" ? "critical" : "secondary"} aria-pressed={r.status === "failed"} onClick={() => mark(r, "failed")}>
                      <X /> Fail
                    </Button>
                    <Button size="sm" variant={r.status === "blocked" ? "marigold" : "secondary"} aria-pressed={r.status === "blocked"} onClick={() => mark(r, "blocked")}>
                      <Ban /> Blocked
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setNoteFor(r.id)}>
                      Note
                    </Button>
                    {r.status === "failed" && !r.bugId && canReport && (
                      <Button size="sm" variant="ghost" onClick={() => setFiling(r)}>
                        <Bug /> File bug
                      </Button>
                    )}
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      <Dialog open={!!filing} onOpenChange={(o) => !o && setFiling(null)}>
        {filing && (
          <DialogContent title="File a bug for this failure" description="We've filled it in from the test case. Add what actually happened." className="max-w-2xl">
            <BugForm
              projects={projects}
              people={people}
              submitLabel="File bug"
              prefill={{
                title: `${filing.title}: fails`,
                steps: filing.steps,
                expected: filing.expected,
                actual: filing.note ?? "",
                environment: run.environment ?? "",
                projectId: run.projectId,
                severity: "high",
              }}
              onCreated={(b) => {
                const id = filing.id;
                setFiling(null);
                start(async () => {
                  const res = await linkResultBug(id, b.id);
                  if (!res.ok) setError(res.error);
                  router.refresh();
                });
              }}
            />
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}
