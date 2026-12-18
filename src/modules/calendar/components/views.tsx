import Link from "next/link";
import { Avatar } from "@/components/ui/avatar";
import { fmt } from "@/lib/format";
import { cn } from "@/lib/utils";
import { KIND_STYLE, sameDay, type CalEvent, teamLoad } from "../range";

const HOUR_PX = 48;
const FIRST_HOUR = 7;
const LAST_HOUR = 21;
// Lead blocks sit on the yellow warning background in both themes, so they use fixed dark inks (AA on #ffe08a).
const LEAD_TONE: Record<string, string> = { not_satisfied: "font-semibold text-[#a1122f]", satisfied: "font-semibold text-[#0e6b5c]", willing: "" };

function EventBlock({ e, compact, className, style }: { e: CalEvent; compact?: boolean; className?: string; style?: React.CSSProperties }) {
  const body = (
    <>
      <span className={cn("block truncate font-semibold", e.done && "text-muted line-through")}>
        {!e.allDay && <span className="mr-1 font-mono text-[10px] font-medium">{fmt.time.format(e.start)}</span>}
        {e.title}
      </span>
      {!compact && e.meta && <span className={cn("block truncate text-[11px]", e.status && LEAD_TONE[e.status])}>{e.meta}</span>}
    </>
  );
  const cls = cn("block overflow-hidden rounded-lg px-2 py-1 text-xs leading-tight", KIND_STYLE[e.kind], className);
  return e.href ? (
    <Link href={e.href} className={cn(cls, "hover:brightness-95 focus-visible:outline-2")} style={style} title={`${e.title}${e.meta ? ` · ${e.meta}` : ""}`}>
      {body}
    </Link>
  ) : (
    <div className={cls} style={style} title={e.title}>
      {body}
    </div>
  );
}

/** Lanes so overlapping events sit side by side; width is shared only within each overlapping cluster. */
function lanes(events: CalEvent[]) {
  const placed: { e: CalEvent; lane: number; count: number }[] = [];
  let cluster: { e: CalEvent; lane: number; count: number }[] = [];
  let ends: number[] = [];
  let clusterEnd = -Infinity;
  const flush = () => {
    for (const p of cluster) p.count = Math.max(1, ends.length);
    placed.push(...cluster);
    cluster = [];
    ends = [];
  };
  for (const e of events) {
    const visualEnd = Math.max(e.end.getTime(), e.start.getTime() + 30 * 60_000);
    if (e.start.getTime() >= clusterEnd) flush();
    let lane = ends.findIndex((end) => end <= e.start.getTime());
    if (lane < 0) lane = ends.length;
    ends[lane] = visualEnd;
    clusterEnd = Math.max(clusterEnd === -Infinity ? 0 : clusterEnd, visualEnd);
    cluster.push({ e, lane, count: 1 });
  }
  flush();
  return placed;
}

export function TimeGrid({ days, events, now }: { days: Date[]; events: CalEvent[]; now: Date }) {
  const hours = Array.from({ length: LAST_HOUR - FIRST_HOUR }, (_, i) => FIRST_HOUR + i);
  const cols = `56px repeat(${days.length}, minmax(0, 1fr))`;
  return (
    <div className="overflow-x-auto">
      <div className="min-w-[640px]">
        <div className="grid border-b-2 border-outline" style={{ gridTemplateColumns: cols }}>
          <div />
          {days.map((d) => (
            <div key={d.toISOString()} className={cn("px-2 py-2 text-center", sameDay(d, now) && "text-accent")}>
              <div className="label-mono">{d.toLocaleDateString("en-GB", { weekday: "short" })}</div>
              <div className="font-display text-xl font-bold">{d.getDate()}</div>
            </div>
          ))}
        </div>
        {/* all-day row */}
        <div className="grid border-b border-line" style={{ gridTemplateColumns: cols }}>
          <div className="label-mono px-1 py-2 text-[10px] text-muted">All day</div>
          {days.map((d) => (
            <div key={d.toISOString()} className="flex min-h-10 flex-col gap-1 border-l border-line p-1">
              {events
                .filter((e) => e.allDay && (sameDay(e.start, d) || (e.start < d && e.end > d)))
                .map((e) => (
                  <EventBlock key={e.key} e={e} compact />
                ))}
            </div>
          ))}
        </div>
        <div className="relative grid" style={{ gridTemplateColumns: cols }}>
          <div>
            {hours.map((h) => (
              <div key={h} className="pr-2 text-right font-mono text-[10px] text-muted" style={{ height: HOUR_PX }}>
                {String(h).padStart(2, "0")}:00
              </div>
            ))}
          </div>
          {days.map((d) => {
            const dayEvents = events.filter((e) => !e.allDay && sameDay(e.start, d)).sort((a, b) => a.start.getTime() - b.start.getTime());
            const placed = lanes(dayEvents);
            const nowTop = ((now.getHours() + now.getMinutes() / 60 - FIRST_HOUR) * HOUR_PX);
            return (
              <div key={d.toISOString()} className="relative border-l border-line" style={{ height: hours.length * HOUR_PX }}>
                {hours.map((h) => (
                  <div key={h} className="border-b border-dashed border-line" style={{ height: HOUR_PX }} />
                ))}
                {sameDay(d, now) && nowTop > 0 && nowTop < hours.length * HOUR_PX && (
                  <div className="pointer-events-none absolute right-0 left-0 z-10 h-0.5 bg-accent" style={{ top: nowTop }} aria-hidden />
                )}
                {placed.map(({ e, lane, count }) => {
                  const startH = Math.max(FIRST_HOUR, e.start.getHours() + e.start.getMinutes() / 60);
                  const endH = Math.min(LAST_HOUR, startH + Math.max(0.5, (e.end.getTime() - e.start.getTime()) / 3_600_000));
                  return (
                    <EventBlock
                      key={e.key}
                      e={e}
                      compact={endH - startH < 0.75}
                      className="absolute shadow-hard-sm"
                      style={{ top: (startH - FIRST_HOUR) * HOUR_PX + 1, height: (endH - startH) * HOUR_PX - 2, left: `calc(${(lane / count) * 100}% + 2px)`, width: `calc(${100 / count}% - 4px)` }}
                    />
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function MonthGrid({ days, events, month, now, dayHref }: { days: Date[]; events: CalEvent[]; month: number; now: Date; dayHref: (d: Date) => string }) {
  return (
    <div className="overflow-x-auto">
      <div className="grid min-w-[640px] grid-cols-7 border-t-2 border-l-2 border-outline">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
          <div key={d} className="label-mono border-r-2 border-b-2 border-outline px-2 py-1.5 text-muted">
            {d}
          </div>
        ))}
        {days.map((d) => {
          const list = events.filter((e) => sameDay(e.start, d) || (e.allDay && e.start < d && e.end > d));
          return (
            <div key={d.toISOString()} className={cn("min-h-28 border-r-2 border-b-2 border-outline p-1.5", d.getMonth() !== month && "bg-ground/60 text-muted")}>
              <Link href={dayHref(d)} className={cn("mb-1 inline-grid size-6 place-items-center rounded-full font-mono text-xs font-semibold", sameDay(d, now) && "bg-accent text-on-accent")}>
                {d.getDate()}
              </Link>
              <div className="flex flex-col gap-1">
                {list.slice(0, 3).map((e) => (
                  <EventBlock key={e.key} e={e} compact />
                ))}
                {list.length > 3 && (
                  <Link href={dayHref(d)} className="px-1 text-[11px] font-semibold text-muted hover:text-text">
                    +{list.length - 3} more
                  </Link>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function AgendaList({ days, events, now }: { days: Date[]; events: CalEvent[]; now: Date }) {
  const withEvents = days.map((d) => ({ d, list: events.filter((e) => sameDay(e.start, d) || (e.allDay && e.start < d && e.end > d)) })).filter((x) => x.list.length);
  if (!withEvents.length) return <p className="py-10 text-center text-muted">Nothing scheduled in these two weeks.</p>;
  return (
    <ol className="divide-y divide-line">
      {withEvents.map(({ d, list }) => (
        <li key={d.toISOString()} className="grid gap-3 py-3 sm:grid-cols-[140px_1fr]">
          <div className={cn("font-display font-bold", sameDay(d, now) && "text-accent")}>
            {d.toLocaleDateString("en-GB", { weekday: "long" })}
            <span className="block font-mono text-xs font-medium text-muted">{fmt.dayYear.format(d)}</span>
          </div>
          <ul className="flex flex-col gap-1.5">
            {list.map((e) => (
              <li key={e.key} className="flex items-start gap-3">
                <span className="w-20 shrink-0 pt-1 font-mono text-xs text-muted">{e.allDay ? "all day" : `${fmt.time.format(e.start)}–${fmt.time.format(e.end)}`}</span>
                <EventBlock e={e} className="flex-1" />
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
  );
}

type Person = { id: string; name: string; image: string | null; roleName: string; workingHours: { start: string; end: string; days: number[] } };

export function TeamGrid({ days, events, people, now }: { days: Date[]; events: CalEvent[]; people: Person[]; now: Date }) {
  const rows = teamLoad(people, days, events);
  const leads = events.filter((e) => e.kind === "lead");
  const cols = `minmax(180px, 220px) repeat(${days.length}, minmax(120px, 1fr))`;
  return (
    <div className="overflow-x-auto">
      <div className="min-w-[820px]">
        <div className="grid border-b-2 border-outline" style={{ gridTemplateColumns: cols }}>
          <div className="label-mono px-3 py-2 text-muted">Person · load</div>
          {days.map((d) => (
            <div key={d.toISOString()} className={cn("label-mono px-2 py-2", sameDay(d, now) ? "text-accent" : "text-muted")}>
              {fmt.weekday.format(d)}
            </div>
          ))}
        </div>
        <div className="grid border-b-2 border-outline bg-warning-bg/40" style={{ gridTemplateColumns: cols }}>
          <div className="flex items-center gap-2 px-3 py-2">
            <span className="size-2.5 rounded-full bg-marigold ring-2 ring-outline" />
            <span className="font-semibold">Client leads</span>
            {/* Full-strength text: muted ink on the dark warning tint is below 4.5:1. */}
            <span className="font-mono text-xs">{leads.length}</span>
          </div>
          {days.map((d) => (
            <div key={d.toISOString()} className="flex flex-col gap-1 border-l border-line p-1.5">
              {leads
                .filter((e) => sameDay(e.start, d))
                .map((e) => (
                  <EventBlock key={e.key} e={e} />
                ))}
            </div>
          ))}
        </div>
        {rows.map((r) => {
          const p = people.find((x) => x.id === r.id)!;
          const over = r.pct > 100;
          return (
            <div key={r.id} className={cn("grid border-b border-line", over && "bg-tint")} style={{ gridTemplateColumns: cols }}>
              <div className="flex items-center gap-2.5 px-3 py-2">
                <Avatar name={p.name} src={p.image} size="md" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{p.name}</p>
                  <p className="truncate text-xs text-muted">{p.roleName}</p>
                </div>
                <span className={cn("font-mono text-xs font-semibold", over ? "text-critical-text" : "text-muted")} title={`${Math.round(r.load / 60)}h planned of ${Math.round(r.cap / 60)}h`}>
                  {r.pct > 999 ? "—" : `${r.pct}%`}
                </span>
              </div>
              {r.cells.map((c) => (
                <div key={c.day.toISOString()} className={cn("flex flex-col gap-1 border-l border-line p-1.5", c.over && "bg-tint")}>
                  {c.events
                    .filter((e) => e.kind !== "lead")
                    .slice(0, 4)
                    .map((e) => (
                      <EventBlock key={e.key} e={e} compact />
                    ))}
                  {c.events.filter((e) => e.kind !== "lead").length > 4 && <span className="px-1 text-[11px] text-muted">+{c.events.length - 4} more</span>}
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}
