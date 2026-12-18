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

Email goes out for invites, password resets, magic links, meeting invites, reminders, digests and alerts.

**Gmail SMTP (what this install uses)**

```env
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_SECURE=true                     # TLS from the start; use 587 + false if 465 is blocked
SMTP_USER=your-account@gmail.com
SMTP_PASS=xxxxxxxxxxxxxxxx           # a 16-character App Password, not the account password
MAIL_FROM="कर्म थलो"                  # display name; the address is always SMTP_USER
```

1. Turn on 2-Step Verification for the Google account.
2. Google Account → Security → 2-Step Verification → **App passwords**: create one named "कर्म थलो" and paste it into `SMTP_PASS` (spaces don't matter).
3. Restart the server. It logs in to Gmail at boot and logs one line: `[email] ready: smtp via smtp.gmail.com:465 (TLS)`, or `[email] NOT ready: …` with the reason (wrong App Password, blocked port…). No credentials are logged.

Emails go out **from** the Gmail account with the `MAIL_FROM` name; invite replies go to the admin who sent the invite (Reply-To). Gmail caps sending at about 500 messages a day; a larger team should move to a sending provider (below). If port 465 times out, the app retries once on 587 with STARTTLS and logs a hint to change `.env`.

**Choosing a transport**

| `MAIL_TRANSPORT` | Goes to | Needs |
|---|---|---|
| unset | `smtp` when `SMTP_HOST` names a real server, else `resend` when `RESEND_API_KEY` is set, else `mailpit` in development | |
| `smtp` | Any SMTP server (Gmail, Postmark, SendGrid, Mailgun, Amazon SES…) | `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS` |
| `resend` | Resend's API | `RESEND_API_KEY` |
| `mailpit` | The local test inbox at http://localhost:8025. **Nothing reaches real inboxes.** The e2e tests force this. | `docker compose up -d mailpit` |

With a sending provider (not Gmail) the address in `MAIL_FROM` (`"कर्म थलो <work@yourstudio.com>"`) is used and must be on a domain you verified; for Resend, until the domain is verified it only delivers to your own address (other recipients get a 403, which the invite page shows). `EMAIL_FROM` from older configs is still read as a fallback.

**Check delivery**

- From the shell: `pnpm test-email -- you@example.com` (add `--invite` for a sample invite email; `pnpm email:test` is the same). It logs in first, then prints the server's reply, e.g. `250 2.0.0 OK … gsmtp`, or the exact error with a hint. The recipient and the sender address are printed masked.
- In the app: **Settings → Notifications → Email delivery → Send me a test email**, and the invite page itself, which reports per person whether the server accepted the email and offers **Copy link** when it didn't. Pending invites have **Resend** next to **Revoke**.
- The server log has one line per email: `[email] sent via smtp to=*@domain id=… response="250 …"` or `[email] send failed transport=… status=… code=… to=*@domain: <server message>`.

To keep mail out of spam, publish SPF, DKIM (and ideally DMARC) records for the sending domain as your provider explains.
