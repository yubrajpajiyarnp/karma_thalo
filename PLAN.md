# कर्म थलो — Build plan

Work platform for an agency/studio team (Aayatra theme). Source brief: `../team-studio-claude-code-prompt.md`.
Approved screens: `docs/reference-screens/*.dc.html` (copied from the design canvas).

Status legend: [x] done · [~] partly done · [ ] not started

---

## Phase 0 — Foundation

- [x] P0-01 Next.js 16 (App Router, TS strict), pnpm, Tailwind v4, ESLint, Prettier
- [x] P0-02 `docker-compose.yml`: Postgres 17 (port 5433), MinIO, Mailpit
- [x] P0-03 `.env.example` documenting every variable
- [x] P0-04 Drizzle setup, core schema, committed migrations
- [x] P0-05 Better Auth: email + password, magic link (Mailpit in dev), Google OAuth when keys exist
- [x] P0-06 Invite tokens table + accept-invite flow (full invite UI is Phase 1)
- [x] P0-07 RBAC: `resource:action` permissions, default roles seeded, one `can()` helper, `requirePermission()` for server code
- [x] P0-08 Permission-matrix unit tests, incl. cross-workspace read that must fail
- [x] P0-09 Aayatra tokens (`src/styles/tokens.css`), Tailwind theme, light + dark
- [x] P0-10 `/design` route showing every base component in light and dark
- [x] P0-11 App shell: sidebar, top bar, Raise-emergency button, Cmd/Ctrl+K palette, single-key shortcuts (C, /, G H, ?)
- [x] P0-12 Seed script: demo workspace, 8 staff with generated avatars, clients, projects with stages, tasks, bugs, leads, incident, announcement
- [x] P0-13 Playwright happy path: sign in → dashboard
- [x] P0-14 Husky pre-commit (lint, typecheck, unit tests) + GitHub Actions CI (lint, typecheck, unit, migrate, seed, build, E2E)

**Phase 0 demo note (verified 18 Dec 2026):** 144 unit tests and 3 Playwright tests pass; `pnpm build` passes; invite link → new member lands on a scoped dashboard (no projects, no money).

Demo (now without Docker, see README): `pnpm i && pnpm db:migrate && pnpm db:seed && pnpm dev`, then sign in as `priya@karmathalo.test` / `demo-password-123`.

## Phase 1 — People & photos ✓ (ef06cf4)
- [x] P1-01 Invite single + CSV, role/team/start date, rate limited
- [x] P1-02 Onboarding: name, photo upload + circle crop, timezone, working hours, emergency phone
- [x] P1-03 Uploads to S3 (RustFS in dev); sharp resize to 64/128/256
- [x] P1-04 Welcome checklist
- [x] P1-05 Directory with photo cards, workload, skills
- [~] P1-06 Presence (online / meeting / leave / new): people set it themselves; not yet automatic
- [x] P1-07 Deactivate + reassign open work

## Phase 2 — Projects, stages & Kanban ✓ (4ee4f94)
- [x] P2-01 Portfolio page (cards / table)
- [x] P2-02 Project stages editor with step owners; owner-change notification
- [x] P2-03 Board (dnd-kit), list, table views; WIP limits, swimlanes, quick add
- [x] P2-04 Task side panel: description, checklist, dates, estimate, timer, deps, custom fields, attachments
- [x] P2-05 Comments with @mentions, activity log, My Work, saved views, recurring tasks, templates

## Phase 3 — Home dashboard ✓
- [x] P3-01 Critical banner, greeting, portfolio numbers, running-projects table, team today, announcement, on live tasks and meetings (recurring meetings expanded)
- [x] P3-02 Member-scoped variant: members see only their projects and never money

## Phase 4 — Calendar, meetings & client leads ✓ (6a28f52)
- [x] P4-01 Layered calendar: day/week/month/agenda + Team view
- [x] P4-02 Client lead form, calendar row, "Leads this week" table, convert to client + project
- [x] P4-03 Meetings, availability, free/busy, ICS invites, reminders (Phase 7 jobs)
- [x] P4-04 Booking links (public, no account), personal ICS feed

## Phase 5 — Chat & emergency room ✓ (e0b69fa)
- [x] P5-01 Realtime server: SSE + Postgres LISTEN/NOTIFY instead of Socket.IO (DECISIONS #16)
- [x] P5-02 Channels, threads, DMs, unread, reactions, message → task
- [x] P5-03 Incidents, @here alerts, acknowledgements, escalation via the `escalation` interface (Twilio off without keys), on-call rotation, checklist, post-mortem draft

## Phase 6 — Bugs & QA ✓
- [x] P6-01 Bug list with severity tiles + filters (status, project, search, mine), detail panel, CSV export
- [x] P6-02 Test cases, suites, runs; failed result → prefilled bug, linked to the result
- [x] P6-03 Critical bug → banner + one-click incident

## Phase 7 — Notifications & automations ✓
- [x] P7-01 Inbox (unread / all / archived; J/K/E/U keys), live toasts, email (SMTP or Resend), web push (service worker + VAPID), per-kind preferences, do-not-disturb, daily/weekly digests at 8am local
- [x] P7-02 Automation builder (when → if → then), run counts, seeded examples
- [x] P7-03 Reminder jobs: 15 min before meetings (recurring included), lead follow-ups when due
- [x] P7-04 Audit log with filters; CSV exports are logged

## Phase 8 — Whiteboards & docs ✓
- [x] P8-01 Excalidraw boards per project with live sync (scene merge over SSE, DECISIONS #17), presence, templates (brainstorm, retro, user flow, moodboard), sticky → task with links back, PNG/SVG export, read-only share links, client-visible flag
- [x] P8-02 Tiptap docs with autosave, live updates and conflict choice (DECISIONS #24), version history with restore; file library with versions and client sharing (DECISIONS #25)

## Phase 9 — Client portal ✓
- [x] P9-01 Portal at `/portal` for client contacts: progress per project, milestone steps, approvals (approve / ask for changes with a note), bug / change / idea requests that land as `[Client]` tasks, client-visible files and boards, meetings with join links and a booking link, shared emergency updates, times in the viewer's timezone
- [x] P9-02 Staff `/clients`: client list, detail with approvals, requests, contacts, invites for client contacts, emergency updates for the client, read-only portal preview (`/portal?client=…`)
- [x] P9-03 Client contacts can't open staff pages (redirect to `/portal`) or any file that isn't shared with their client (DECISIONS #26, #27)

## Phase 10 — Ideas, reports & polish ✓
- [x] P10-01 Ideas board: votes, New → Under review → Planned → Shipped / Parked, turn into a task or project (DECISIONS #30)
- [x] P10-02 Reports: throughput, cycle time, workload / overdue, burndown per project, time by client and project, value by state, lead pipeline, bugs by severity (small multiples), emergencies; CSV per section (logged); per-person track record (DECISIONS #29)
- [x] P10-03 Timeline / Gantt (built with projects in Phase 2), dark mode (Phase 0) — re-checked
- [x] P10-04 PWA: manifest, icons, service worker with offline page (DECISIONS #31)
- [x] P10-05 Accessibility pass: axe scan of 15 staff screens in light + dark and the portal, all serious issues fixed (accent deepened to AA, DECISIONS #32); responsive pass at 390 px with a test
- [x] P10-06 Stubs closed: "today" in each member's time zone, calendar-driven presence (DECISIONS #28), project-scoped sidebar critical count
- [x] P10-07 Password reset by email; email delivery card with a test send
- [x] P10-08 Production Dockerfile (standalone), `docker-compose.prod.yml`, migrations on start, `create-owner`, `/api/health`, deploy guide, README with screenshots (DECISIONS #33)

---

## Mocked / stubbed (no silent stubs)

| Where | What | Real in |
|---|---|---|
| SMS and phone escalation | Logged to the console and the incident timeline until Twilio keys are set | When keys exist |
| Real email delivery | Dev mail goes to Mailpit; production needs SMTP or Resend settings (docs/deploy.md#email) | At deploy |
| Background jobs on serverless | Jobs run inside a long-running server; a Vercel deploy would need an external cron (docs/deploy.md) | If deployed serverless |
| Presence "offline" | Presence follows the calendar and manual choice; it isn't set from browser inactivity | Later |
