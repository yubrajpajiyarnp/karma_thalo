"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LogOut, Menu, Moon, Plus, Search, Siren, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/ui/avatar";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Kbd } from "@/components/ui/primitives";
import { authClient } from "@/lib/auth-client";
import { CommandPalette } from "./command-palette";

export function TopBar({ user, onOpenNav }: { user: { name: string; image: string | null; roleName: string }; onOpenNav: () => void }) {
  const router = useRouter();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [emergencyOpen, setEmergencyOpen] = useState(false);

  const newTask = useCallback(() => {
    router.push("/my-work?new=1");
    setTimeout(() => document.getElementById("quick-add")?.focus(), 400);
  }, [router]);

  const toggleTheme = useCallback(() => {
    const dark = document.documentElement.classList.toggle("dark");
    localStorage.setItem("kt-theme", dark ? "dark" : "light");
  }, []);

  // Single-key shortcuts: ⌘K / Ctrl+K palette, / search, C new task, G then H home, ? shortcut sheet.
  useEffect(() => {
    let lastG = 0;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((o) => !o);
        return;
      }
      const t = e.target as HTMLElement;
      if (e.metaKey || e.ctrlKey || e.altKey || t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      if (e.key === "/") {
        e.preventDefault();
        setPaletteOpen(true);
      } else if (e.key === "?") {
        setShortcutsOpen(true);
      } else if (e.key.toLowerCase() === "c") {
        newTask();
      } else if (e.key.toLowerCase() === "g") {
        lastG = Date.now();
      } else if (e.key.toLowerCase() === "h" && Date.now() - lastG < 1000) {
        router.push("/");
      }
    };
    const onRaise = () => setEmergencyOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("kt:raise-emergency", onRaise);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("kt:raise-emergency", onRaise);
    };
  }, [router, newTask]);

  return (
    <header className="sticky top-0 z-30 flex items-center gap-3 border-b-2 border-outline bg-ground/95 px-4 py-3 backdrop-blur sm:px-6">
      <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open navigation" onClick={onOpenNav}>
        <Menu />
      </Button>
      <button
        onClick={() => setPaletteOpen(true)}
        className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-[var(--radius-control)] border-2 border-outline bg-surface px-3 text-left text-sm text-muted sm:max-w-md"
      >
        <Search className="size-4 shrink-0" aria-hidden />
        <span className="flex-1 truncate">Search or jump to anything…</span>
        <span className="hidden sm:inline">
          <Kbd>⌘K</Kbd>
        </span>
      </button>
      <div className="ml-auto flex items-center gap-2">
        <Button variant="critical" size="sm" onClick={() => setEmergencyOpen(true)}>
          <Siren /> <span className="hidden sm:inline">Raise emergency</span>
        </Button>
        <Button variant="primary" size="sm" className="hidden sm:inline-flex" onClick={() => newTask()}>
          <Plus /> Create
        </Button>
        <Button variant="ghost" size="icon" aria-label="Toggle dark mode" onClick={toggleTheme}>
          <Moon className="dark:hidden" />
          <Sun className="hidden dark:block" />
        </Button>
        <Link href="/settings/profile" className="hidden items-center gap-2 rounded-xl px-1 hover:bg-tint md:flex" aria-label="Your profile">
          <Avatar name={user.name} src={user.image} size="sm" presence="online" />
          <div className="leading-tight">
            <p className="text-sm font-semibold">{user.name.split(" ")[0]}</p>
            <p className="font-mono text-[10px] text-muted uppercase">{user.roleName}</p>
          </div>
        </Link>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Sign out"
          onClick={async () => {
            await authClient.signOut();
            router.push("/sign-in");
            router.refresh();
          }}
        >
          <LogOut />
        </Button>
      </div>

      <CommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        onRaiseEmergency={() => setEmergencyOpen(true)}
        onToggleTheme={toggleTheme}
      />

      <Dialog open={shortcutsOpen} onOpenChange={setShortcutsOpen}>
        <DialogContent title="Keyboard shortcuts">
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-3 text-sm">
            {[
              ["⌘K / Ctrl K", "Command palette"],
              ["/", "Search"],
              ["C", "New task"],
              ["G then H", "Go home"],
              ["?", "This sheet"],
            ].map(([k, v]) => (
              <div key={k} className="contents">
                <dt>
                  <Kbd>{k}</Kbd>
                </dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        </DialogContent>
      </Dialog>

      <Dialog open={emergencyOpen} onOpenChange={setEmergencyOpen}>
        <DialogContent title="Raise emergency" description="Opens #incident-room, pins it red for everyone and sends an @here alert.">
          {/* TODO(phase-5): real incident form, alerts, acknowledgements and escalation. */}
          <div className="rounded-xl border-2 border-dashed border-outline bg-tint p-4 text-sm">
            The emergency room is built in Phase 5. Until then, post in your team channel and call the on-call person directly.
          </div>
        </DialogContent>
      </Dialog>
    </header>
  );
}
