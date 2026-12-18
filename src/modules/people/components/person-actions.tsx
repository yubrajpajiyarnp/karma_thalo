"use client";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { FormMessage, Label, Select } from "@/components/ui/primitives";
import { changeRole, deactivateMember, reactivateMember } from "../server/actions";

export function PersonActions({
  person,
  roles,
  people,
  canRole,
  canManage,
}: {
  person: { id: string; name: string; roleId: string; active: boolean };
  roles: { id: string; name: string }[];
  people: { id: string; name: string }[];
  canRole: boolean;
  canManage: boolean;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [heir, setHeir] = useState(people.find((p) => p.id !== person.id)?.id ?? "");

  if (!person.active)
    return canManage ? (
      <Button size="sm" variant="secondary" disabled={pending} onClick={() => start(async () => void (await reactivateMember(person.id)))}>
        Reactivate
      </Button>
    ) : null;

  return (
    <div className="flex flex-wrap items-center gap-2">
      {canRole && (
        <Select
          aria-label={`Role for ${person.name}`}
          className="h-8 w-auto text-xs"
          defaultValue={person.roleId}
          disabled={pending}
          onChange={(e) =>
            start(async () => {
              const r = await changeRole(person.id, e.target.value);
              setError(r.ok ? null : r.error);
            })
          }
        >
          {roles.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </Select>
      )}
      {canManage && (
        <Dialog>
          <DialogTrigger asChild>
            <Button size="sm" variant="ghost">
              Deactivate
            </Button>
          </DialogTrigger>
          <DialogContent title={`Deactivate ${person.name}?`} description="They lose access right away. Their open tasks, bugs, project steps and leads move to the person you pick.">
            <Label htmlFor={`heir-${person.id}`}>Reassign open work to</Label>
            <Select id={`heir-${person.id}`} value={heir} onChange={(e) => setHeir(e.target.value)}>
              {people
                .filter((p) => p.id !== person.id)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
            </Select>
            <div className="mt-4 flex flex-col gap-3">
              <FormMessage error={error} success={done} />
              <Button
                variant="critical"
                disabled={pending || !heir}
                onClick={() =>
                  start(async () => {
                    const r = await deactivateMember(person.id, heir);
                    if (!r.ok) return setError(r.error);
                    setDone(`Done. Moved ${r.data?.tasks} tasks, ${r.data?.bugs} bugs, ${r.data?.stages} steps and ${r.data?.leads} leads.`);
                  })
                }
              >
                Deactivate and reassign
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
      {error && !pending && <span className="text-xs text-critical-text">{error}</span>}
    </div>
  );
}
