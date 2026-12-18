"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Eye, LogOut } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";
import { cn } from "@/lib/utils";

const TABS = [
  { href: "/portal", label: "Projects" },
  { href: "/portal/files", label: "Files" },
  { href: "/portal/meetings", label: "Meetings" },
];

export function PortalShell({ clientName, workspaceName, user, preview, children }: { clientName: string; workspaceName: string; user: { name: string; image: string | null }; preview: string | null; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const q = preview ? `?client=${preview}` : "";
  return (
    <div className="min-h-screen">
      {preview && (
        <div role="status" className="flex flex-wrap items-center justify-center gap-2 bg-marigold px-4 py-2 text-sm font-semibold text-on-marigold">
          <Eye className="size-4" /> Preview: this is what {clientName} sees. Buttons are off.
          <Link href={`/clients/${preview}`} className="underline">
            Back to the client
          </Link>
        </div>
      )}
      <header className="border-b-2 border-outline bg-surface">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-4 px-4 py-3 sm:px-6">
          <Link href={`/portal${q}`} className="flex items-center gap-2">
            <span className="grid size-9 place-items-center rounded-[10px] border-2 border-outline bg-marigold text-on-marigold font-display font-bold" aria-hidden>
              {clientName.slice(0, 1)}
            </span>
            <span className="font-display text-lg font-bold">{clientName}</span>
            <span className="text-sm text-muted">× {workspaceName}</span>
          </Link>
          <nav aria-label="Portal" className="flex gap-1">
            {TABS.map((t) => {
              const on = t.href === "/portal" ? pathname === "/portal" || pathname.startsWith("/portal/boards") : pathname.startsWith(t.href);
              return (
                <Link key={t.href} href={`${t.href}${q}`} aria-current={on ? "page" : undefined} className={cn("rounded-full px-3 py-1.5 text-sm font-semibold", on ? "bg-ink text-white" : "hover:bg-tint")}>
                  {t.label}
                </Link>
              );
            })}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <Avatar name={user.name} src={user.image} size="sm" />
            <span className="hidden text-sm font-semibold sm:inline">{user.name}</span>
            <Button
              size="icon"
              variant="ghost"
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
        </div>
      </header>
      <main id="main" className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        {children}
      </main>
    </div>
  );
}
