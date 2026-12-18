"use client";
import { useState, useTransition } from "react";
import { Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormMessage, Input, Label, Select, Textarea } from "@/components/ui/primitives";
import { inviteMembers } from "../server/actions";

type Opt = { id: string; name: string; key?: string };

export function InviteForm({ roles, teams }: { roles: Opt[]; teams: Opt[] }) {
  const [mode, setMode] = useState<"single" | "csv">("single");
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [links, setLinks] = useState<{ email: string; url: string }[]>([]);
  const defaultRole = roles.find((r) => r.key === "member")?.id ?? roles[0]?.id;

  function submit(rows: Parameters<typeof inviteMembers>[0]) {
    setError(null);
    start(async () => {
      const res = await inviteMembers(rows);
      if (!res.ok) return setError(res.error);
      setLinks(res.data ?? []);
    });
  }

  function onSingle(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    submit([{ email: String(f.get("email")), roleId: String(f.get("roleId")), teamId: String(f.get("teamId") || "") || null, startDate: String(f.get("startDate") || "") || null }]);
  }

  function onCsv(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const text = String(new FormData(e.currentTarget).get("csv") ?? "");
    const byName = (list: Opt[], v?: string) => list.find((o) => o.name.toLowerCase() === v?.trim().toLowerCase() || o.key === v?.trim().toLowerCase());
    const rows = [];
    for (const [i, line] of text.split(/\r?\n/).entries()) {
      if (!line.trim() || /^email\s*,/i.test(line)) continue;
      const [email, role, team, startDate] = line.split(",").map((x) => x.trim());
      const r = role ? byName(roles, role) : roles.find((x) => x.id === defaultRole);
      if (!r) return setError(`Line ${i + 1}: unknown role "${role}". Use one of: ${roles.map((x) => x.name).join(", ")}.`);
      rows.push({ email: email!, roleId: r.id, teamId: team ? (byName(teams, team)?.id ?? null) : null, startDate: startDate || null });
    }
    if (!rows.length) return setError("Paste at least one line: email, role, team, start date.");
    submit(rows);
  }

  return (
    <div className="flex flex-col gap-4">
      <div role="tablist" className="inline-flex w-fit rounded-[var(--radius-control)] border-2 border-outline p-1">
        {(["single", "csv"] as const).map((m) => (
          <button
            key={m}
            role="tab"
            aria-selected={mode === m}
            onClick={() => setMode(m)}
            className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${mode === m ? "bg-marigold text-on-marigold" : ""}`}
          >
            {m === "single" ? "One person" : "Many (CSV)"}
          </button>
        ))}
      </div>

      {mode === "single" ? (
        <form onSubmit={onSingle} className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Label htmlFor="inv-email">Email</Label>
            <Input id="inv-email" name="email" type="email" required placeholder="name@studio.com" />
          </div>
          <div>
            <Label htmlFor="inv-role">Role</Label>
            <Select id="inv-role" name="roleId" defaultValue={defaultRole}>
              {roles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="inv-team">Team</Label>
            <Select id="inv-team" name="teamId" defaultValue="">
              <option value="">No team</option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="inv-start">Start date</Label>
            <Input id="inv-start" name="startDate" type="date" />
          </div>
          <div className="flex items-end">
            <Button type="submit" disabled={pending} className="w-full">
              {pending ? "Sending…" : "Send invite"}
            </Button>
          </div>
        </form>
      ) : (
        <form onSubmit={onCsv} className="flex flex-col gap-3">
          <Label htmlFor="inv-csv">One person per line: email, role, team, start date</Label>
          <Textarea id="inv-csv" name="csv" rows={6} placeholder={"asha@studio.com, Member, Design, 2027-01-05\nben@studio.com, QA / Tester, Engineering"} className="font-mono" />
          <Button type="submit" disabled={pending} className="w-fit">
            {pending ? "Sending…" : "Send invites"}
          </Button>
        </form>
      )}

      <FormMessage error={error} />
      {links.length > 0 && (
        <div className="rounded-xl border-2 border-success bg-success-bg p-3 text-sm text-success">
          <p className="mb-2 font-semibold">Sent {links.length} invite{links.length > 1 ? "s" : ""}. Links (valid 7 days):</p>
          <ul className="flex flex-col gap-1">
            {links.map((l) => (
              <li key={l.url} className="flex items-center gap-2">
                <span className="truncate font-mono text-xs">{l.email}</span>
                <button type="button" className="inline-flex items-center gap-1 text-xs font-semibold underline" onClick={() => navigator.clipboard.writeText(l.url)}>
                  <Copy className="size-3" /> Copy link
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
