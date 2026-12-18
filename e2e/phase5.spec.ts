import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test("chat: send a message and reply in a thread", async ({ page }) => {
  await signIn(page, "rohan");
  await page.goto("/chat/random");
  await page.locator('form[data-hydrated="true"]').first().waitFor();
  const text = `e2e hello ${Date.now()}`;
  await page.getByRole("textbox", { name: "Message #random" }).fill(text);
  await page.getByRole("textbox", { name: "Message #random" }).press("Enter");
  await expect(page.getByText(text)).toBeVisible();
  await page.reload();
  await expect(page.getByText(text)).toBeVisible();
});

test("emergency: raise, everyone is alerted, acknowledge, resolve", async ({ page, browser }) => {
  test.setTimeout(60_000);
  const title = `E2E emergency ${Date.now()}`;
  const other = await browser.newContext();
  const bikash = await other.newPage();
  await signIn(bikash, "bikash");
  await bikash.goto("/my-work");

  await signIn(page, "priya");
  await page.getByRole("button", { name: "Raise emergency" }).first().click();
  await page.getByLabel("What's wrong?").fill(title);
  await page.getByRole("button", { name: /Raise emergency and alert everyone/ }).click();
  await expect(page).toHaveURL(/\/chat\/incident-room/);
  await expect(page.getByRole("region", { name: "Active emergency" })).toContainText(title);

  // The other person gets a full-screen alert in real time and acknowledges it.
  const alert = bikash.getByRole("alertdialog");
  await expect(alert).toContainText(title, { timeout: 15_000 });
  await alert.getByRole("button", { name: "I've seen this" }).click();
  await expect(bikash).toHaveURL(/\/chat\/incident-room/);
  await expect(page.getByText(/Seen by 2 of/i)).toBeVisible({ timeout: 15_000 });

  // Resolve so later tests don't meet the alert.
  await page.getByLabel("Status").selectOption("resolved");
  await expect(page.getByRole("region", { name: "Active emergency" })).toHaveCount(0, { timeout: 15_000 });
  await other.close();
});
