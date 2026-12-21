"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell, Siren, X } from "lucide-react";
import { useRealtime } from "@/lib/use-realtime";
import { cn } from "@/lib/utils";

type Toast = { id: string; title: string; href: string | null; urgent: boolean };

/** Shows new notifications as they arrive and refreshes the inbox count. */
export function NotificationToaster({ userId }: { userId: string }) {
  const router = useRouter();
  const [toasts, setToasts] = useState<Toast[]>([]);
  const dismiss = (id: string) => setToasts((t) => t.filter((x) => x.id !== id));
  // Refresh counts once per burst, not once per notification.
  const refresh = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useRealtime([`user:${userId}`], (_c, data) => {
    const d = data as { type?: string; notification?: Toast };
    if (d.type !== "notification" || !d.notification) return;
    const n = d.notification;
    setToasts((t) => [...t.filter((x) => x.id !== n.id), n].slice(-3));
    setTimeout(() => dismiss(n.id), n.urgent ? 15_000 : 6_000);
    clearTimeout(refresh.current);
    refresh.current = setTimeout(() => router.refresh(), 1_500);
  });

  return (
    <div aria-live="polite" className="pointer-events-none fixed right-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-40 lg:bottom-4 flex w-[min(360px,calc(100vw-2rem))] flex-col gap-2">
      {toasts.map((t) => (
        <div key={t.id} role="status" className={cn("card pointer-events-auto flex items-start gap-3 p-3", t.urgent && "bg-critical text-on-critical")}>
          {t.urgent ? <Siren className="mt-0.5 size-4 shrink-0" /> : <Bell className="mt-0.5 size-4 shrink-0 text-accent" />}
          {t.href ? (
            <Link href={t.href} className="min-w-0 flex-1 text-sm font-semibold hover:underline" onClick={() => dismiss(t.id)}>
              {t.title}
            </Link>
          ) : (
            <p className="min-w-0 flex-1 text-sm font-semibold">{t.title}</p>
          )}
          <button type="button" aria-label="Dismiss" className="opacity-70 hover:opacity-100" onClick={() => dismiss(t.id)}>
            <X className="size-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
