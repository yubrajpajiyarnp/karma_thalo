import { toCsv } from "@/lib/csv";
import { listBugs, SEVERITIES, STATUS_GROUPS, type Severity, type StatusGroup } from "@/modules/bugs/server/queries";
import { logActivity } from "@/server/activity";
import { can } from "@/server/rbac/can";
import { getCurrentMember } from "@/server/session";

export async function GET(req: Request) {
  const me = await getCurrentMember();
  if (!can(me, "bug:view")) return new Response("Forbidden", { status: 403 });
  const u = new URL(req.url).searchParams;
  const sev = u.get("severity");
  const st = u.get("status") ?? "active";
  const { bugs } = await listBugs(me, {
    severity: sev && (SEVERITIES as readonly string[]).includes(sev) ? (sev as Severity) : null,
    group: st in STATUS_GROUPS ? (st as StatusGroup) : "active",
    projectId: u.get("project"),
    q: u.get("q"),
    mine: u.get("mine") === "1",
  });
  await logActivity({ workspaceId: me.workspaceId, actorId: me.userId, entityType: "export", entityId: "bugs", action: "export.bugs_csv", after: { rows: bugs.length, severity: sev, status: st } });
  const csv = toCsv([
    ["ID", "Title", "Severity", "Priority", "Status", "Project", "Assignee", "Reporter", "Environment", "Created", "Updated"],
    ...bugs.map((b) => [`BUG-${b.number}`, b.title, b.severity, `P${b.priority}`, b.status, b.projectName, b.assigneeName, b.reporterName, b.environment, b.createdAt, b.updatedAt]),
  ]);
  return new Response(csv, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="bugs-${new Date().toISOString().slice(0, 10)}.csv"` },
  });
}
