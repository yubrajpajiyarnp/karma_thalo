import { toCsv } from "@/lib/csv";
import { getReports, RANGES, type Range } from "@/modules/reports/server/queries";
import { logActivity } from "@/server/activity";
import { can } from "@/server/rbac/can";
import { getCurrentMember } from "@/server/session";

const day = (d: Date) => d.toISOString().slice(0, 10);

/** CSV for one report section, e.g. /api/reports/export?report=workload&weeks=8. Logged to the audit trail. */
export async function GET(req: Request) {
  const me = await getCurrentMember();
  if (!can(me, "report:view")) return new Response("Forbidden", { status: 403 });
  const u = new URL(req.url).searchParams;
  const weeks = (RANGES as readonly number[]).includes(Number(u.get("weeks"))) ? (Number(u.get("weeks")) as Range) : 8;
  const report = u.get("report") ?? "";
  const r = await getReports(me, weeks, u.get("project"));
  let rows: (string | number | null | Date)[][] | null = null;
  switch (report) {
    case "throughput":
      rows = [["Week of", "Tasks finished", "Median cycle days"], ...r.weeks.map((w, i) => [day(w), r.throughput[i]!, r.cycleDays[i] ?? null])];
      break;
    case "workload":
      rows = [["Person", "Open tasks", "Overdue", `Finished (${weeks} weeks)`], ...r.workload.map((p) => [p.name, p.open, p.overdue, p.finished])];
      break;
    case "time":
      rows = [["Client", "Project", "Hours"], ...r.timeRows.map((t) => [t.client, t.project, Math.round((t.minutes / 60) * 100) / 100])];
      break;
    case "value":
      if (r.valueByState) rows = [["State", "Projects", `Value (${r.currency})`], ...r.valueByState.map((v) => [v.state, v.projects, v.cents / 100])];
      break;
    case "leads":
      if (r.leadPipeline) rows = [["Status", "Leads"], ...r.leadPipeline.map((l) => [l.status, l.n])];
      break;
    case "bugs":
      if (r.bugsBySeverity) rows = [["Week of", ...r.bugsBySeverity.map((b) => b.severity)], ...r.weeks.map((w, i) => [day(w), ...r.bugsBySeverity!.map((b) => b.weeks[i]!)])];
      break;
    case "incidents":
      rows = [["Week of", "Emergencies raised"], ...r.weeks.map((w, i) => [day(w), r.incidentStats.weeks[i]!])];
      break;
  }
  if (!rows) return new Response("Unknown report", { status: 404 });
  await logActivity({ workspaceId: me.workspaceId, actorId: me.userId, entityType: "export", entityId: report, action: "export.report_csv", after: { report, weeks, rows: rows.length - 1 } });
  return new Response(toCsv(rows), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${report}-${day(new Date())}.csv"` },
  });
}
