"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

export function ProjectTabs({ projectId }: { projectId: string }) {
  const pathname = usePathname();
  const base = `/projects/${projectId}`;
  const tabs = [
    ["Overview", base],
    ["Board", `${base}/board`],
    ["List", `${base}/list`],
    ["Table", `${base}/table`],
    ["Timeline", `${base}/timeline`],
    ["Calendar", `${base}/calendar`],
    ["Whiteboards", `/whiteboards?project=${projectId}`],
    ["Docs", `/docs?project=${projectId}`],
    ["QA & Bugs", `/bugs?project=${projectId}`],
    ["Files", `${base}/files`],
    ["Activity", `${base}/activity`],
  ] as const;
  return (
    <nav aria-label="Project views" className="-mx-1 flex gap-1 overflow-x-auto border-b-2 border-outline px-1">
      {tabs.map(([label, href]) => {
        const active = href === base ? pathname === base : pathname.startsWith(href.split("?")[0]!) && href.startsWith(base);
        return (
          <Link
            key={label}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn("-mb-0.5 rounded-t-xl border-2 border-b-0 px-3.5 py-2 text-sm font-semibold whitespace-nowrap", active ? "border-outline bg-surface" : "border-transparent text-muted hover:text-text")}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
