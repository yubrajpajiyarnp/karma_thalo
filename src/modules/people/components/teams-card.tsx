"use client";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { FormMessage, Input, Select } from "@/components/ui/primitives";
import { createTeam, deleteTeam, setTeamMember } from "../server/actions";

type Person = { id: string; name: string };
type Team = { id: string; name: string; members: Person[] };

/** Create teams, then add or remove people. Kept to one compact list so it works on a phone. */
export function TeamsCard({ teams, people }: { teams: Team[]; people: Person[] }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");

  function act(fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) {
    setError(null);
    start(async () => {
      const r = await fn();
      if (!r.ok) setError(r.error ?? "Something went wrong.");
      else after?.();
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          act(
            () => createTeam(name),
            () => setName(""),
          );
        }}
      >
        <Input aria-label="New team name" placeholder="e.g. Design, Mobile, QA" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} className="min-w-0 flex-1" />
        <Button type="submit" disabled={pending || !name.trim()}>
          Add team
        </Button>
      </form>
      <FormMessage error={error} />
      {teams.length === 0 ? (
        <p className="text-sm text-muted">No teams yet. Add one above, then pick who&apos;s in it.</p>
      ) : (
        <ul className="divide-y divide-line">
          {teams.map((t) => {
            const outside = people.filter((p) => !t.members.some((m) => m.id === p.id));
            return (
              <li key={t.id} className="flex flex-col gap-2 py-3" data-testid="team-row">
                <div className="flex items-center gap-2">
                  <p className="min-w-0 flex-1 truncate font-medium">
                    {t.name} <span className="font-mono text-[11px] text-muted">· {t.members.length}</span>
                  </p>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={pending}
                    onClick={() => {
                      if (confirm(`Delete the team “${t.name}”? People stay in the workspace.`)) act(() => deleteTeam(t.id));
                    }}
                  >
                    Delete
                  </Button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {t.members.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      disabled={pending}
                      onClick={() => act(() => setTeamMember(t.id, m.id, false))}
                      className="rounded-full border border-line bg-surface px-2.5 py-1 text-xs hover:border-critical hover:text-critical-text"
                      aria-label={`Remove ${m.name} from ${t.name}`}
                      title="Remove from team"
                    >
                      {m.name} ×
                    </button>
                  ))}
                  {outside.length > 0 && (
                    <Select
                      aria-label={`Add someone to ${t.name}`}
                      value=""
                      disabled={pending}
                      onChange={(e) => e.target.value && act(() => setTeamMember(t.id, e.target.value, true))}
                      className="h-8 w-auto py-0 text-xs"
                    >
                      <option value="">+ Add person</option>
                      {outside.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </Select>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
