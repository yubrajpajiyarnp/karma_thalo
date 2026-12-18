import type { Metadata } from "next";
import Link from "next/link";
import { and, asc, desc, eq, lt, sql } from "drizzle-orm";
import { Avatar } from "@/components/ui/avatar";
import { Card, Empty, PageTitle } from "@/components/ui/primitives";
import { humanize } from "@/lib/catalog";
import { fmt } from "@/lib/format";
import { db, schema as s } from "@/server/db";
import { requirePagePermission } from "@/server/session";

export const metadata: Metadata = { title: "Audit log" };
const PAGE = 50;

/** One short line from the before/after JSON, never the whole blob. */
function summary(before: unknown, after: unknown) {
  const pick = (v: unknown) =>
    v && typeof v === "object"
      ? Object.entries(v as Record<string, unknown>)
          .filter(([, x]) => x !== null && typeof x !== "object")
          .slice(0, 3)
          .map(([k, x]) => `${humanize(k)}: ${String(x).slice(0, 60)}`)
          .join(" · ")
      : "";
  const a = pick(before);
  const b = pick(after);
  return a && b ? `${a} → ${b}` : a || b;
}

export default async function AuditPage({ searchParams }: PageProps<"/settings/audit">) {
  const me = await requirePagePermission("audit:view");
  const sp = await searchParams;
  const str = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const type = str("type");
  const actor = str("actor");
  const before = str("before");
  const a = s.activityLog;
  const where = and(eq(a.workspaceId, me.workspaceId), type ? eq(a.entityType, type) : undefined, actor ? eq(a.actorId, actor) : undefined, before ? lt(a.createdAt, new Date(before)) : undefined);
  const [rows, types, actors] = await Promise.all([
    db
      .select({ id: a.id, entityType: a.entityType, entityId: a.entityId, action: a.action, before: a.before, after: a.after, createdAt: a.createdAt, name: s.user.name, image: s.user.image })
      .from(a)
      .leftJoin(s.user, eq(s.user.id, a.actorId))
      .where(where)
      .orderBy(desc(a.createdAt))
      .limit(PAGE + 1),
    db.selectDistinct({ t: a.entityType }).from(a).where(eq(a.workspaceId, me.workspaceId)).orderBy(asc(a.entityType)),
    db
      .select({ id: s.user.id, name: s.user.name, n: sql<number>`count(*)::int` })
      .from(a)
      .innerJoin(s.user, eq(s.user.id, a.actorId))
      .where(eq(a.workspaceId, me.workspaceId))
      .groupBy(s.user.id, s.user.name)
      .orderBy(asc(s.user.name)),
  ]);
  const more = rows.length > PAGE;
  const list = rows.slice(0, PAGE);
  const q = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    const merged = { type, actor, ...patch };
    for (const [k, v] of Object.entries(merged)) if (v) p.set(k, v);
    return `/settings/audit${p.size ? `?${p}` : ""}`;
  };

  return (
    <div className="flex flex-col gap-6">
      <PageTitle eyebrow="Settings">Audit log</PageTitle>
      <p className="-mt-4 max-w-2xl text-muted">Who changed what, and when. Role changes, exports, emergencies, automations and every edit to work items. Entries can&apos;t be edited or deleted.</p>
      <form className="flex flex-wrap items-end gap-2" action="/settings/audit">
        <label className="flex flex-col gap-1 text-xs font-semibold">
          What
          <select name="type" defaultValue={type ?? ""} className="h-9 rounded-[var(--radius-control)] border-2 border-outline bg-surface px-2 text-sm">
            <option value="">Everything</option>
            {types.map((t) => (
              <option key={t.t} value={t.t}>
                {humanize(t.t)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold">
          Who
          <select name="actor" defaultValue={actor ?? ""} className="h-9 rounded-[var(--radius-control)] border-2 border-outline bg-surface px-2 text-sm">
            <option value="">Anyone</option>
            {actors.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} ({u.n})
              </option>
            ))}
          </select>
        </label>
        <button className="h-9 rounded-[var(--radius-control)] border-2 border-outline bg-marigold text-on-marigold px-4 text-sm font-semibold">Filter</button>
        {(type || actor) && (
          <Link href="/settings/audit" className="h-9 px-2 text-sm leading-9 font-semibold underline">
            Clear
          </Link>
        )}
      </form>
      <Card className="p-4">
        {list.length === 0 ? (
          <Empty>Nothing logged for this filter.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr className="label-mono text-left text-muted">
                  {["When", "Who", "What", "Item", "Details"].map((h) => (
                    <th key={h} scope="col" className="border-b-2 border-outline px-2 py-2">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {list.map((r) => (
                  <tr key={r.id}>
                    <td className="border-b border-line px-2 py-2 font-mono text-xs whitespace-nowrap">{fmt.dayTime.format(r.createdAt)}</td>
                    <td className="border-b border-line px-2 py-2">
                      {r.name ? (
                        <span className="flex items-center gap-2">
                          <Avatar name={r.name} src={r.image} size="xs" /> {r.name}
                        </span>
                      ) : (
                        <span className="text-muted">System</span>
                      )}
                    </td>
                    <td className="border-b border-line px-2 py-2 font-semibold">{humanize(r.action.replace(/^[a-z_]+\./, ""))}</td>
                    <td className="border-b border-line px-2 py-2 text-xs">
                      {humanize(r.entityType)} <span className="font-mono text-muted">{r.entityId.slice(0, 8)}</span>
                    </td>
                    <td className="max-w-[360px] truncate border-b border-line px-2 py-2 text-xs text-muted" title={summary(r.before, r.after)}>
                      {summary(r.before, r.after)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {more && (
          <div className="mt-3 flex justify-end">
            <Link href={q({ before: list.at(-1)!.createdAt.toISOString() })} className="text-sm font-semibold underline">
              Older entries →
            </Link>
          </div>
        )}
      </Card>
    </div>
  );
}
