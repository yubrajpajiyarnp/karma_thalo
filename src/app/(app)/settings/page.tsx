import type { Metadata } from "next";
import Link from "next/link";
import { Bell, Palette, ScrollText, UserCircle, UserPlus, Workflow } from "lucide-react";
import { and, eq, isNull } from "drizzle-orm";
import { Card, CardTitle, PageTitle } from "@/components/ui/primitives";
import { CurrencySetting } from "@/modules/settings/components/currency-setting";
import { db, schema as s } from "@/server/db";
import { can } from "@/server/rbac/can";
import { getCurrentMember } from "@/server/session";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const me = await getCurrentMember();
  const items = [
    { href: "/settings/profile", label: "Your profile", text: "Photo, time zone, working hours, emergency phone.", icon: UserCircle, show: true },
    { href: "/settings/notifications", label: "Notifications", text: "Email, push, digests and do-not-disturb.", icon: Bell, show: true },
    { href: "/settings/people", label: "Invite people", text: "Single or CSV invites, pending links.", icon: UserPlus, show: can(me, "people:invite") },
    { href: "/settings/automations", label: "Automations", text: "When → if → then rules.", icon: Workflow, show: can(me, "workspace:manage") },
    { href: "/settings/audit", label: "Audit log", text: "Role changes, exports, emergencies, admin actions.", icon: ScrollText, show: can(me, "audit:view") },
    { href: "/design", label: "Design system", text: "Aayatra theme components in light and dark.", icon: Palette, show: true },
  ].filter((i) => i.show);
  const manage = can(me, "workspace:manage");
  const projectCurrencies = manage
    ? (await db.select({ c: s.project.currency }).from(s.project).where(and(eq(s.project.workspaceId, me.workspaceId), isNull(s.project.deletedAt)))).map((r) => r.c)
    : [];
  return (
    <div className="flex flex-col gap-6">
      <PageTitle>Settings</PageTitle>
      <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
        {items.map((i) => (
          <li key={i.href}>
            <Link href={i.href} className="card flex h-full gap-4 p-5 transition-transform hover:-translate-y-0.5">
              <i.icon className="size-6 shrink-0 text-accent" aria-hidden />
              <span>
                <span className="block font-display text-lg font-bold">{i.label}</span>
                <span className="block text-sm text-muted">{i.text}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {manage && (
        <Card className="max-w-xl">
          <CardTitle>Money</CardTitle>
          <CurrencySetting current={me.currency} projectCurrencies={projectCurrencies} />
        </Card>
      )}
    </div>
  );
}
