# Deploying कर्म थलो

Two supported paths. **A VPS with Docker is the recommended one**: the app keeps a few things running in the background (reminders, digests, emergency escalation, calendar-driven presence) and holds live connections for chat and boards, which suits a long-running server.

| | VPS + Docker (recommended) | Vercel + Neon / Supabase |
|---|---|---|
| Background jobs (reminders, digests, escalation, presence) | Run in the app process | Need an external cron hitting the app; not built in |
| Live updates (chat, boards, toasts) | Server-Sent Events, no extra service | Works, but each connection is a long serverless invocation; check your plan's limits |
| File storage | Any S3 (bundled RustFS, R2, S3, B2…) | Any hosted S3 (R2 is simplest) |
| Cost at studio size | One small server (2 vCPU / 2–4 GB) | Free tiers often enough to try |

---

## 1. VPS with Docker

You need a Linux server with Docker and a domain pointing at it.

```bash
git clone <your repo> karma-thalo && cd karma-thalo
cp .env.example .env.production
```

Edit `.env.production`:

| Variable | Value |
|---|---|
| `BETTER_AUTH_URL` | `https://work.yourstudio.com` (your public URL, no trailing slash) |
| `BETTER_AUTH_SECRET` | `openssl rand -base64 32` |
| `POSTGRES_PASSWORD` | a long random string (used by the bundled Postgres) |
| `S3_ACCESS_KEY`, `S3_SECRET_KEY` | long random strings for the bundled storage, or your R2 / S3 keys |
| `S3_BUCKET`, `S3_REGION` | e.g. `karma-thalo`, `us-east-1` (`auto` for R2) |
| `S3_ENDPOINT` | leave empty for the bundled storage; your R2 / S3 endpoint otherwise |
| Email | see [Email](#email) below. **Without it, nobody receives invites or password resets.** |
| `VAPID_*` | `pnpm vapid` on any machine, paste the pair (enables browser push) |
| `GOOGLE_CLIENT_ID/SECRET` | optional, shows "Continue with Google" |
| `TWILIO_*` | optional, enables SMS / call escalation for emergencies |

Do not set `DATABASE_URL` in this file: `docker-compose.prod.yml` builds it from `POSTGRES_PASSWORD`.

Start it:

```bash
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
```

On every start the app applies pending database migrations, then serves on `127.0.0.1:3000`. Check it: `curl localhost:3000/api/health` → `{"ok":true}`.

Create your workspace and the first Owner (once):

```bash
docker compose -f docker-compose.prod.yml exec app \
  node scripts/create-owner.mjs --workspace "Aayatra Studio" --name "Your Name" --email you@yourstudio.com --timezone Asia/Kathmandu
```

It prints a temporary password once (or set `OWNER_PASSWORD` on the command to choose one). Sign in, change it in Settings → Profile, then invite everyone else from Settings → People.

### HTTPS with Caddy

```caddy
# /etc/caddy/Caddyfile
work.yourstudio.com {
  encode zstd gzip
  reverse_proxy 127.0.0.1:3000 {
    # keep live updates (Server-Sent Events) streaming
    flush_interval -1
  }
}
```

`sudo systemctl reload caddy`. Caddy gets and renews the certificate itself.

### Updating

```bash
git pull
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
```

Migrations run automatically on start.

### Backups

```bash
# database (daily cron is a good idea)
docker compose -f docker-compose.prod.yml exec -T postgres pg_dump -U karma karma_thalo | gzip > backup-$(date +%F).sql.gz
```

Back up the `storagedata` volume too (or rely on your S3 provider's versioning).

---

## 2. Vercel + Neon (or Supabase)

1. Create a Postgres database on Neon or Supabase and copy its connection string (use the **pooled** URL).
2. Create an R2 (or S3) bucket and an access key.
3. Import the repo in Vercel. Set the environment variables from the table above, plus `DATABASE_URL`. Set `BETTER_AUTH_URL` to the Vercel URL or your domain.
4. Run migrations from your machine once per release: `DATABASE_URL=<url> pnpm tsx scripts/migrate.ts`.
5. Create the first Owner: `DATABASE_URL=<url> OWNER_PASSWORD=<pick one> pnpm tsx scripts/create-owner.ts --workspace "…" --name "…" --email …`.
6. Background jobs don't run on serverless by themselves. Until a cron endpoint exists, meeting reminders, digests, lead follow-ups, presence and escalation will only run while some request is being served. For a studio relying on emergency escalation, use the VPS path.

---

## Email

Email goes out for invites, password resets, magic links, meeting invites, reminders, digests and alerts. In development everything lands in **Mailpit** (http://localhost:8025) and nothing reaches real inboxes. That's on purpose.

For real delivery, set **one** of these in `.env.production`:

**Resend** (simplest): create an API key, verify your domain, then

```env
RESEND_API_KEY=re_…
EMAIL_FROM="कर्म थलो <work@yourstudio.com>"
```

**Any SMTP server** (Postmark, SendGrid, Mailgun, Amazon SES, Google Workspace…):

```env
SMTP_HOST=smtp.postmarkapp.com
SMTP_PORT=587
SMTP_USER=…
SMTP_PASS=…
SMTP_SECURE=false        # true only for port 465
EMAIL_FROM="कर्म थलो <work@yourstudio.com>"
```

Gmail / Google Workspace works with `smtp.gmail.com`, port 465, `SMTP_SECURE=true`, and an **app password** (not your normal password; needs 2-step verification).

Then open **Settings → Notifications → Email delivery** and press **Send me a test email**. The card shows whether mail goes to the local test inbox or to a real provider, and shows the provider's error if sending fails.

To keep mail out of spam, set up SPF and DKIM for the sending domain as your provider explains.
