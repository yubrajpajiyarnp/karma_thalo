import type { Metadata } from "next";
import { Card, CardTitle, Empty, PageTitle } from "@/components/ui/primitives";
import { InviteForm } from "@/modules/people/components/invite-form";
import { ResendInviteButton } from "@/modules/people/components/resend-invite-button";
import { RevokeInviteButton } from "@/modules/people/components/revoke-invite-button";
import { TeamsCard } from "@/modules/people/components/teams-card";
import { listPendingInvites, listRolesAndTeams, listTeamsWithMembers } from "@/modules/people/server/queries";
import { can } from "@/server/rbac/can";
import { requirePagePermission } from "@/server/session";

export const metadata: Metadata = { title: "Invite people" };

const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });

export default async function InvitePeoplePage() {
  const me = await requirePagePermission("people:invite");
  const manage = can(me, "people:manage");
  const [{ roles, teams }, invites, teamList] = await Promise.all([
    listRolesAndTeams(me.workspaceId),
    listPendingInvites(me.workspaceId),
    manage ? listTeamsWithMembers(me.workspaceId) : null,
  ]);
  return (
    <div className="flex flex-col gap-6">
      <PageTitle eyebrow="Settings">Invite people</PageTitle>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[3fr_2fr]">
        <Card>
          <CardTitle>New teammates</CardTitle>
          <p className="mb-4 text-sm text-muted">They get an email with a link. They set their name, photo, time zone and emergency phone, and they&apos;re in.</p>
          <InviteForm roles={roles.filter((r) => me.roleKey === "owner" || r.key !== "owner")} teams={teams} />
        </Card>
        <Card>
          <CardTitle>Pending invites</CardTitle>
          {invites.length === 0 ? (
            <Empty>No pending invites.</Empty>
          ) : (
            <ul className="divide-y divide-line">
              {invites.map((i) => (
                <li key={i.id} className="flex items-center gap-3 py-2.5 text-sm" data-testid="pending-invite">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{i.email}</p>
                    <p className="font-mono text-[11px] text-muted uppercase">
                      {i.roleName} · expires {dateFmt.format(i.expiresAt)}
                    </p>
                  </div>
                  <ResendInviteButton id={i.id} email={i.email} />
                  <RevokeInviteButton id={i.id} />
                </li>
              ))}
            </ul>
          )}
        </Card>
        {teamList && (
          <Card className="lg:col-span-2">
            <CardTitle>Teams</CardTitle>
            <TeamsCard teams={teamList.teams} people={teamList.people} />
          </Card>
        )}
      </div>
    </div>
  );
}
