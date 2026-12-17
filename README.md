# कर्म थलो

The whole studio in one place: projects with stages and owners, a live portfolio dashboard, bugs, calendar and client leads, chat with a one-tap emergency room, client portal, whiteboards and alerts. Aayatra theme.

Status: **Phase 0 (foundation) done**, with the home dashboard built early on seeded data. See [PLAN.md](PLAN.md) for every phase and [DECISIONS.md](DECISIONS.md) for why things are the way they are.

## Run it

Needs Node 22+, pnpm 10, Docker.

```bash
cp .env.example .env          # then set BETTER_AUTH_SECRET (openssl rand -base64 32)
docker compose up -d          # Postgres :5433, S3 storage :9000, Mailpit :8025
pnpm i
pnpm db:migrate
pnpm db:seed                  # demo workspace; prints an invite link to try
pnpm dev                      # http://localhost:3000
```

Sign in as `priya@karmathalo.test` / `demo-password-123` (Admin). Other demo staff use the same password: `anika` (Owner), `arjun` (PM), `maya` (Sales), `bikash` (QA), `rina`, `sam`, `rohan` (Members), all `@karmathalo.test`. Magic-link emails land in Mailpit at http://localhost:8025.

## What works now

- Email + password and magic-link sign-in; Google appears when `GOOGLE_CLIENT_ID/SECRET` are set (read at build time for the static sign-in page).
- Invite links: `/invite/<token>` creates the account and membership with the invited role.
- Roles and permissions as data, one `can()` check, 144 permission-matrix tests including cross-workspace reads.
- App shell: sidebar, top bar, Raise-emergency button, ⌘K / Ctrl+K palette, shortcuts (`/`, `C`, `G` then `H`, `?`), light/dark mode, mobile nav.
- Home dashboard: critical banner, portfolio numbers, running projects with current step and step owner, my tasks today, today's meetings, team today, pinned announcement with high fives. Members see only their projects; project value only shows to Owner, Admin, PM and Sales.
- `/design`: every base component in light and dark.

## Scripts

| Command | What it does |
|---|---|
| `pnpm dev` / `pnpm build` / `pnpm start` | Next.js |
| `pnpm db:generate` / `pnpm db:migrate` | Drizzle migrations (committed in `drizzle/`) |
| `pnpm db:seed` | Reset + seed the demo workspace |
| `pnpm test` | Vitest unit tests |
| `pnpm test:e2e` | Playwright (needs a seeded DB) |
| `pnpm lint` / `pnpm typecheck` / `pnpm format` | Quality gates (also run by the pre-commit hook and CI) |

## Layout

```
src/app/              routes: (app) signed-in shell, (auth) sign-in, invite, design
src/modules/<module>/ components, server (queries, actions), tests per module
src/components/ui/    shared UI (Aayatra theme)
src/components/shell/ sidebar, top bar, command palette
src/server/           db + schema, auth, session, rbac, email
src/styles/tokens.css all colour tokens
docs/                 design-system.md, reference-screens/ (approved designs)
```
