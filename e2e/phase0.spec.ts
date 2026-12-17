import { expect, test } from "@playwright/test";

// Requires a seeded database (pnpm db:seed).
test("sign in and see the home dashboard", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/sign-in$/);

  await page.getByLabel("Email").fill("priya@karmathalo.test");
  await page.getByLabel("Password").fill("demo-password-123");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();

  await expect(page.getByRole("heading", { level: 1 })).toContainText("Priya");
  await expect(page.getByRole("region", { name: "Critical items" })).toContainText("BUG-142");
  await expect(page.getByRole("region", { name: "Portfolio" })).toContainText("$152.5K");
  await expect(page.getByRole("cell", { name: /Beta build & QA/ })).toContainText("Blocked by BUG-142");
});

test("members don't see project value", async ({ page }) => {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill("rohan@karmathalo.test");
  await page.getByLabel("Password").fill("demo-password-123");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();

  await expect(page.getByRole("heading", { level: 1 })).toContainText("Rohan");
  await expect(page.getByText("Total project value")).toHaveCount(0);
  await expect(page.getByText("$42,000")).toHaveCount(0);
});

test("command palette opens with Ctrl/Cmd+K", async ({ page }) => {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill("priya@karmathalo.test");
  await page.getByLabel("Password").fill("demo-password-123");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  // Retry until the client shell has hydrated and registered its shortcut listener.
  await expect(async () => {
    await page.keyboard.press("ControlOrMeta+k");
    await expect(page.getByRole("option", { name: "Raise emergency" })).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 15_000 });
});
