"use client";
import { usePathname, useRouter } from "next/navigation";

/** Small screens: channels in a select instead of the sidebar. */
export function ChannelSwitcher({ channels }: { channels: { name: string; label: string; unread: number }[] }) {
  const router = useRouter();
  const current = decodeURIComponent(usePathname().split("/")[2] ?? "");
  return (
    <select
      aria-label="Switch channel"
      value={current}
      onChange={(e) => router.push(`/chat/${e.target.value}`)}
      className="h-10 w-full rounded-[var(--radius-control)] border-2 border-outline bg-surface px-3 text-sm font-semibold"
    >
      <option value="on-call">On-call rota</option>
      {channels.map((c) => (
        <option key={c.name} value={c.name}>
          {c.label}
          {c.unread ? ` (${c.unread})` : ""}
        </option>
      ))}
    </select>
  );
}
