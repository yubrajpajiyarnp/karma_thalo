import { afterEach, describe, expect, it, vi } from "vitest";
import { maskEmail, parseMailbox, resolveTransport, sendMail, smtpHint, verifyTransport } from "./mailer";

describe("resolveTransport", () => {
  it("saves to the outbox folder in development when nothing is configured", () => {
    expect(resolveTransport({ NODE_ENV: "development" })).toMatchObject({ kind: "outbox", target: ".mail-outbox/ (local files)", problem: null });
  });
  it("uses SMTP whenever a real SMTP_HOST is set, in development too", () => {
    const gmail = { NODE_ENV: "development", SMTP_HOST: "smtp.gmail.com", SMTP_PORT: "465", SMTP_SECURE: "true", SMTP_USER: "studio@gmail.com", SMTP_PASS: "app-pass" };
    expect(resolveTransport(gmail)).toMatchObject({ kind: "smtp", target: "smtp.gmail.com:465 (TLS)", problem: null });
    // The local catcher in SMTP_HOST is not a real server.
    expect(resolveTransport({ NODE_ENV: "development", SMTP_HOST: "localhost", SMTP_PORT: "1025" }).kind).toBe("outbox");
  });
  it("picks TLS by port when SMTP_SECURE is unset", () => {
    expect(resolveTransport({ SMTP_HOST: "smtp.gmail.com", SMTP_PORT: "587", SMTP_USER: "a@gmail.com", SMTP_PASS: "x" }).target).toBe("smtp.gmail.com:587 (STARTTLS)");
    expect(resolveTransport({ SMTP_HOST: "smtp.gmail.com", SMTP_PORT: "465", SMTP_USER: "a@gmail.com", SMTP_PASS: "x" }).target).toBe("smtp.gmail.com:465 (TLS)");
  });
  it("sends from SMTP_USER with the MAIL_FROM display name", () => {
    const t = resolveTransport({ SMTP_HOST: "smtp.gmail.com", SMTP_USER: "studio@gmail.com", SMTP_PASS: "x", MAIL_FROM: "Aayatra Studio <ignored@example.com>" });
    expect(t).toMatchObject({ fromName: "Aayatra Studio", fromAddress: "studio@gmail.com", from: "Aayatra Studio <studio@gmail.com>" });
    expect(resolveTransport({ SMTP_HOST: "smtp.gmail.com", SMTP_USER: "studio@gmail.com", SMTP_PASS: "x" }).from).toBe("कर्म थलो <studio@gmail.com>");
  });
  it("reports missing SMTP credentials", () => {
    expect(resolveTransport({ SMTP_HOST: "smtp.gmail.com" }).problem).toMatch(/SMTP_USER or SMTP_PASS/);
    expect(resolveTransport({ NODE_ENV: "production" }).problem).toMatch(/No mail server/);
  });
  it("uses Resend in production when a key is set, SMTP otherwise", () => {
    expect(resolveTransport({ NODE_ENV: "production", RESEND_API_KEY: "re_x" }).kind).toBe("resend");
    expect(resolveTransport({ NODE_ENV: "production", SMTP_HOST: "smtp.example.com", SMTP_USER: "u", SMTP_PASS: "p" })).toMatchObject({ kind: "smtp", target: "smtp.example.com:587 (STARTTLS)", problem: null });
  });
  it("lets MAIL_TRANSPORT switch explicitly", () => {
    expect(resolveTransport({ NODE_ENV: "development", MAIL_TRANSPORT: "resend", RESEND_API_KEY: "re_x" }).kind).toBe("resend");
    expect(resolveTransport({ NODE_ENV: "production", MAIL_TRANSPORT: "smtp", SMTP_HOST: "smtp.example.com", RESEND_API_KEY: "re_x" }).kind).toBe("smtp");
  });
  it("explains configs that can't work", () => {
    expect(resolveTransport({ MAIL_TRANSPORT: "resend" }).problem).toMatch(/RESEND_API_KEY is empty/);
    expect(resolveTransport({ MAIL_TRANSPORT: "smtp" }).problem).toMatch(/set SMTP_HOST/);
    expect(resolveTransport({ MAIL_TRANSPORT: "smtp", SMTP_HOST: "localhost", SMTP_PORT: "1025" }).problem).toMatch(/old local test inbox/);
    expect(resolveTransport({ NODE_ENV: "production", MAIL_TRANSPORT: "outbox" }).problem).toMatch(/saved to files/);
    expect(resolveTransport({ MAIL_TRANSPORT: "sendgrid" }).problem).toMatch(/isn't one of/);
  });
});

describe("parseMailbox", () => {
  it("reads name-only, address-only and full forms", () => {
    expect(parseMailbox("कर्म थलो")).toEqual({ name: "कर्म थलो" });
    expect(parseMailbox("a@b.com")).toEqual({ address: "a@b.com" });
    expect(parseMailbox(`"Studio" <a@b.com>`)).toEqual({ name: "Studio", address: "a@b.com" });
    expect(parseMailbox(undefined)).toEqual({});
  });
});

describe("smtpHint", () => {
  it("explains a Gmail login failure in terms of the App Password", () => {
    expect(smtpHint("EAUTH", 535, "smtp.gmail.com")).toMatch(/App Password/);
    expect(smtpHint("ETIMEDOUT", undefined, "smtp.gmail.com")).toMatch(/SMTP_PORT/);
  });
});

describe("outbox", () => {
  it("writes the email as a JSON file", async () => {
    const { mkdtemp, readdir, readFile, rm } = await import("node:fs/promises");
    const { tmpdir } = await import("node:os");
    const path = await import("node:path");
    const dir = await mkdtemp(path.join(tmpdir(), "kt-outbox-"));
    vi.spyOn(console, "info").mockImplementation(() => {});
    const r = await sendMail({ to: "a@example.com", subject: "Hi", text: "Hello", replyTo: "b@example.com" }, { MAIL_TRANSPORT: "outbox", MAIL_OUTBOX_DIR: dir });
    expect(r).toMatchObject({ ok: true, transport: "outbox" });
    const [file] = await readdir(dir);
    expect(JSON.parse(await readFile(path.join(dir, file!), "utf8"))).toMatchObject({ to: "a@example.com", subject: "Hi", replyTo: "b@example.com" });
    await rm(dir, { recursive: true });
    vi.restoreAllMocks();
  });
});

describe("verifyTransport", () => {
  it("fails with the config problem before touching the network", async () => {
    const r = await verifyTransport({ SMTP_HOST: "smtp.gmail.com", SMTP_USER: "a@gmail.com" });
    expect(r).toMatchObject({ ok: false, kind: "smtp" });
    if (!r.ok) expect(r.error).toMatch(/SMTP_PASS/);
  });
});

describe("maskEmail", () => {
  it("keeps only the domain", () => expect(maskEmail("someone@gmail.com")).toBe("*@gmail.com"));
});

describe("sendMail", () => {
  afterEach(() => vi.restoreAllMocks());
  const msg = { to: "someone@gmail.com", subject: "Hi", text: "Hello" };

  it("reports a config problem without calling anyone", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await sendMail(msg, { MAIL_TRANSPORT: "resend" });
    expect(r).toMatchObject({ ok: false, transport: "resend", code: "CONFIG" });
    expect(log.mock.calls[0]![0]).toContain("to=*@gmail.com");
  });

  it("returns the provider's status and message when Resend refuses, and logs no secrets", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ name: "validation_error", message: "You can only send testing emails to your own email address" }), { status: 403 }),
    );
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await sendMail(msg, { MAIL_TRANSPORT: "resend", RESEND_API_KEY: "re_secret_value" });
    expect(r).toEqual({ ok: false, transport: "resend", status: 403, code: "validation_error", error: "You can only send testing emails to your own email address" });
    const line = String(log.mock.calls[0]![0]);
    expect(line).toContain("status=403");
    expect(line).not.toContain("re_secret_value");
    expect(line).not.toContain("someone@");
  });

  it("returns ok with the provider's id when accepted", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ id: "em_123" }), { status: 200 }));
    vi.spyOn(console, "info").mockImplementation(() => {});
    expect(await sendMail(msg, { NODE_ENV: "production", RESEND_API_KEY: "re_x" })).toEqual({ ok: true, transport: "resend", id: "em_123" });
  });

  it("passes Reply-To to Resend", async () => {
    const f = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ id: "em_1" }), { status: 200 }));
    vi.spyOn(console, "info").mockImplementation(() => {});
    await sendMail({ ...msg, replyTo: "admin@studio.com" }, { RESEND_API_KEY: "re_x" });
    expect(JSON.parse(String(f.mock.calls[0]![1]!.body))).toMatchObject({ reply_to: "admin@studio.com" });
  });
});
