import { expect, type Page } from "@playwright/test";

export async function signIn(page: Page, who = "priya") {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(`${who}@karmathalo.test`);
  await page.getByLabel("Password").fill("demo-password-123");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).not.toHaveURL(/sign-in/, { timeout: 15_000 });
}

// ---- Email: the e2e server runs with MAIL_TRANSPORT=outbox (playwright.config.ts), so every
// email is a JSON file here instead of going out.
export const OUTBOX = ".mail-outbox-e2e";
export type OutboxMail = { id: string; date: string; from: string; to: string; replyTo?: string; subject: string; text: string; html?: string };

/** Emails to `to`, newest first. */
export async function outbox(to: string): Promise<OutboxMail[]> {
  const { readdir, readFile } = await import("node:fs/promises");
  const path = await import("node:path");
  const files = await readdir(OUTBOX).catch(() => [] as string[]);
  const mails = await Promise.all(files.filter((f) => f.endsWith(".json")).map(async (f) => JSON.parse(await readFile(path.join(OUTBOX, f), "utf8")) as OutboxMail));
  return mails.filter((m) => m.to === to).sort((a, b) => b.id.localeCompare(a.id));
}
