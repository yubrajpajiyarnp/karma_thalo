"use client";
import { useRouter } from "next/navigation";
import { Command } from "cmdk";
import { Dialog as D } from "radix-ui";
import { Moon, Plus, Siren, Sun } from "lucide-react";
import { NAV } from "@/lib/nav";

export function CommandPalette({
  open,
  onOpenChange,
  onRaiseEmergency,
  onToggleTheme,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onRaiseEmergency: () => void;
  onToggleTheme: () => void;
}) {
  const router = useRouter();
  const run = (fn: () => void) => {
    onOpenChange(false);
    fn();
  };

  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-50 bg-[#1b1f4b]/40" />
        <D.Content className="card fixed top-[15vh] left-1/2 z-50 w-[calc(100vw-2rem)] max-w-xl -translate-x-1/2 overflow-hidden p-0">
          <D.Title className="sr-only">Command palette</D.Title>
          <D.Description className="sr-only">Search pages and actions</D.Description>
          <Command
            label="Command palette"
            className="[&_[cmdk-group-heading]]:label-mono [&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:text-muted"
          >
            <Command.Input
              autoFocus
              placeholder="Search or jump to anything…"
              className="h-14 w-full border-b-2 border-outline bg-surface px-4 text-base text-text outline-none placeholder:text-muted"
            />
            <Command.List className="max-h-[50vh] overflow-y-auto p-2">
              <Command.Empty className="p-4 text-sm text-muted">Nothing found. Try another word.</Command.Empty>
              <Command.Group heading="Actions">
                <Item onSelect={() => run(onRaiseEmergency)} icon={<Siren className="size-4 text-critical-text" />}>
                  Raise emergency
                </Item>
                <Item onSelect={() => run(() => router.push("/my-work?new=1"))} icon={<Plus className="size-4" />} hint="C">
                  New task
                </Item>
                <Item onSelect={() => run(onToggleTheme)} icon={<Moon className="size-4 dark:hidden" />}>
                  <Sun className="hidden size-4 dark:inline" /> Toggle dark mode
                </Item>
              </Command.Group>
              <Command.Group heading="Go to">
                {NAV.map((n) => (
                  <Item key={n.href} onSelect={() => run(() => router.push(n.href))} icon={<n.icon className="size-4" />}>
                    {n.label}
                  </Item>
                ))}
                <Item onSelect={() => run(() => router.push("/design"))}>Design system</Item>
              </Command.Group>
            </Command.List>
          </Command>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

function Item({
  children,
  onSelect,
  icon,
  hint,
}: {
  children: React.ReactNode;
  onSelect: () => void;
  icon?: React.ReactNode;
  hint?: string;
}) {
  return (
    <Command.Item
      onSelect={onSelect}
      className="flex cursor-pointer items-center gap-3 rounded-[10px] px-3 py-2.5 text-sm data-[selected=true]:bg-tint"
    >
      {icon}
      <span className="flex flex-1 items-center gap-2">{children}</span>
      {hint && <span className="font-mono text-[11px] text-muted">{hint}</span>}
    </Command.Item>
  );
}
