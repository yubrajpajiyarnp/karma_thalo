# Decisions

Each entry: what was decided, why, and how hard it is to undo.

1. **Product name: कर्म थलो** (Devanagari). Used in UI, page titles and docs. Code identifiers, package name and email domain use the romanised `karma-thalo` / `karmathalo` because npm names and URLs need ASCII. Fonts: Space Grotesk and Inter have no Devanagari glyphs, so the type stacks add **Noto Sans Devanagari** as a fallback, which renders the name cleanly in headings and body.
2. **Next.js 16.5 with `cacheComponents` turned off.** The scaffold enables Cache Components + Partial Prefetching. Nearly every screen here reads the session and permission-scoped data, so every route is request-time anyway; the classic dynamic rendering model is simpler and less error-prone. Revisit in Phase 10 for public pages (booking links). Easy to undo.
3. **Postgres on host port 5433**, because 5432 is already used on the dev machine. Change `DATABASE_URL` and the compose port mapping together.
4. **Every timestamp column is `timestamptz`.** postgres.js v4 lets the server type parameters; `timestamptz` avoids its local-time pitfalls, and we store UTC as the brief requires.
5. **IDs are text (`crypto.randomUUID()`)**, matching Better Auth's own tables, so all foreign keys are the same type.
6. **Better Auth tables (`user`, `session`, `account`, `verification`) are hand-written in Drizzle** in `src/server/db/schema/auth.ts`, following Better Auth 1.7's core schema. Extra profile fields (timezone, phone, working hours, skills, photo) live on `user` with defaults, so the adapter never has to know about them.
7. **shadcn/ui pattern without the CLI.** The CLI is interactive; components are hand-written in shadcn's style on top of the `radix-ui` package and `class-variance-authority`, in `src/components/ui`. Same result, no generator step.
8. **Permissions are data.** `permission` strings live in code (`src/server/rbac/permissions.ts`) as the catalogue; which role has which permission is stored in `role_permission` rows that admins can edit. Default roles are seeded per workspace. `can()` is pure and tested; `requirePermission()` loads the member's role for the current workspace and throws.
9. **Tenant isolation:** every domain table has `workspace_id`; every query in `src/server` goes through helpers that take the workspace id from the authenticated membership, never from the client.
10. **Avatars:** seed uses generated SVG avatars (abstract, not real people) served from `/avatars/*.svg`. Real uploads to MinIO + sharp resizing arrive in Phase 1.
11. **Email in dev:** nodemailer → Mailpit (http://localhost:8025). Resend adapter sits behind the same `sendEmail()` interface in Phase 7. Magic links are also printed to the server console in dev.
12. **Animation library:** `motion` (the current name of Framer Motion).
13. **Twilio / SMS / calls:** not wired until Phase 5, and only behind a `Notifier` interface that logs to the console when keys are missing. No real phone numbers are contacted by default.
14. **Local S3 storage is RustFS, not MinIO.** MinIO stopped publishing public Docker images (both Docker Hub and quay.io refuse pulls), so `docker-compose.yml` runs `rustfs/rustfs` (Apache-2.0, S3 API) on the same ports 9000/9001. App code talks plain S3 through `S3_*` variables, so MinIO, R2, S3 or RustFS are interchangeable.
