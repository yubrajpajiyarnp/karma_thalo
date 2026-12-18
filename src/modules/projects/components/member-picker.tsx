"use client";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Select } from "@/components/ui/primitives";
import { setProjectMember } from "../server/actions";

export function MemberPicker({ projectId, people, memberIds }: { projectId: string; people: { id: string; name: string }[]; memberIds: string[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-wrap gap-2">
      <Select
        aria-label="Add member"
        className="h-9 w-auto text-sm"
        value=""
        disabled={pending}
        onChange={(e) => {
          const v = e.target.value;
          if (v) start(async () => void (await setProjectMember(projectId, v, true), router.refresh()));
        }}
      >
        <option value="">+ Add member</option>
        {people
          .filter((p) => !memberIds.includes(p.id))
          .map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
      </Select>
      <Select
        aria-label="Remove member"
        className="h-9 w-auto text-sm"
        value=""
        disabled={pending}
        onChange={(e) => {
          const v = e.target.value;
          if (v) start(async () => void (await setProjectMember(projectId, v, false), router.refresh()));
        }}
      >
        <option value="">− Remove member</option>
        {people
          .filter((p) => memberIds.includes(p.id))
          .map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
      </Select>
    </div>
  );
}
