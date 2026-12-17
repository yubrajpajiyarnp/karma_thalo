import type { Metadata } from "next";
import { Plus, Siren } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Chip, LEAD_STATUS, PROJECT_STATE, SEVERITY } from "@/components/ui/chip";
import { Card, CardTitle, Dot, Input, Kbd, Label, Progress } from "@/components/ui/primitives";

export const metadata: Metadata = { title: "Design system" };

const SWATCHES = [
  ["--ink", "Text, outlines, sidebar, shadows"],
  ["--accent", "Primary buttons, key numbers, the full stop"],
  ["--marigold", "Highlights, active nav, live badges"],
  ["--ground", "Page background"],
  ["--surface", "Cards"],
  ["--tint", "Soft accent backgrounds"],
  ["--critical", "SEV-1, emergency, overdue"],
  ["--success", "On track, done"],
  ["--warning-bg", "At risk, medium"],
  ["--muted", "Secondary text"],
  ["--line", "Dividers inside cards"],
] as const;

function Showcase({ mode }: { mode: "light" | "dark" }) {
  return (
    <div
      className={`${mode} flex flex-col gap-6 rounded-[28px] border-2 border-outline p-6 text-text`}
      style={{
        background: "var(--ground)",
        backgroundImage: "radial-gradient(var(--ground-dot) 1px, transparent 1px)",
        backgroundSize: "20px 20px",
      }}
    >
      <p className="label-mono text-muted">{mode} mode</p>
      <h2 className="headline text-5xl">
        Headline in Space Grotesk
        <Dot />
      </h2>
      <p className="max-w-prose">
        Body copy is Inter. Labels, IDs and dates use <span className="font-mono text-xs uppercase">JetBrains Mono</span>. कर्म थलो renders
        in Noto Sans Devanagari.
      </p>

      <Card>
        <CardTitle>Colour tokens</CardTitle>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {SWATCHES.map(([v, use]) => (
            <li key={v} className="flex items-center gap-3">
              <span className="size-10 shrink-0 rounded-xl border-2 border-outline" style={{ background: `var(${v})` }} />
              <span>
                <span className="block font-mono text-xs font-semibold">{v}</span>
                <span className="block text-xs text-muted">{use}</span>
              </span>
            </li>
          ))}
        </ul>
      </Card>

      <Card>
        <CardTitle>Buttons</CardTitle>
        <div className="flex flex-wrap gap-3">
          <Button>
            <Plus /> Create
          </Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="marigold">Marigold</Button>
          <Button variant="critical">
            <Siren /> Raise emergency
          </Button>
          <Button variant="ghost">Ghost</Button>
          <Button disabled>Disabled</Button>
        </div>
      </Card>

      <Card>
        <CardTitle>Chips</CardTitle>
        <div className="flex flex-wrap gap-2">
          {Object.values(PROJECT_STATE).map((s) => (
            <Chip key={s.label} tone={s.tone}>
              {s.label}
            </Chip>
          ))}
          {Object.values(SEVERITY).map((s) => (
            <Chip key={"sev" + s.label} tone={s.tone}>
              {s.label}
            </Chip>
          ))}
          {Object.values(LEAD_STATUS).map((s) => (
            <Chip key={"lead" + s.label} tone={s.tone}>
              {s.label}
            </Chip>
          ))}
          <Chip tone="marigold">● Live</Chip>
        </div>
      </Card>

      <Card>
        <CardTitle>Avatars & presence</CardTitle>
        <div className="flex flex-wrap items-end gap-4">
          <Avatar name="Priya Karki" src="/avatars/priya.svg" size="xl" presence="online" />
          <Avatar name="Arjun Rai" src="/avatars/arjun.svg" size="lg" presence="in_meeting" />
          <Avatar name="Rina Joshi" src="/avatars/rina.svg" size="md" presence="on_leave" />
          <Avatar name="No Photo Yet" size="md" />
          <Avatar name="Sam Maharjan" src="/avatars/sam.svg" size="sm" />
        </div>
      </Card>

      <Card>
        <CardTitle>Form controls</CardTitle>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor={`d-${mode}-name`}>Client name</Label>
            <Input id={`d-${mode}-name`} placeholder="Lumen Coffee" />
          </div>
          <div>
            <Label htmlFor={`d-${mode}-phone`}>Phone</Label>
            <Input id={`d-${mode}-phone`} placeholder="+977 98…" />
          </div>
        </div>
        <div className="mt-4 flex items-center gap-3">
          <Progress value={68} className="max-w-xs" /> <span className="font-mono text-xs font-semibold">68%</span>
          <span className="ml-auto text-sm">
            Open palette <Kbd>⌘K</Kbd>
          </span>
        </div>
      </Card>
    </div>
  );
}

export default function DesignPage() {
  return (
    <main className="mx-auto flex max-w-[1500px] flex-col gap-8 p-6">
      <div>
        <p className="label-mono mb-2 text-muted">Aayatra theme · docs/design-system.md</p>
        <h1 className="headline text-[52px]">
          Design system
          <Dot />
        </h1>
      </div>
      <div className="grid gap-8 xl:grid-cols-2">
        <Showcase mode="light" />
        <Showcase mode="dark" />
      </div>
    </main>
  );
}
