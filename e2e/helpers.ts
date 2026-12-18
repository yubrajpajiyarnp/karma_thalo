import { expect, type Page } from "@playwright/test";

export async function signIn(page: Page, who = "priya") {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(`${who}@karmathalo.test`);
  await page.getByLabel("Password").fill("demo-password-123");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).not.toHaveURL(/sign-in/, { timeout: 15_000 });
}
