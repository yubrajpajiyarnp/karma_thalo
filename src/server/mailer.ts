// Email transport core. No "server-only" import so scripts (scripts/send-test-email.ts) and unit
// tests can use it; app code imports it through src/server/email.ts.
//
// Which transport is used (MAIL_TRANSPORT):
//   smtp     any SMTP server, e.g. Gmail: SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASS
//   resend   Resend HTTP API: RESEND_API_KEY
//   outbox   writes each email as a JSON file in MAIL_OUTBOX_DIR (default .mail-outbox): nothing
//            reaches real inboxes. Used by the e2e tests and by development without SMTP settings.
// Unset: smtp when SMTP_HOST names a real server, else resend when RESEND_API_KEY is set,
// else smtp in production (reported as a config problem) and outbox in development.
//
// Sender: MAIL_FROM gives the display name ("कर्म थलो" or "कर्म थलो <x@y>"); with SMTP auth the
// address is SMTP_USER, because Gmail rewrites any other From to the signed-in account.
// EMAIL_FROM (a full "Name <address>") is still read as a fallback.
import nodemailer, { type Transporter } from "nodemailer";

export type EmailMessage = {
  to: string;
  subject: string;
  text: string;
  html?: string;
  /** Where replies go, e.g. the admin who sent an invite. */
  replyTo?: string;
  ics?: { method: "REQUEST" | "CANCEL" | "PUBLISH"; content: string };
};

export type TransportKind = "outbox" | "smtp" | "resend";

export type SendResult =
  | { ok: true; transport: TransportKind; id: string | null; /** SMTP server reply, e.g. "250 2.0.0 OK … gsmtp". */ response?: string }
  | { ok: false; transport: TransportKind | null; error: string; status?: number; code?: string };

type Env = Record<string, string | undefined>;

export type TransportConfig = {
  kind: TransportKind;
  /** "Name <address>", for display and for Resend. */
  from: string;
  fromName: string;
  fromAddress: string;
  /** host:port or API host, for display. Never contains credentials. */
  target: string;
  /** Set when the config can't work, e.g. MAIL_TRANSPORT=resend without a key. */
  problem: string | null;
};

const KINDS: TransportKind[] = ["outbox", "smtp", "resend"];

const DEFAULT_NAME = "कर्म थलो";
const DEFAULT_ADDRESS = "no-reply@karmathalo.test";

/** "Name <a@b>" → {name, address}; "Name" → {name}; "a@b" → {address}. */
export function parseMailbox(v: string | undefined): { name?: string; address?: string } {
  const s = (v ?? "").trim();
  if (!s) return {};
  const m = /^(.*?)\s*<([^<>\s]+@[^<>\s]+)>$/.exec(s);
  if (m) return { name: m[1]!.replace(/^"|"$/g, "").trim() || undefined, address: m[2] };
  if (/^[^@\s]+@[^@\s]+$/.test(s)) return { address: s };
  return { name: s.replace(/^"|"$/g, "") };
}

/** The old local test inbox (Mailpit on localhost:1025) in SMTP_HOST is not a real mail server. */
const isCatcher = (env: Env) => /^(localhost|127\.0\.0\.1|mailpit)$/.test(env.SMTP_HOST ?? "") && smtpPort(env) === 1025;
export const outboxDir = (env: Env = process.env) => env.MAIL_OUTBOX_DIR || ".mail-outbox";
const smtpPort = (env: Env) => Number(env.SMTP_PORT || 587);
/** SMTP_SECURE=true means TLS from the first byte (port 465); false means STARTTLS (587). Unset: by port. */
const smtpSecure = (env: Env) => (env.SMTP_SECURE ? env.SMTP_SECURE.trim().toLowerCase() === "true" : smtpPort(env) === 465);

/** Pure: decide the transport from the environment (tested in mailer.test.ts). */
export function resolveTransport(env: Env = process.env): TransportConfig {
  const asked = env.MAIL_TRANSPORT?.trim().toLowerCase();
  const production = env.NODE_ENV === "production";
  let kind: TransportKind;
  let problem: string | null = null;

  if (asked && (KINDS as string[]).includes(asked)) kind = asked as TransportKind;
  else {
    if (asked) problem = `MAIL_TRANSPORT="${asked}" isn't one of ${KINDS.join(", ")}.`;
    if (env.SMTP_HOST && !isCatcher(env)) kind = "smtp";
    else if (env.RESEND_API_KEY) kind = "resend";
    else kind = production ? "smtp" : "outbox";
  }

  const legacy = parseMailbox(env.EMAIL_FROM);
  const named = parseMailbox(env.MAIL_FROM);
  const fromName = named.name || legacy.name || DEFAULT_NAME;
  const fromAddress = (kind === "smtp" && env.SMTP_USER?.includes("@") ? env.SMTP_USER : undefined) || named.address || legacy.address || DEFAULT_ADDRESS;
  const from = `${fromName} <${fromAddress}>`;
  const base = { kind, from, fromName, fromAddress };

  if (kind === "outbox") {
    const target = `${outboxDir(env)}/ (local files)`;
    if (production && !problem) problem = "MAIL_TRANSPORT=outbox in production: emails are saved to files, not sent to people.";
    return { ...base, target, problem };
  }
  if (kind === "resend") {
    if (!env.RESEND_API_KEY) problem ??= "MAIL_TRANSPORT=resend but RESEND_API_KEY is empty.";
    return { ...base, target: "api.resend.com", problem };
  }
  if (!env.SMTP_HOST) problem ??= "No mail server is configured: set SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER and SMTP_PASS.";
  else if (isCatcher(env)) problem ??= "SMTP_HOST points at the old local test inbox (localhost:1025); set your provider's SMTP host.";
  else if (!env.SMTP_USER || !env.SMTP_PASS) problem ??= "SMTP_USER or SMTP_PASS is empty; the mail server will refuse to send.";
  return { ...base, target: `${env.SMTP_HOST ?? "?"}:${smtpPort(env)}${smtpSecure(env) ? " (TLS)" : " (STARTTLS)"}`, problem };
}

/** "someone@gmail.com" → "*@gmail.com": enough to debug delivery, without logging the address. */
export function maskEmail(email: string) {
  const at = email.lastIndexOf("@");
  return at > 0 ? `*${email.slice(at)}` : "*";
}

type SmtpOpts = { port: number; secure: boolean };
const timeouts = { connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000 };
const smtpCache = new Map<string, Transporter>();
/** Set once port 465 timed out and 587 worked: later sends in this process go straight to 587. */
let smtpFallback: SmtpOpts | null = null;

function smtpTransport(env: Env, opts?: SmtpOpts): Transporter {
  const o = opts ?? smtpFallback ?? { port: smtpPort(env), secure: smtpSecure(env) };
  const key = `${o.port}:${o.secure}`;
  let t = smtpCache.get(key);
  if (t) return t;
  t = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: o.port,
    secure: o.secure,
    requireTLS: !o.secure,
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS ?? "" } : undefined,
    ...timeouts,
  });
  smtpCache.set(key, t);
  return t;
}

type SmtpError = Error & { code?: string; responseCode?: number; response?: string; errors?: Error[] };

/** nodemailer errors carry code (EAUTH, ECONNECTION, ETIMEDOUT…), responseCode (535…) and response (server text). */
function smtpFailure(kind: "smtp", err: unknown): Extract<SendResult, { ok: false }> {
  // Connecting to "localhost" tries IPv6 and IPv4; Node then throws an AggregateError with an empty message.
  const e = err as SmtpError;
  const inner = e.errors?.map((x) => x.message).filter(Boolean).join("; ");
  return { ok: false, transport: kind, error: (e.response || e.message || inner || "SMTP error").slice(0, 300), status: e.responseCode, code: e.code };
}

/** Port 465 blocked (some networks do): worth one try on 587 with STARTTLS. */
function shouldTry587(kind: string, env: Env, err: unknown) {
  const e = err as SmtpError;
  return kind === "smtp" && !smtpFallback && smtpPort(env) === 465 && ["ETIMEDOUT", "ECONNECTION", "ESOCKET", "ECONNREFUSED"].includes(e.code ?? "") && !e.responseCode;
}
const PORT_587: SmtpOpts = { port: 587, secure: false };

async function viaSmtp(kind: "smtp", cfg: TransportConfig, { ics, ...m }: EmailMessage, env: Env): Promise<SendResult> {
  const mail = {
    from: { name: cfg.fromName, address: cfg.fromAddress },
    ...m,
    ...(ics ? { icalEvent: { method: ics.method, filename: "invite.ics", content: ics.content } } : {}),
  };
  const send = async (opts?: SmtpOpts): Promise<SendResult> => {
    const info = await smtpTransport(env, opts).sendMail(mail);
    // A server can accept the message but refuse this recipient.
    if (info.rejected?.length) return { ok: false, transport: kind, error: `The server refused the recipient: ${String(info.response ?? "").slice(0, 300)}`, code: "EENVELOPE" };
    return { ok: true, transport: kind, id: info.messageId ?? null, response: info.response };
  };
  try {
    return await send();
  } catch (err) {
    if (!shouldTry587(kind, env, err)) return smtpFailure(kind, err);
    console.warn(`[email] ${env.SMTP_HOST}:465 failed (${(err as SmtpError).code}); retrying on port 587 with STARTTLS`);
    try {
      const r = await send(PORT_587);
      if (r.ok) {
        smtpFallback = PORT_587;
        console.warn("[email] port 587 works where 465 doesn't: set SMTP_PORT=587 and SMTP_SECURE=false in .env");
      }
      return r;
    } catch (err2) {
      return smtpFailure(kind, err2);
    }
  }
}

/** Save the email as JSON (outbox transport). Tests read these files instead of a mail server. */
async function viaOutbox(cfg: TransportConfig, msg: EmailMessage, env: Env): Promise<SendResult> {
  const { mkdir, writeFile } = await import("node:fs/promises");
  const path = await import("node:path");
  const dir = path.resolve(/* turbopackIgnore: true */ process.cwd(), outboxDir(env));
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  try {
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, `${id}.json`), JSON.stringify({ id, date: new Date().toISOString(), from: cfg.from, ...msg }, null, 2));
    return { ok: true, transport: "outbox", id };
  } catch (e) {
    return { ok: false, transport: "outbox", error: (e as Error).message, code: "EOUTBOX" };
  }
}

async function viaResend(from: string, { ics, replyTo, ...m }: EmailMessage, env: Env): Promise<SendResult> {
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
      signal: AbortSignal.timeout(15_000),
      body: JSON.stringify({
        from,
        to: [m.to],
        subject: m.subject,
        text: m.text,
        ...(m.html ? { html: m.html } : {}),
        ...(replyTo ? { reply_to: replyTo } : {}),
        ...(ics ? { attachments: [{ filename: "invite.ics", content: Buffer.from(ics.content).toString("base64"), content_type: `text/calendar; method=${ics.method}` }] } : {}),
      }),
    });
    const body = (await res.json().catch(() => ({}))) as { id?: string; message?: string; name?: string };
    if (!res.ok) return { ok: false, transport: "resend", error: body.message || res.statusText || "Resend error", status: res.status, code: body.name };
    return { ok: true, transport: "resend", id: body.id ?? null };
  } catch (err) {
    const e = err as Error;
    return { ok: false, transport: "resend", error: e.name === "TimeoutError" ? "Resend didn't answer within 15 seconds." : e.message, code: e.name };
  }
}

/**
 * Send one email and report whether the provider accepted it. Never throws.
 * Failures are logged with transport, status and provider message; the recipient is masked.
 */
export async function sendMail(msg: EmailMessage, env: Env = process.env): Promise<SendResult> {
  const cfg = resolveTransport(env);
  let result: SendResult;
  if (cfg.problem && cfg.kind !== "outbox") result = { ok: false, transport: cfg.kind, error: cfg.problem, code: "CONFIG" };
  else if (cfg.kind === "resend") result = await viaResend(cfg.from, msg, env);
  else if (cfg.kind === "outbox") result = await viaOutbox(cfg, msg, env);
  else result = await viaSmtp(cfg.kind, cfg, msg, env);

  if (!result.ok)
    console.error(
      `[email] send failed transport=${result.transport ?? "none"} status=${result.status ?? "-"} code=${result.code ?? "-"} to=${maskEmail(msg.to)} subject=${JSON.stringify(msg.subject.slice(0, 80))}: ${result.error}`,
    );
  else console.info(`[email] sent via ${result.transport} to=${maskEmail(msg.to)} id=${result.id ?? "-"}${result.response ? ` response=${JSON.stringify(result.response.slice(0, 120))}` : ""}`);
  return result;
}

export type VerifyResult = { ok: true; kind: TransportKind; target: string } | { ok: false; kind: TransportKind; target: string; error: string; hint: string };

/** Explain a failed login or connection in words, without credentials. */
export function smtpHint(code: string | undefined, status: number | undefined, host: string | undefined) {
  const gmail = /gmail|google/.test(host ?? "");
  if (code === "EAUTH" || status === 535 || status === 534)
    return gmail
      ? "Gmail refused the login. SMTP_USER must be the full Gmail address and SMTP_PASS a 16-character App Password (Google Account → Security → 2-Step Verification → App passwords), not the normal password."
      : "The mail server refused the login: check SMTP_USER and SMTP_PASS.";
  if (code === "ETIMEDOUT" || code === "ECONNECTION" || code === "ESOCKET" || code === "ECONNREFUSED")
    return "Couldn't reach the mail server: check SMTP_HOST and SMTP_PORT, and that SMTP_SECURE=true goes with port 465 and false with 587. Some networks block one of the two ports.";
  if (code === "CONFIG") return "Fix the mail settings in .env and restart.";
  return "Check the SMTP_* settings in .env.";
}

/** Log in to the mail server without sending anything (SMTP only; Resend has nothing to verify). */
export async function verifyTransport(env: Env = process.env): Promise<VerifyResult> {
  const cfg = resolveTransport(env);
  const base = { kind: cfg.kind, target: cfg.target };
  if (cfg.problem && cfg.kind !== "outbox") return { ...base, ok: false, error: cfg.problem, hint: smtpHint("CONFIG", undefined, env.SMTP_HOST) };
  if (cfg.kind === "resend" || cfg.kind === "outbox") return { ...base, ok: true };
  try {
    await smtpTransport(env).verify();
    return { ...base, ok: true };
  } catch (err) {
    if (shouldTry587("smtp", env, err)) {
      try {
        await smtpTransport(env, PORT_587).verify();
        smtpFallback = PORT_587;
        return { ...base, ok: true, target: `${env.SMTP_HOST}:587 (STARTTLS; 465 was unreachable, set SMTP_PORT=587 and SMTP_SECURE=false)` };
      } catch (err2) {
        err = err2;
      }
    }
    const f = smtpFailure("smtp", err);
    return { ...base, ok: false, error: `${f.code ?? "error"}${f.status ? ` ${f.status}` : ""}: ${f.error}`, hint: smtpHint(f.code, f.status, env.SMTP_HOST) };
  }
}

let verified: Promise<void> | null = null;
/** Once per process: check the mail login and log one clear line. Never logs credentials. */
export function verifyMailOnStart(env: Env = process.env) {
  verified ??= verifyTransport(env).then((r) => {
    if (r.ok) console.info(`[email] ready: ${r.kind} via ${r.target}`);
    else console.error(`[email] NOT ready: ${r.kind} via ${r.target}: ${r.error}\n[email] ${r.hint}`);
  });
  return verified;
}
