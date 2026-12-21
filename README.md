# कर्म थलो

The whole studio in one place: projects with stages and owners, a live portfolio dashboard, Kanban boards and timelines, bugs and QA, a shared calendar with client leads and booking links, team chat with a one-tap **emergency room**, whiteboards, docs and files, a client portal with approvals, an ideas board, reports, and alerts for everything. Aayatra theme, light and dark, works on a phone and installs as an app.

![Home dashboard](docs/screenshots/dashboard.png)

| | |
|---|---|
| ![Project board](docs/screenshots/board.png) | ![Reports](docs/screenshots/reports.png) |
| ![Client portal](docs/screenshots/portal.png) | ![Ideas board](docs/screenshots/ideas.png) |
| ![Dark mode](docs/screenshots/dashboard-dark.png) | ![Team chat](docs/screenshots/chat.png) |

<img src="docs/screenshots/mobile-home.png" alt="Home on a phone" width="260">

## Run it locally

Needs Node 22+, pnpm 10 and PostgreSQL 17. No Docker.

```bash
brew install postgresql@17 && brew services start postgresql@17      # once, on a Mac
psql -d postgres -c "create role karma login password 'karma'" -c "create database karma_thalo owner karma"
cp .env.example .env          # then set BETTER_AUTH_SECRET (openssl rand -base64 32)
pnpm i
pnpm db:migrate
pnpm db:seed                  # demo workspace; prints an invite link to try
pnpm dev                      # http://localhost:3000
```

Demo sign-ins all use the password `demo-password-123`:

| Who | Email | Role |
|---|---|---|
| Priya | `priya@karmathalo.test` | Admin |
| Anika | `anika@karmathalo.test` | Owner |
| Arjun | `arjun@karmathalo.test` | Project manager |
| Maya | `maya@karmathalo.test` | Sales |
| Bikash | `bikash@karmathalo.test` | QA |
| Rina, Sam, Rohan | `rina@…`, `sam@…`, `rohan@…` | Members |
| Tara (Lumen Coffee) | `tara@karmathalo.test` | Client: sees only the client portal |

**Email** goes out through Gmail SMTP when `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS` (an App Password) and `MAIL_FROM` are set in `.env`; check with `pnpm test-email -- you@example.com` (see [docs/deploy.md#email](docs/deploy.md#email)). Without SMTP settings, development mail is saved as files in `.mail-outbox/` and reaches nobody. `pnpm test:e2e` always does that, on its own server at port 3100. Uploaded files live in `storage/` (set `STORAGE_DIR` to move them).

## What's in it

- **Home**: critical banner, portfolio numbers and value, running projects with the current step and its owner, my tasks today (in my own time zone), today's meetings, who's in, announcements with high fives.
- **Projects**: stages with owners, Kanban with WIP limits, list, table, timeline (Gantt with dependencies), calendar, files, activity; templates, subtasks, checklists, time tracking, saved views.
- **People**: directory with photos, roles, teams, workload and skills; invites in under a minute; presence that follows the calendar (in a meeting, on leave); per-person track record.
- **Calendar**: team calendar, meetings with `.ics` invites and reminders, recurring events, leave, client leads with follow-ups, public booking links.
- **Chat**: channels, threads, DMs, mentions, and the emergency room: one tap raises an incident, alerts everyone, escalates if nobody acknowledges (SMS / calls when Twilio is configured).
- **Bugs & QA**: severity tiles, filters, CSV export, test cases, suites and runs; a failed test opens a prefilled bug.
- **Whiteboards & docs**: Excalidraw boards with live sync, templates, sticky → task, share links; Tiptap docs with autosave, version history and conflict handling; a file library with versions.
- **Client portal**: progress and milestones, approvals, bug / change / idea requests that become tasks, shared files, boards, meetings and emergency updates. Clients never see internal comments or other clients.
- **Ideas**: vote, move through New → Under review → Planned → Shipped / Parked, turn into a task or a project.
- **Reports**: throughput, cycle time, workload and overdue by person, burndown per project, time logged by client and project, project value by state, lead pipeline, bugs by severity, emergencies and time to resolve. Every section exports CSV.
- **Notifications**: inbox, live toasts, email, browser push, per-kind preferences, do-not-disturb, daily or weekly digests, an automation builder, and an audit log.
- **Everywhere**: ⌘K / Ctrl+K palette and shortcuts, light and dark mode, phone layouts, installable app (PWA) with an offline page, WCAG AA contrast checked automatically.

## Deploy

On **cPanel** (Setup Node.js App + PostgreSQL): `pnpm build:cpanel` makes `dist-cpanel.zip`; upload it, set the environment, add one cron job. Step by step in **[docs/deploy.md](docs/deploy.md)**, along with any plain Linux server (Node + PM2).

## Scripts

| Command | What it does |
|---|---|
| `pnpm dev` / `pnpm build` / `pnpm start` | Next.js |
| `pnpm build:cpanel` | Production build packaged for cPanel: `dist-cpanel.zip` (startup file `app.js`) |
| `pnpm db:generate` / `pnpm db:migrate` | Drizzle migrations (committed in `drizzle/`) |
| `pnpm db:seed` | Reset and seed the demo workspace |
| `pnpm test` | Vitest unit tests |
| `pnpm test:e2e` | Playwright end-to-end and accessibility tests (starts its own server on :3100 with emails saved to `.mail-outbox-e2e/`; needs a seeded DB) |
| `pnpm lint` / `pnpm typecheck` / `pnpm format` | Quality gates (also run by the pre-commit hook) |
| `pnpm vapid` | Generate a web-push key pair |
| `pnpm test-email -- you@example.com [--invite]` | Log in to the mail server, send one email and print the server's reply (`email:test` is the same) |
| `pnpm tsx scripts/icons.ts` / `scripts/avatars.ts` | Regenerate app icons / demo avatars |

## Layout

```
src/app/               routes: (app) signed-in shell, (auth) sign-in and password reset, portal, invite, book, share
src/modules/<module>/  components and server code (queries, actions) per module
src/components/ui/     shared UI (Aayatra theme)
src/components/shell/  sidebar, top bar, command palette, toasts
src/lib/               pure helpers (tested): permissions maths, schedules, reports, scenes, CSV
src/server/            db + schema, auth, session, rbac, email, realtime, jobs
src/styles/tokens.css  all colour tokens
drizzle/               SQL migrations
scripts/               seed, migrate, create-owner, icons, avatars, vapid
docs/                  deploy guide, design system, screenshots
```

[PLAN.md](PLAN.md) lists every phase and what's deliberately stubbed; [DECISIONS.md](DECISIONS.md) explains why things are the way they are.
