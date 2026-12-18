import { Bug, CalendarDays, ClipboardCheck, Contact, FileText, FolderKanban, Home, Inbox, Lightbulb, LineChart, ListTodo, MessagesSquare, PenTool, Settings, Users, type LucideIcon } from "lucide-react";

export type NavItem = { href: string; label: string; icon: LucideIcon; phase: number; blurb: string };

/** Every module route. `phase` is when it gets built (0 = built now). */
export const NAV: NavItem[] = [
  { href: "/", label: "Home", icon: Home, phase: 0, blurb: "Critical items, portfolio and team at a glance." },
  { href: "/my-work", label: "My Work", icon: ListTodo, phase: 2, blurb: "Every task assigned to you, across projects." },
  { href: "/inbox", label: "Inbox", icon: Inbox, phase: 7, blurb: "Mentions, assignments, approvals and alerts." },
  {
    href: "/calendar",
    label: "Calendar",
    icon: CalendarDays,
    phase: 4,
    blurb: "Meetings, due dates, leave and client leads, with a Team view.",
  },
  { href: "/projects", label: "Projects", icon: FolderKanban, phase: 2, blurb: "Portfolio, stages with owners, boards and timelines." },
  { href: "/people", label: "People", icon: Contact, phase: 1, blurb: "Directory with photos, roles, teams, workload and skills." },
  { href: "/clients", label: "Clients", icon: Users, phase: 9, blurb: "Client spaces, approvals and requests." },
  {
    href: "/whiteboards",
    label: "Whiteboards",
    icon: PenTool,
    phase: 8,
    blurb: "Live canvases per project and client; stickies become tasks.",
  },
  { href: "/docs", label: "Docs & files", icon: FileText, phase: 8, blurb: "Briefs, notes and post-mortems, plus every file in one library." },
  { href: "/ideas", label: "Ideas", icon: Lightbulb, phase: 10, blurb: "Vote on ideas and turn the best into work." },
  { href: "/chat", label: "Team chat", icon: MessagesSquare, phase: 5, blurb: "Channels, threads, DMs and the emergency room." },
  { href: "/qa", label: "QA & Testing", icon: ClipboardCheck, phase: 6, blurb: "Test cases, suites and runs." },
  { href: "/bugs", label: "Bugs", icon: Bug, phase: 6, blurb: "Every bug by severity and priority." },
  { href: "/reports", label: "Reports", icon: LineChart, phase: 10, blurb: "Workload, throughput, value, leads and incidents." },
  { href: "/settings", label: "Settings", icon: Settings, phase: 1, blurb: "People, roles, modules and workspace settings." },
];

export function navFor(pathname: string) {
  return NAV.find((n) => n.href !== "/" && (pathname === n.href || pathname.startsWith(n.href + "/")));
}
