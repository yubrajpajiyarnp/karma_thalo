"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Bookmark } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/primitives";
import { saveView } from "../server/actions";

export function FilterBar({
  projectId,
  view,
  people,
  labels,
  savedViews,
}: {
  projectId: string;
  view: "board" | "list" | "table";
  people: { id: string; name: string }[];
  labels: { id: string; name: string }[];
  savedViews: { id: string; name: string; view: string; filters: Record<string, unknown> }[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [pending, start] = useTransition();
  const [q, setQ] = useState(sp.get("q") ?? "");

  const set = (k: string, v: string) => {
    const n = new URLSearchParams(sp);
    if (v) n.set(k, v);
    else n.delete(k);
    n.delete("task");
    router.replace(`${pathname}?${n}`, { scroll: false });
  };
  const filters = Object.fromEntries([...sp.entries()].filter(([k]) => ["assignee", "priority", "q", "label"].includes(k)));

  return (
    <div className="flex flex-wrap items-center gap-2">
      <form
        className="w-full sm:w-auto"
        onSubmit={(e) => {
          e.preventDefault();
          set("q", q);
        }}
      >
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter tasks…" aria-label="Filter tasks" className="h-9 w-full sm:w-48" />
      </form>
      <Select aria-label="Assignee" className="h-9 w-auto min-w-0 flex-1 text-sm sm:flex-none" value={sp.get("assignee") ?? ""} onChange={(e) => set("assignee", e.target.value)}>
        <option value="">Anyone</option>
        <option value="me">Me</option>
        {people.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </Select>
      <Select aria-label="Priority" className="h-9 w-auto min-w-0 flex-1 text-sm sm:flex-none" value={sp.get("priority") ?? ""} onChange={(e) => set("priority", e.target.value)}>
        <option value="">Any priority</option>
        <option value="high">High</option>
        <option value="medium">Medium</option>
        <option value="low">Low</option>
      </Select>
      {labels.length > 0 && (
        <Select aria-label="Label" className="h-9 w-auto min-w-0 flex-1 text-sm sm:flex-none" value={sp.get("label") ?? ""} onChange={(e) => set("label", e.target.value)}>
          <option value="">Any label</option>
          {labels.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </Select>
      )}
      {Object.keys(filters).length > 0 && (
        <Button
          size="sm"
          variant="secondary"
          disabled={pending}
          onClick={() => {
            const name = prompt("Name this view");
            if (name) start(async () => void (await saveView({ projectId, name, view, filters: filters as Record<string, string> })));
          }}
        >
          <Bookmark /> Save view
        </Button>
      )}
      {savedViews.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="label-mono text-muted">Saved:</span>
          {savedViews.map((v) => (
            <Link key={v.id} href={`/projects/${projectId}/${v.view}?${new URLSearchParams(v.filters as Record<string, string>)}`} className="rounded-full border-[1.5px] border-outline px-2.5 py-0.5 text-xs font-semibold hover:bg-tint">
              {v.name}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
