"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Label, Select } from "@/components/ui/primitives";
import { LAYERS, type LayerKey } from "../range";

export function CalendarFilters({
  layers,
  teams,
  projects,
  teamId,
  projectId,
  canSeeLeads,
}: {
  layers: LayerKey[];
  teams: { id: string; name: string }[];
  projects: { id: string; name: string }[];
  teamId: string | null;
  projectId: string | null;
  canSeeLeads: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();

  function set(key: string, value: string | null) {
    const q = new URLSearchParams(sp);
    if (value) q.set(key, value);
    else q.delete(key);
    router.replace(`${pathname}?${q}`, { scroll: false });
  }

  return (
    <div className="flex flex-col gap-5">
      <fieldset>
        <legend className="label-mono mb-2 text-muted">Show on calendar</legend>
        <div className="flex flex-col gap-1.5">
          {LAYERS.filter((l) => l.key !== "leads" || canSeeLeads).map((l) => {
            const on = layers.includes(l.key);
            return (
              <label key={l.key} className="flex cursor-pointer items-center gap-2.5 rounded-lg px-1 py-1 text-sm hover:bg-tint">
                <input
                  type="checkbox"
                  className="size-4 accent-[var(--accent)]"
                  checked={on}
                  onChange={() => {
                    const next = on ? layers.filter((x) => x !== l.key) : [...layers, l.key];
                    set("layers", next.length === LAYERS.length ? null : next.join(",") || "none");
                  }}
                />
                <span className={`size-2.5 rounded-full ring-2 ring-outline ${l.dot}`} aria-hidden />
                {l.label}
              </label>
            );
          })}
        </div>
      </fieldset>
      <div>
        <Label htmlFor="cal-team">Team</Label>
        <Select id="cal-team" value={teamId ?? ""} onChange={(e) => set("team", e.target.value || null)}>
          <option value="">Everyone</option>
          {teams.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </Select>
      </div>
      <div>
        <Label htmlFor="cal-project">Project or client</Label>
        <Select id="cal-project" value={projectId ?? ""} onChange={(e) => set("project", e.target.value || null)}>
          <option value="">All projects</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
      </div>
    </div>
  );
}
