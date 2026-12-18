"use client";
import { useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Input, Select } from "@/components/ui/primitives";

export function BugFilters({ projects, groups }: { projects: { id: string; name: string }[]; groups: { value: string; label: string }[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [q, setQ] = useState(sp.get("q") ?? "");

  function set(key: string, value: string | null) {
    const p = new URLSearchParams(sp);
    if (value) p.set(key, value);
    else p.delete(key);
    p.delete("bug");
    router.replace(`${pathname}?${p}`, { scroll: false });
  }

  // Debounced search
  useEffect(() => {
    const t = setTimeout(() => {
      if ((sp.get("q") ?? "") !== q) set("q", q || null);
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only react to typing
  }, [q]);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Input aria-label="Search bugs" placeholder="Search or BUG-142" value={q} onChange={(e) => setQ(e.target.value)} className="h-9 w-56" />
      <Select aria-label="Status" className="h-9 w-auto py-0 text-sm" value={sp.get("status") ?? "active"} onChange={(e) => set("status", e.target.value === "active" ? null : e.target.value)}>
        {groups.map((g) => (
          <option key={g.value} value={g.value}>
            {g.label}
          </option>
        ))}
      </Select>
      <Select aria-label="Project" className="h-9 w-auto py-0 text-sm" value={sp.get("project") ?? ""} onChange={(e) => set("project", e.target.value || null)}>
        <option value="">All projects</option>
        {projects.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </Select>
      <label className="flex items-center gap-1.5 text-sm">
        <input type="checkbox" className="size-4 accent-[var(--accent)]" checked={sp.get("mine") === "1"} onChange={(e) => set("mine", e.target.checked ? "1" : null)} /> Assigned to me
      </label>
    </div>
  );
}
