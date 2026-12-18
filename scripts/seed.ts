// Seeds a living demo workspace. Safe to re-run: it removes the previous demo first.
// Run: pnpm db:seed
import { hashPassword } from "better-auth/crypto";
import { like } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { randomBytes } from "node:crypto";
import * as s from "../src/server/db/schema";
import { seedDefaultRoles } from "../src/server/rbac/bootstrap";

const pg = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
const db = drizzle(pg, { schema: s });

const DOMAIN = "karmathalo.test";
const PASSWORD = "demo-password-123";
const now = new Date();
const DAY = 86_400_000;

/** Local date `days` from today at hh:mm. */
function at(days: number, hh = 9, mm = 0) {
  const d = new Date(now.getTime() + days * DAY);
  d.setHours(hh, mm, 0, 0);
  return d;
}

async function main() {
  console.log("Seeding demo workspace…");

  // --- reset previous demo ---
  await db.delete(s.workspace).where(like(s.workspace.slug, "demo-studio"));
  await db.delete(s.user).where(like(s.user.email, `%@${DOMAIN}`));

  // --- workspace + roles ---
  const [ws] = await db
    .insert(s.workspace)
    .values({ name: "Aayatra Studio", slug: "demo-studio", settings: { ackEscalationMinutes: 2, currency: "USD" } })
    .returning();
  const W = ws!.id;
  const roles = await seedDefaultRoles(db, W);

  // --- teams ---
  const [design, eng, sales] = await db
    .insert(s.team)
    .values([
      { workspaceId: W, name: "Design" },
      { workspaceId: W, name: "Engineering" },
      { workspaceId: W, name: "Sales" },
    ])
    .returning();

  // --- 8 staff with generated avatars (not real people) ---
  const people = [
    { key: "anika", name: "Anika Shrestha", role: "owner", title: "Studio lead", team: design, presence: "online" },
    { key: "priya", name: "Priya Karki", role: "admin", title: "Head of delivery", team: design, presence: "online" },
    { key: "arjun", name: "Arjun Rai", role: "pm", title: "Project manager", team: eng, presence: "in_meeting" },
    { key: "rina", name: "Rina Joshi", role: "member", title: "Product designer", team: design, presence: "on_leave" },
    { key: "sam", name: "Sam Maharjan", role: "member", title: "Full-stack developer", team: eng, presence: "online" },
    { key: "rohan", name: "Rohan Thapa", role: "member", title: "Designer", team: design, presence: "online", startDays: -1 },
    { key: "maya", name: "Maya Gurung", role: "sales", title: "Account manager", team: sales, presence: "online" },
    { key: "bikash", name: "Bikash Tamang", role: "qa", title: "QA engineer", team: eng, presence: "offline" },
  ] as const;

  const hash = await hashPassword(PASSWORD);
  const U: Record<string, string> = {};
  for (const p of people) {
    const id = crypto.randomUUID();
    U[p.key] = id;
    await db.insert(s.user).values({
      id,
      name: p.name,
      email: `${p.key}@${DOMAIN}`,
      emailVerified: true,
      image: `/avatars/${p.key}.svg`,
      timezone: "Asia/Kathmandu",
      skills: [],
    });
    await db.insert(s.account).values({ id: crypto.randomUUID(), accountId: id, providerId: "credential", userId: id, password: hash });
    await db.insert(s.membership).values({
      workspaceId: W,
      userId: id,
      roleId: roles[p.role],
      title: p.title,
      presence: p.presence,
      startDate: "startDays" in p ? at(p.startDays) : at(-400),
    });
    await db.insert(s.teamMember).values({ teamId: p.team!.id, userId: id });
  }

  // --- clients ---
  const clientRows = await db
    .insert(s.client)
    .values(["Lumen Coffee", "Northwind", "Kestrel Labs", "Himal Tea Co."].map((name) => ({ workspaceId: W, name })))
    .returning();
  const C = Object.fromEntries(clientRows.map((c) => [c.name, c.id]));

  // --- task statuses ---
  const statusRows = await db
    .insert(s.status)
    .values([
      { workspaceId: W, name: "Backlog", order: 0 },
      { workspaceId: W, name: "To do", order: 1 },
      { workspaceId: W, name: "In progress", order: 2 },
      { workspaceId: W, name: "In review", order: 3 },
      { workspaceId: W, name: "Done", order: 4, isDone: true },
    ])
    .returning();
  const ST = Object.fromEntries(statusRows.map((r) => [r.name, r.id]));

  // --- projects: 5 running ($152,500 of client work) + 3 finished this year ---
  type StageSpec = [name: string, owner: string, status: "todo" | "in_progress" | "done" | "blocked", note?: string];
  const projects: {
    name: string;
    client: string | null;
    lead: string;
    value: number | null;
    state: "on_track" | "at_risk" | "critical" | "done";
    due: Date;
    tasks: number;
    done: number;
    members: string[];
    stages: StageSpec[];
    completedAt?: Date;
  }[] = [
    {
      name: "Website rebuild",
      client: "Lumen Coffee",
      lead: "priya",
      value: 42_000,
      state: "on_track",
      due: at(43),
      tasks: 25,
      done: 17,
      members: ["priya", "rina", "rohan", "sam"],
      stages: [
        ["Discovery", "priya", "done"],
        ["Content plan", "maya", "done"],
        ["Design sign-off", "rina", "in_progress", "Waiting on client"],
        ["Build", "sam", "todo"],
        ["Launch", "priya", "todo"],
      ],
    },
    {
      name: "Mobile app v2",
      client: "Northwind",
      lead: "arjun",
      value: 65_000,
      state: "critical",
      due: at(-4),
      tasks: 32,
      done: 13,
      members: ["arjun", "sam", "bikash", "rina"],
      stages: [
        ["Discovery", "arjun", "done"],
        ["UX flows", "rina", "done"],
        ["UI design", "rina", "done"],
        ["Beta build & QA", "sam", "blocked", "Blocked by BUG-142"],
        ["Store submission", "arjun", "todo"],
        ["Launch", "arjun", "todo"],
      ],
    },
    {
      name: "Brand sprint",
      client: "Kestrel Labs",
      lead: "rina",
      value: 18_500,
      state: "on_track",
      due: at(21),
      tasks: 20,
      done: 17,
      members: ["rina", "priya", "rohan"],
      stages: [
        ["Kick-off", "rina", "done"],
        ["Research", "rina", "done"],
        ["Concepts", "rohan", "done"],
        ["Refinement", "rina", "done"],
        ["Final deck", "priya", "in_progress", "Due Friday"],
      ],
    },
    {
      name: "Shop migration",
      client: "Himal Tea Co.",
      lead: "sam",
      value: 27_000,
      state: "at_risk",
      due: at(64),
      tasks: 27,
      done: 6,
      members: ["sam", "rohan", "bikash", "maya"],
      stages: [
        ["Audit", "sam", "done"],
        ["Product data import", "rohan", "in_progress", "Started Monday"],
        ["Theme build", "sam", "todo"],
        ["Payments", "sam", "todo"],
        ["QA", "bikash", "todo"],
        ["Go live", "sam", "todo"],
      ],
    },
    {
      name: "कर्म थलो (internal)",
      client: null,
      lead: "anika",
      value: null,
      state: "on_track",
      due: at(95),
      tasks: 20,
      done: 11,
      members: ["anika", "sam", "priya", "bikash"],
      stages: [
        ["Foundation", "anika", "done"],
        ["People & projects", "sam", "done"],
        ["Calendar module", "sam", "in_progress", "In review"],
        ["Chat & emergencies", "sam", "todo"],
        ["QA & bugs", "bikash", "todo"],
        ["Client portal", "priya", "todo"],
        ["Polish", "anika", "todo"],
      ],
    },
    ...(["Lumen Coffee", "Northwind", "Kestrel Labs"] as const).map((client, i) => ({
      name: ["Brand refresh", "Landing page", "Pitch deck"][i]!,
      client,
      lead: ["priya", "arjun", "rina"][i]!,
      value: [12_000, 9_500, 6_000][i]!,
      state: "done" as const,
      due: at(-200 + i * 60),
      completedAt: at(-205 + i * 60),
      tasks: 9,
      done: 9,
      members: ["priya", "rina"],
      stages: [
        ["Brief", "priya", "done"],
        ["Make", "rina", "done"],
        ["Deliver", "priya", "done"],
      ] as StageSpec[],
    })),
  ];

  const P: Record<string, string> = {};
  const verbs = ["Draft", "Review", "Build", "Test", "Polish", "Sync on", "Write", "Design", "Fix", "Prepare"];
  const nouns = [
    "homepage",
    "checkout",
    "onboarding flow",
    "style guide",
    "API",
    "product grid",
    "copy",
    "assets",
    "release notes",
    "analytics",
    "icons",
    "forms",
  ];
  let taskCount = 0;

  for (const pr of projects) {
    const [row] = await db
      .insert(s.project)
      .values({
        workspaceId: W,
        name: pr.name,
        clientId: pr.client ? C[pr.client] : null,
        leadId: U[pr.lead],
        valueCents: pr.value != null ? pr.value * 100 : null,
        state: pr.state,
        startDate: at(-90),
        dueDate: pr.due,
        completedAt: pr.completedAt ?? null,
      })
      .returning({ id: s.project.id });
    const pid = row!.id;
    P[pr.name] = pid;
    await db.insert(s.projectMember).values(pr.members.map((m) => ({ projectId: pid, userId: U[m]! })));
    await db
      .insert(s.projectStage)
      .values(
        pr.stages.map(([name, owner, status, note], order) => ({
          workspaceId: W,
          projectId: pid,
          name,
          order,
          ownerId: U[owner],
          status,
          note,
        })),
      );
    // Tasks: `done` of them finished, the rest spread across open statuses, due in the coming weeks.
    const openStatuses = [ST["To do"], ST["In progress"], ST["In review"], ST["Backlog"]];
    await db.insert(s.task).values(
      Array.from({ length: pr.tasks }, (_, i) => {
        const done = i < pr.done;
        const assignee = pr.members[i % pr.members.length]!;
        return {
          workspaceId: W,
          projectId: pid,
          statusId: done ? ST["Done"]! : openStatuses[i % openStatuses.length]!,
          title: `${verbs[(i * 3) % verbs.length]} ${nouns[(i * 7) % nouns.length]}`,
          // Priya's personal "today" list is seeded below; keep generated open tasks off today.
          assigneeId: U[assignee === "priya" && !done ? pr.members.find((m) => m !== "priya")! : assignee],
          priority: (["high", "medium", "low"] as const)[i % 3],
          // On client projects, every third task is shown on the client's portal.
          clientVisible: !!pr.client && i % 3 === 0,
          // Finished work spreads over the last 12 weeks (before the project ended, for finished projects),
          // so reports show a believable throughput and cycle time.
          ...(() => {
            const end = pr.completedAt ? pr.completedAt.getTime() : now.getTime();
            const completedAt = done ? new Date(end - (1 + ((i * 7) % 80)) * DAY - (i % 5) * 3_600_000) : null;
            const createdAt = completedAt ? new Date(completedAt.getTime() - (2 + ((i * 5) % 12)) * DAY) : at(-(1 + ((i * 3) % 60)));
            return { completedAt, createdAt, dueAt: completedAt ? new Date(completedAt.getTime() + ((i % 5) - 1) * 2 * DAY) : at(3 + (i % 20)) };
          })(),
          position: i,
        };
      }),
    );
    taskCount += pr.tasks;
  }

  // Priya's tasks for today (one overdue). Each replaces one open generated task, so completion stays put.
  const todays = [
    ["Finalise homepage hero copy", "Website rebuild", "high", at(-1, 17)],
    ["Fix checkout bug on Safari", "Mobile app v2", "high", at(0, 12)],
    ["Prepare sprint backlog", "कर्म थलो (internal)", "medium", at(0, 14)],
    ["Send revised quote to Kestrel", "Brand sprint", "medium", at(0, 17, 30)],
  ] as const;
  for (const [title, project, priority, dueAt] of todays) {
    const [victim] = await pg`
      select t.id from task t join status st on st.id = t.status_id
      where t.project_id = ${P[project]!} and not st.is_done limit 1`;
    await pg`delete from task where id = ${victim!.id}`;
    await db
      .insert(s.task)
      .values({ workspaceId: W, projectId: P[project], statusId: ST["To do"]!, title, assigneeId: U.priya, priority, dueAt });
  }
  await db.insert(s.task).values({
    workspaceId: W,
    projectId: null,
    statusId: ST["To do"]!,
    title: "Review Rohan’s onboarding checklist",
    assigneeId: U.priya,
    priority: "low",
    dueAt: at(0, 16),
  });
  taskCount += 1;

  // --- bugs across all severities ---
  const bugs = [
    [142, "Card charged twice on retry", "critical", 1, "open", "Mobile app v2", "arjun", at(0, 18)],
    [139, "Login fails after password reset", "critical", 1, "in_progress", "Mobile app v2", "sam", at(0, 20)],
    [137, "Push notifications arrive twice", "high", 2, "open", "Mobile app v2", "sam", null],
    [135, "Hero image blurry on retina", "high", 2, "in_progress", "Website rebuild", "rina", null],
    [131, "Price filter ignores sale items", "high", 2, "open", "Shop migration", "sam", null],
    [128, "Footer links wrong on blog", "medium", 3, "open", "Website rebuild", "rohan", null],
    [126, "CSV export misses tea grades", "medium", 3, "open", "Shop migration", "rohan", null],
    [121, "Typo on About page", "low", 4, "fixed", "Website rebuild", "rina", null],
    [119, "Dark mode logo low contrast", "low", 4, "open", "Brand sprint", "rina", null],
    [117, "Tooltip clipped on small screens", "medium", 3, "verified", "कर्म थलो (internal)", "sam", null],
  ] as const;
  const BUG_STEPS: Record<number, [string, string]> = {
    142: ["1. Add a tea sampler to the cart\n2. Pay with a test card on a slow connection\n3. When it spins, tap Pay again", "One charge; the second tap is ignored."],
    139: ["1. Tap Forgot password and reset it from the email\n2. Return to the app\n3. Sign in with the new password", "Signed in with the new password."],
    137: ["1. Enable notifications\n2. Have a teammate mention you\n3. Watch the lock screen", "One notification per mention."],
    131: ["1. Open Shop → Green tea\n2. Tick “On sale”\n3. Sort by price", "Only sale items, sorted by sale price."],
  };
  const bugIds: Record<number, string> = {};
  for (const [number, title, severity, priority, status, project, assignee, fixBy] of bugs) {
    const [steps, expected] = BUG_STEPS[number] ?? ["1. Open the page\n2. Follow the flow\n3. Observe the problem", "Works once, as designed."];
    const [brow] = await db.insert(s.bug).values({
      workspaceId: W,
      number,
      title,
      severity,
      priority,
      status,
      projectId: P[project],
      reporterId: U.bikash,
      assigneeId: U[assignee],
      environment: "Production · iOS 18 / Chrome 131",
      steps,
      expected,
      actual: title + ".",
      fixBy,
    }).returning({ id: s.bug.id });
    bugIds[number] = brow!.id;
  }

  // --- QA: test cases by suite, and one run part-way through ---
  const cases = [
    ["Mobile app v2", "Checkout", "Pay with a saved card", "1. Add any item to the cart\n2. Choose the saved card\n3. Tap Pay", "Order confirmed, one charge."],
    ["Mobile app v2", "Checkout", "Retry after a declined card", "1. Pay with the decline test card\n2. Switch to a good card\n3. Tap Pay", "One charge on the good card."],
    ["Mobile app v2", "Checkout", "Apply a discount code", "1. Enter SPRING10 at checkout", "Total drops by 10%."],
    ["Mobile app v2", "Sign in", "Sign in with email", "1. Enter email and password\n2. Tap Sign in", "Lands on Home."],
    ["Mobile app v2", "Sign in", "Reset a forgotten password", "1. Tap Forgot password\n2. Follow the email link\n3. Sign in with the new password", "Signed in with the new password."],
    ["Website rebuild", "Navigation", "Footer links go to the right pages", "1. Scroll to the footer\n2. Open each link", "Every link opens the right page."],
    ["Website rebuild", "Navigation", "Menu works on a phone", "1. Open the site at 375px wide\n2. Open and close the menu", "Menu opens, closes and traps focus."],
    [null, "Accessibility", "Keyboard-only walk-through", "1. Unplug the mouse\n2. Tab through the main flow", "Every control reachable, focus always visible."],
    [null, "Accessibility", "Text zoom to 200%", "1. Zoom the browser to 200%", "Nothing overlaps or is cut off."],
  ] as const;
  const caseIds: string[] = [];
  for (const [project, suite, title, steps, expected] of cases) {
    const [c] = await db.insert(s.testCase).values({ workspaceId: W, projectId: project ? P[project] : null, suite, title, steps, expected }).returning({ id: s.testCase.id });
    caseIds.push(c!.id);
  }
  const [qaRun] = await db.insert(s.testRun).values({ workspaceId: W, projectId: P["Mobile app v2"], name: "Mobile 2.4 regression", environment: "Staging · iPhone 15 / iOS 18", createdBy: U.bikash }).returning({ id: s.testRun.id });
  const outcomes: [number, "passed" | "failed" | "blocked" | "untested", string | null, number | null][] = [
    [0, "passed", null, null],
    [1, "failed", "Charged twice when the retry spinner hangs.", 142],
    [2, "passed", null, null],
    [3, "passed", null, null],
    [4, "blocked", "Reset emails aren't arriving on staging.", null],
    [7, "untested", null, null],
    [8, "untested", null, null],
  ];
  for (const [i, status, note, bugNo] of outcomes)
    await db.insert(s.testResult).values({ workspaceId: W, runId: qaRun!.id, caseId: caseIds[i]!, status, note, bugId: bugNo ? bugIds[bugNo] : null, testedBy: status === "untested" ? null : U.bikash });

  // --- client leads: 4 in each status. 555-01xx numbers are reserved fictional numbers. ---
  const leadNames = [
    ["Sita Adhikari", "Everest Bakery"],
    ["Tom Becker", "Becker Bikes"],
    ["Leela Pradhan", "Pradhan Textiles"],
    ["Omar Haddad", "Cedar Grill"],
    ["Nisha Basnet", "Basnet Dental"],
    ["Grace Liu", "Paper Crane Books"],
    ["Hari Bhandari", "Annapurna Treks"],
    ["Ella Novak", "Novak Florals"],
    ["Kiran Lama", "Lama Coffee Roasters"],
    ["Dev Patel", "Patel Pharmacy"],
    ["Ana Souza", "Souza Studio"],
    ["Bina Rai", "Rai Handicrafts"],
  ];
  const leadStatuses = ["not_satisfied", "satisfied", "willing"] as const;
  const leadRows = await db.insert(s.clientLead).values(
    leadNames.map(([contactName, businessName], i) => ({
      workspaceId: W,
      contactName: contactName!,
      businessName: businessName!,
      phone: `+1 555 01${String(i + 10).padStart(2, "0")}`,
      email: `${contactName!.split(" ")[0]!.toLowerCase()}@example.com`,
      ownerId: U.maya,
      followUpAt: at((i % 6) - 1, 10 + (i % 6)),
      status: leadStatuses[i % 3]!,
      source: ["Referral", "Website", "Instagram", "Event"][i % 4],
      notes: "First call done. Follow up with a proposal.",
    })),
  ).returning();
  await db.insert(s.leadEvent).values(
    leadRows.flatMap((l, i) => [
      { workspaceId: W, leadId: l.id, actorId: U.maya, kind: "created", text: "Added as Willing", createdAt: at(-10 + (i % 4), 9) },
      { workspaceId: W, leadId: l.id, actorId: U.maya, kind: "note", text: ["Called, wants a quote by Friday.", "Sent portfolio and pricing.", "Asked for a call next week.", "Met at the Thamel design meetup."][i % 4]!, createdAt: at(-6 + (i % 4), 15) },
      ...(l.status !== "willing" ? [{ workspaceId: W, leadId: l.id, actorId: U.maya, kind: "status", text: `Status: Willing → ${l.status === "satisfied" ? "Satisfied" : "Not satisfied"}`, createdAt: at(-2, 11) }] : []),
    ]),
  );

  // --- meetings this week ---
  const meetings = [
    ["Lumen Coffee – design review", "client", at(0, 11), 45, "Google Meet", ["priya", "rina"]],
    ["Sprint planning", "internal", at(0, 14, 30), 60, "Studio room", ["priya", "sam", "arjun", "bikash"]],
    ["Intro with Rohan (new hire)", "onboarding", at(0, 16), 30, "Studio room", ["priya", "rohan"]],
    ["Northwind weekly", "client", at(1, 10), 30, "Google Meet", ["arjun", "sam"]],
    ["Kestrel final deck", "client", at(2, 15), 60, "Google Meet", ["rina", "priya"]],
    ["Retro", "internal", at(3, 16), 45, "Studio room", ["sam", "bikash", "arjun"]],
  ] as const;
  for (const [title, kind, startsAt, mins, location, who] of meetings) {
    const [m] = await db
      .insert(s.meeting)
      .values({ workspaceId: W, title, kind, startsAt, endsAt: new Date(startsAt.getTime() + mins * 60_000), location, createdBy: U[who[0]]!, clientId: title.startsWith("Lumen") ? C["Lumen Coffee"] : null, videoUrl: location === "Google Meet" ? "https://meet.google.com/abc-defg-hij" : null, agenda: kind === "client" ? "1. Progress since last call\n2. Decisions needed\n3. Next steps" : null })
      .returning({ id: s.meeting.id });
    await db.insert(s.meetingAttendee).values(who.map((k) => ({ meetingId: m!.id, userId: U[k]! })));
  }

  // recurring daily stand-up (weekdays)
  const [standup] = await db
    .insert(s.meeting)
    .values({ workspaceId: W, title: "Daily stand-up", kind: "internal", startsAt: at(-14, 9, 30), endsAt: at(-14, 9, 45), location: "Studio room", recurrence: "weekdays", createdBy: U.priya })
    .returning({ id: s.meeting.id });
  await db.insert(s.meetingAttendee).values(["priya", "rina", "sam", "rohan", "arjun", "bikash"].map((k) => ({ meetingId: standup!.id, userId: U[k]! })));

  // --- leave, a holiday, a booking link ---
  await db.insert(s.calendarEvent).values([
    { workspaceId: W, kind: "leave", title: "Annual leave", userId: U.sam, startsAt: at(2, 0), endsAt: at(3, 23, 59) },
    { workspaceId: W, kind: "leave", title: "Doctor's appointment", userId: U.rina, startsAt: at(4, 0), endsAt: at(4, 23, 59) },
    { workspaceId: W, kind: "holiday", title: "Studio holiday", startsAt: at(9, 0), endsAt: at(9, 23, 59) },
  ]);
  await db.insert(s.bookingLink).values({
    workspaceId: W,
    slug: "aayatra-design",
    title: "Intro call with design",
    description: "A 30-minute call to talk through your project. Round-robin across the design team.",
    durationMin: 30,
    hostIds: [U.priya!, U.rina!, U.rohan!],
    mode: "round_robin",
    bufferMin: 10,
    minNoticeHours: 4,
    daysAhead: 14,
  });

  // --- one resolved incident with its timeline ---
  const started = at(-12, 13, 5);
  const iso = (mins: number) => new Date(started.getTime() + mins * 60_000).toISOString();
  await db.insert(s.incident).values({
    workspaceId: W,
    title: "Lumen Coffee site down after DNS change",
    severity: "sev1",
    status: "resolved",
    leadId: U.sam,
    projectId: P["Website rebuild"],
    clientId: C["Lumen Coffee"],
    startedAt: started,
    resolvedAt: new Date(started.getTime() + 52 * 60_000),
    timeline: [
      { at: iso(0), by: "Sam Maharjan", text: "Raised SEV-1: lumencoffee.com returns 502." },
      { at: iso(3), by: "Priya Karki", text: "Seen. Telling the client." },
      { at: iso(11), by: "Sam Maharjan", text: "Cause: A record points at old host. Reverting." },
      { at: iso(24), by: "Sam Maharjan", text: "Mitigated: site loads again, propagation in progress." },
      { at: iso(52), by: "Sam Maharjan", text: "Resolved. Post-mortem drafted." },
    ],
  });

  // --- pinned announcement ---
  await db.insert(s.announcement).values({
    workspaceId: W,
    authorId: U.anika,
    title: "Welcome Rohan to the design team",
    body: "Rohan starts on Lumen Coffee this week. Say hi in #design and add him to your standups.",
    pinned: true,
    kudos: 14,
  });

  // --- task numbers (T-1, T-2…) in creation order, and a few labels ---
  await pg`
    update task t set number = n.rn
    from (select id, row_number() over (partition by workspace_id order by created_at, id) as rn from task where workspace_id = ${W}) n
    where t.id = n.id`;
  const labels = await db
    .insert(s.label)
    .values([
      { workspaceId: W, name: "design", color: "#7c5cff" },
      { workspaceId: W, name: "frontend", color: "#1f8a70" },
      { workspaceId: W, name: "copy", color: "#ffc233" },
      { workspaceId: W, name: "client-ask", color: "#e4572e" },
    ])
    .returning();
  const someTasks = await pg<{ id: string; title: string }[]>`select id, title from task where workspace_id = ${W} and completed_at is null`;
  const labelFor = (title: string) =>
    /design|style|icons|assets/i.test(title) ? labels[0]! : /build|api|grid|checkout/i.test(title) ? labels[1]! : /copy|notes/i.test(title) ? labels[2]! : null;
  const tagged = someTasks.flatMap((t) => (labelFor(t.title) ? [{ taskId: t.id, labelId: labelFor(t.title)!.id }] : []));
  if (tagged.length) await db.insert(s.taskLabel).values(tagged);

  // --- chat: channels, members, messages, a thread, reactions, a DM; on-call ---
  const staffKeys = ["anika", "priya", "arjun", "rina", "sam", "rohan", "maya", "bikash"];
  const mkChannel = async (name: string, kind: "public" | "announcements" | "incident" | "project" | "private" | "dm", topic: string | null, members: string[], extra: { projectId?: string; isPrivate?: boolean } = {}) => {
    const [c] = await db.insert(s.channel).values({ workspaceId: W, name, kind, topic, ...extra }).returning();
    await db.insert(s.channelMember).values(members.map((k) => ({ channelId: c!.id, userId: U[k]!, lastReadAt: at(-1, 18) })));
    return c!;
  };
  const general = await mkChannel("general", "public", "Studio-wide chat", staffKeys);
  await mkChannel("announcements", "announcements", "News from the studio", staffKeys);
  const designCh = await mkChannel("design", "public", "Crits, references and type nerdery", ["anika", "priya", "rina", "rohan"]);
  await mkChannel("random", "public", "Momos, memes and music", staffKeys);
  await mkChannel("incident-room", "incident", "Emergencies. Everyone gets an alert.", staffKeys);
  for (const pr of projects.filter((x) => x.state !== "done")) {
    const slug = pr.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    await mkChannel(slug, "project", `Project: ${pr.name}`, pr.members, { projectId: P[pr.name]! });
  }
  const say = async (channelId: string, who: string | null, body: string, when: Date, extra: { parentId?: string; urgent?: boolean } = {}) => {
    const [m] = await db.insert(s.message).values({ workspaceId: W, channelId, authorId: who ? U[who]! : null, system: !who, body, createdAt: when, ...extra }).returning({ id: s.message.id });
    return m!.id;
  };
  await say(general.id, "anika", "Morning all! Reminder: studio lunch on Friday, momos are on me 🥟", at(-1, 9, 5));
  await say(general.id, "rohan", "Thanks for the warm welcome everyone. Excited to start on Lumen!", at(-1, 9, 40));
  const q = await say(general.id, "priya", "Who has the Figma seat for the Northwind review? @arjun I think you had it last.", at(0, 9, 12));
  await say(general.id, "arjun", "Yep, releasing it now.", at(0, 9, 20), { parentId: q });
  await say(general.id, "priya", "Thank you 🙏", at(0, 9, 21), { parentId: q });
  const crit = await say(designCh.id, "rina", "Homepage hero v3 is up. Bigger type, calmer colour. Thoughts before I send to Lumen?", at(0, 10, 2));
  await say(designCh.id, "priya", "Much better. Can we try the marigold CTA on the dark band?", at(0, 10, 15));
  await say(designCh.id, "rohan", "Love it. The kerning on the headline is chef's kiss.", at(0, 10, 31));
  await db.insert(s.messageReaction).values([
    { messageId: crit, userId: U.priya!, emoji: "🎉" },
    { messageId: crit, userId: U.anika!, emoji: "👍" },
    { messageId: crit, userId: U.rohan!, emoji: "👍" },
  ]);
  const dm = await mkChannel(`dm-${[U.priya!, U.rina!].sort().join("-")}`, "dm", null, ["priya", "rina"], { isPrivate: true });
  await say(dm.id, "priya", "Can you take the client call at 11 tomorrow? I'm double booked.", at(-1, 17, 40));
  await say(dm.id, "rina", "Sure, send me the agenda.", at(-1, 17, 52));
  await db.insert(s.onCallShift).values([
    { workspaceId: W, userId: U.sam!, startsAt: at(-3, 9), endsAt: at(4, 9) },
    { workspaceId: W, userId: U.arjun!, startsAt: at(4, 9), endsAt: at(11, 9) },
  ]);

  // --- docs and whiteboards (Phase 8) ---
  const para = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
  const heading = (text: string, level = 2) => ({ type: "heading", attrs: { level }, content: [{ type: "text", text }] });
  const bullets = (items: string[]) => ({ type: "bulletList", content: items.map((t) => ({ type: "listItem", content: [para(t)] })) });
  await db.insert(s.doc).values([
    {
      workspaceId: W,
      projectId: P["Website rebuild"],
      title: "Homepage brief",
      content: {
        type: "doc",
        content: [
          heading("Goal"),
          para("A homepage that sells the spring menu in five seconds and gets people to order ahead."),
          heading("Must have"),
          bullets(["Hero with the seasonal drink and one clear button", "Store finder above the fold on phones", "Loads in under 2 seconds on 4G"]),
          heading("Not now"),
          bullets(["Loyalty programme (phase 2)", "Blog redesign"]),
        ],
      },
      version: 1,
      createdBy: U.priya,
      updatedBy: U.rina,
    },
    {
      workspaceId: W,
      projectId: null,
      title: "How we run client kickoffs",
      content: { type: "doc", content: [heading("Before the call"), bullets(["Send the agenda a day ahead", "Book 45 minutes, not an hour"]), heading("On the call"), bullets(["Goals, then constraints, then dates", "Agree who approves what"])] },
      version: 1,
      createdBy: U.anika,
      updatedBy: U.anika,
    },
  ]);
  const { TEMPLATES } = await import("../src/lib/scene");
  await db.insert(s.whiteboard).values([
    { workspaceId: W, projectId: P["Website rebuild"], title: "Spring campaign board", scene: { elements: [], skeleton: TEMPLATES.brainstorm!.elements() }, createdBy: U.rina, clientVisible: true },
    { workspaceId: W, projectId: P["Mobile app v2"], title: "Checkout flow", scene: { elements: [], skeleton: TEMPLATES.userflow!.elements() }, createdBy: U.arjun },
    { workspaceId: W, projectId: null, title: "November retro", scene: { elements: [], skeleton: TEMPLATES.retro!.elements() }, createdBy: U.priya },
  ]);

  // --- Phase 9: a client contact for Lumen Coffee, approvals and a request ---
  const taraId = crypto.randomUUID();
  U.tara = taraId;
  await db.insert(s.user).values({ id: taraId, name: "Tara Lama", email: `tara@${DOMAIN}`, emailVerified: true, image: "/avatars/tara.svg", timezone: "Asia/Kathmandu", skills: [] });
  await db.insert(s.account).values({ id: crypto.randomUUID(), accountId: taraId, providerId: "credential", userId: taraId, password: hash });
  await db.insert(s.membership).values({ workspaceId: W, userId: taraId, roleId: roles.client, clientId: C["Lumen Coffee"], title: "Marketing lead, Lumen Coffee", presence: "offline" });
  await db.insert(s.approval).values([
    { workspaceId: W, projectId: P["Website rebuild"]!, title: "Homepage hero, final version", description: "Bigger type and the calmer cream background we talked about.", status: "pending", requestedBy: U.rina, createdAt: at(-1, 15) },
    { workspaceId: W, projectId: P["Website rebuild"]!, title: "Brand colour tokens for the web", description: "Espresso, cream and the new copper accent.", status: "pending", requestedBy: U.priya, createdAt: at(0, 9) },
    { workspaceId: W, projectId: P["Website rebuild"]!, title: "Sitemap and page list", status: "approved", requestedBy: U.priya, respondedBy: taraId, respondedAt: at(-6, 12), responseComment: "Looks right. Let's keep the wholesale page.", createdAt: at(-8, 10) },
  ]);
  const [reqTask] = await db
    .insert(s.task)
    .values({ workspaceId: W, projectId: P["Website rebuild"]!, statusId: ST["To do"]!, title: "[Client] Menu prices are out of date", description: "The oat milk flat white still shows the old price.", priority: "medium", clientVisible: true, createdBy: taraId })
    .returning({ id: s.task.id });
  await db.insert(s.clientRequest).values({ workspaceId: W, projectId: P["Website rebuild"]!, kind: "change", title: "Menu prices are out of date", body: "The oat milk flat white still shows the old price.", createdBy: taraId, taskId: reqTask!.id, createdAt: at(-2, 14) });

  // --- Phase 10: time logged over the last 12 weeks, and the ideas board ---
  const timeRows: (typeof s.timeEntry.$inferInsert)[] = [];
  for (const [pi, pr] of projects.entries()) {
    if (pr.completedAt) continue;
    pr.members.forEach((m, mi) => {
      for (let w = 0; w < 12; w++)
        for (const d of pi % 2 ? [0] : [0, 2, 3])
          if ((w + mi + pi) % 4 !== 0)
          timeRows.push({ workspaceId: W, projectId: P[pr.name]!, userId: U[m]!, minutes: 60 + ((mi * 37 + w * 23 + d * 11) % 180), startedAt: at(-(w * 7 + d + 1), 10), note: null });
    });
  }
  await db.insert(s.timeEntry).values(timeRows);

  const ideas = [
    ["Studio-wide design token library", "One shared Figma + code token set for every client project.", "planned", "rina", ["priya", "sam", "rohan", "anika"]],
    ["Friday demo hour", "30 minutes every Friday to show what we shipped.", "shipped", "anika", ["priya", "arjun", "sam", "maya", "bikash"]],
    ["Client onboarding checklist in the portal", "Let clients tick off what we need from them (logins, brand files).", "under_review", "maya", ["priya", "arjun"]],
    ["Automated visual regression tests", "Screenshot diffs on every pull request for client sites.", "new", "bikash", ["sam", "arjun", "rina"]],
    ["Quiet mornings", "No meetings before 11 on Tuesdays and Thursdays.", "new", "rohan", ["rina", "sam", "bikash", "maya", "anika", "arjun"]],
    ["Case-study template", "A reusable doc so every finished project becomes a case study.", "parked", "priya", ["anika"]],
    ["Coffee with a client each month", "Informal catch-ups, no agenda.", "under_review", "maya", ["anika", "priya", "rohan"]],
  ] as const;
  for (const [i, [title, body, status, author, voters]] of ideas.entries()) {
    const [row] = await db
      .insert(s.idea)
      .values({ workspaceId: W, title, body, status, authorId: U[author]!, createdAt: at(-(3 + i * 4), 11) })
      .returning({ id: s.idea.id });
    await db.insert(s.ideaVote).values(voters.map((v) => ({ ideaId: row!.id, userId: U[v]! })));
  }

  // --- automations (Phase 7) ---
  await db.insert(s.automation).values([
    {
      workspaceId: W,
      name: "Critical bug → incident room + project lead",
      trigger: "bug.severity_changed",
      conditions: [{ field: "severity", op: "eq", value: "critical" }],
      actions: [
        { type: "post_incident_room", params: {} },
        { type: "notify_project_lead", params: {} },
      ],
      createdBy: U.anika,
    },
    {
      workspaceId: W,
      name: "Unhappy lead → tell the owner",
      trigger: "lead.status_changed",
      conditions: [{ field: "status", op: "eq", value: "not_satisfied" }],
      actions: [{ type: "notify_lead_owner", params: {} }],
      createdBy: U.anika,
    },
    {
      workspaceId: W,
      name: "New critical bug → admins",
      trigger: "bug.created",
      conditions: [{ field: "severity", op: "eq", value: "critical" }],
      actions: [{ type: "notify_role", params: { role: "admin" } }],
      enabled: false,
      createdBy: U.anika,
    },
  ]);

  // --- a few inbox items so the inbox isn't empty on first sign-in ---
  const inbox = [
    ["priya", "mentioned", "Rina mentioned you: “can you review the hero options?”", null, "/chat/design", 2],
    ["priya", "critical_bug", "BUG-142 is critical: Card charged twice on retry", "Mobile app v2", `/bugs?bug=${bugIds[142]}`, 5],
    ["priya", "meeting", "Maya invited you to “Himal Tea · kickoff”", null, "/calendar", 30],
    ["priya", "assigned", "Anika assigned you “Review Rohan’s onboarding checklist”", null, "/my-work", 180],
    ["sam", "assigned", "BUG-139 was assigned to you", "Login fails after password reset", `/bugs?bug=${bugIds[139]}`, 15],
  ] as const;
  for (const [who, kind, title, body, href, minsAgo] of inbox)
    await db.insert(s.notification).values({ workspaceId: W, userId: U[who]!, kind, title, body, href, createdAt: new Date(now.getTime() - minsAgo * 60_000) });

  // --- a pending invite, to try the invite flow ---
  const token = randomBytes(24).toString("base64url");
  await db.insert(s.invite).values({
    workspaceId: W,
    email: `newhire@${DOMAIN}`,
    roleId: roles.member,
    teamId: design!.id,
    token,
    invitedBy: U.anika,
    expiresAt: new Date(now.getTime() + 7 * DAY),
  });

  console.log(
    `✓ ${people.length} staff, ${clientRows.length} clients, ${projects.length} projects, ${taskCount} tasks, ${bugs.length} bugs, 12 leads`,
  );
  console.log(`✓ Sign in: priya@${DOMAIN} / ${PASSWORD} (any staff key works: anika, arjun, rina, sam, rohan, maya, bikash)`);
  console.log(`✓ Client portal: tara@${DOMAIN} / ${PASSWORD} (Lumen Coffee)`);
  console.log(`✓ Try an invite: ${process.env.BETTER_AUTH_URL ?? "http://localhost:3000"}/invite/${token}`);
}

main()
  .then(() => pg.end())
  .catch(async (e) => {
    console.error(e);
    await pg.end();
    process.exit(1);
  });
