# Deploying कर्म थलो

No Docker. The app is one Node.js process plus a PostgreSQL 17 database; uploaded files are kept
on disk. **cPanel** (Setup Node.js App + PostgreSQL Databases) is the main path; any Linux
server with Node and PostgreSQL works the same way.

**Pick a host with servers close to your team.** Every click and every chat message makes a round
trip to the server. For a team in Nepal, a server in Singapore or Mumbai answers in 50–80 ms; one
in the US or Europe takes 250–350 ms per trip, and that's what makes an app feel slow.

---

## 1. cPanel

You need a cPanel account with **Setup Node.js App** (Node 20.9 or newer, 22 preferred) and
**PostgreSQL Databases**, about 1 GB of memory for the app, and a domain or subdomain.

### Build the package (on your computer)

```bash
pnpm i
pnpm build:cpanel        # → dist-cpanel.zip (about 20 MB, everything included; no npm install on the server)
```

### Create the database

cPanel → **PostgreSQL Databases**:

1. Create a database, e.g. `karma` (cPanel adds your account prefix: `cpuser_karma`).
2. Create a user, e.g. `karmaapp` (→ `cpuser_karmaapp`) with a long password.
3. Add the user to the database with **All privileges**.

Your connection string is
`postgres://cpuser_karmaapp:PASSWORD@localhost:5432/cpuser_karma`.
If the password has symbols like `@ : / # ?`, write them URL-encoded (`@` → `%40`), or use a
letters-and-digits password.

### Create the Node.js app

cPanel → **Setup Node.js App** → **Create Application**:

| Field | Value |
|---|---|
| Node.js version | 22 (or the newest 20.x/22.x offered) |
| Application mode | Production |
| Application root | `karma-thalo` |
| Application URL | your domain or subdomain, e.g. `work.yourstudio.com` |
| Application startup file | `app.js` |

Click **Create**, then **Stop App** for now.

### Upload

cPanel → **File Manager** → open the `karma-thalo` folder → **Upload** `dist-cpanel.zip` →
select it → **Extract** (into the same folder). You should see `app.js`, `server.js`,
`node_modules`, `drizzle`, `scripts`, `public`. Don't click "Run NPM Install": the package
already holds everything it needs, built for Linux.

### Environment variables

In the app's page under **Environment variables** (or in a `.env` file next to `app.js`,
permissions 600), add:

| Variable | Value |
|---|---|
| `DATABASE_URL` | the connection string above |
| `BETTER_AUTH_URL` | `https://work.yourstudio.com` (your public URL, no trailing slash) |
| `BETTER_AUTH_SECRET` | 32+ random characters: `openssl rand -base64 32` |
| `CRON_SECRET` | 24+ random characters: `openssl rand -hex 24` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | see [Email](#email) |
| `STORAGE_DIR` | optional; default is `../karma-thalo-storage`, beside the app folder and outside `public_html`, so uploads survive updates |
| `VAPID_*`, `GOOGLE_CLIENT_*`, `TWILIO_*` | optional, as in `.env.example` |

Click **Start App** (or **Restart**). On every start the app applies pending database
migrations, then serves. Open your URL: you should get the sign-in page, and
`https://work.yourstudio.com/api/health` should answer `{"ok":true}`.

### First account

Open cPanel → **Terminal** (or SSH). The Node.js App page shows a command at the top to enter the
app's environment; run it, then:

```bash
cd ~/karma-thalo
node scripts/create-owner.mjs --workspace "Aayatra Studio" --name "Your Name" --email you@yourstudio.com --timezone Asia/Kathmandu
```

It prints a temporary password once (or set `OWNER_PASSWORD=…` before the command to choose
one). Sign in, change it in Settings → Profile, and invite everyone from Settings → People.

### Background jobs (cron)

Reminders, digests, lead follow-ups, presence and emergency escalation run on a schedule.
cPanel stops a Node app that nobody is using, so a cron job runs them. cPanel → **Cron Jobs** →
Common settings "Once Per Minute", command:

```bash
curl -fsS -H "Authorization: Bearer YOUR_CRON_SECRET" https://work.yourstudio.com/api/cron >/dev/null
```

This also keeps the app awake, so the first visitor of the morning doesn't wait for it to start.

### HTTPS

cPanel → **SSL/TLS Status** → run AutoSSL for the domain, then turn on **Force HTTPS Redirect** in
Domains.

### Updating

`pnpm build:cpanel` again, upload the new zip to `karma-thalo`, Extract (overwrite), then
**Restart** in Setup Node.js App. Migrations run on start. Uploads are kept in the storage folder,
outside the app folder.

### Backups

- Database: cPanel → **Backup** includes PostgreSQL databases, or **phpPgAdmin** → Export.
- Files: the storage folder (`~/karma-thalo-storage` by default); download it or include it in
  your cPanel backups.

### If something's wrong

| What you see | Why, and what to do |
|---|---|
| "Application error" / 503 right after start | Look at the app's log (Setup Node.js App shows its location; often `stderr.log` in the app folder). `migrations failed` means `DATABASE_URL` is wrong or the user lacks privileges. |
| Chat messages arrive a second or two late | The host buffers live streams; the app noticed and switched to checking every 2 s. Ask the host to disable response buffering for the app (nginx `proxy_buffering off` / LiteSpeed "no buffer") for instant delivery. |
| The app stops or restarts under load | Memory limit: check cPanel → **Resource Usage**. The app needs about 300–500 MB. |
| Avatars fail to upload | The package's image library is for Linux x64. On an ARM server, build the package on an ARM Linux machine. |
| No emails | Check the log for `[email] NOT ready` and see [Email](#email). |
| Sign-in accepts the password but returns to the sign-in page | The site was opened with `http://` while `BETTER_AUTH_URL` is `https://`: browsers drop the secure sign-in cookie. Turn on **Force HTTPS Redirect** (above). Sign-in works from any device and any address the site answers on (www or not); no device is remembered or required. |

---

## 2. Any Linux server (no cPanel)

Node 22, PostgreSQL 17 (`apt install postgresql`), and a reverse proxy for HTTPS.

```bash
pnpm build:cpanel                         # on your computer; copy dist-cpanel.zip to the server
unzip dist-cpanel.zip -d ~/karma-thalo && cd ~/karma-thalo
cp /path/to/your.env .env                 # same variables as the cPanel table
npm i -g pm2
PORT=3000 pm2 start app.js --name karma-thalo && pm2 save && pm2 startup
```

nginx in front: `proxy_pass http://127.0.0.1:3000;` and, for live updates,
`proxy_buffering off;` on `/api/realtime`. Add the same cron line as above (`crontab -e`).

---

## Why not Vercel

The app was slow on Vercel for reasons the code can't fix there: Vercel runs it in the US by
default (300 ms+ from Nepal per request, several per page), every request may start a fresh
"cold" function, live chat connections are cut off after a short time, and background jobs
don't run. A single Node process near your users (cPanel or a server in Singapore / Mumbai)
avoids all four.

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
| unset | `smtp` when `SMTP_HOST` names a real server, else `resend` when `RESEND_API_KEY` is set, else `outbox` in development | |
| `smtp` | Any SMTP server (Gmail, Postmark, SendGrid, Mailgun, Amazon SES…) | `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS` |
| `resend` | Resend's API | `RESEND_API_KEY` |
| `outbox` | JSON files in `MAIL_OUTBOX_DIR` (default `.mail-outbox`). **Nothing reaches real inboxes.** The e2e tests force this. | nothing |

With a sending provider (not Gmail) the address in `MAIL_FROM` (`"कर्म थलो <work@yourstudio.com>"`) is used and must be on a domain you verified; for Resend, until the domain is verified it only delivers to your own address (other recipients get a 403, which the invite page shows). `EMAIL_FROM` from older configs is still read as a fallback.

**Check delivery**

- From the shell: `pnpm test-email -- you@example.com` (add `--invite` for a sample invite email; `pnpm email:test` is the same). It logs in first, then prints the server's reply, e.g. `250 2.0.0 OK … gsmtp`, or the exact error with a hint. The recipient and the sender address are printed masked.
- In the app: **Settings → Notifications → Email delivery → Send me a test email**, and the invite page itself, which reports per person whether the server accepted the email and offers **Copy link** when it didn't. Pending invites have **Resend** next to **Revoke**.
- The server log has one line per email: `[email] sent via smtp to=*@domain id=… response="250 …"` or `[email] send failed transport=… status=… code=… to=*@domain: <server message>`.

To keep mail out of spam, publish SPF, DKIM (and ideally DMARC) records for the sending domain as your provider explains.
