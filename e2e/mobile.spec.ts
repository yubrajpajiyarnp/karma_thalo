import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test("teams: create one, add and remove a person, delete it", async ({ page }) => {
  await signIn(page, "anika");
  await page.goto("/settings/people");
  const name = `E2E Team ${Date.now() % 100000}`;
  await page.getByLabel("New team name").fill(name);
  await page.getByRole("button", { name: "Add team" }).click();
  const row = page.getByTestId("team-row").filter({ hasText: name });
  await expect(row).toBeVisible();

  await row.getByLabel(`Add someone to ${name}`).selectOption({ label: "Priya Karki" });
  await expect(row.getByRole("button", { name: `Remove Priya Karki from ${name}` })).toBeVisible();

  // The new team is offered on the invite form straight away.
  await expect(page.getByLabel("Team", { exact: true }).locator("option", { hasText: name })).toHaveCount(1);

  await row.getByRole("button", { name: `Remove Priya Karki from ${name}` }).click();
  await expect(row.getByRole("button", { name: `Remove Priya Karki from ${name}` })).toHaveCount(0);

  page.once("dialog", (d) => d.accept());
  await row.getByRole("button", { name: "Delete" }).click();
  await expect(row).toHaveCount(0);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("bottom tabs, the More menu, and no page scrolls sideways", async ({ page }) => {
    await signIn(page, "anika");
    const tabs = page.getByRole("navigation", { name: "Quick" });
    await expect(tabs).toBeVisible();

    await tabs.getByRole("link", { name: "Projects" }).click();
    await expect(page).toHaveURL(/\/projects$/);
    await expect(tabs.getByRole("link", { name: "Projects" })).toHaveAttribute("aria-current", "page");

    await tabs.getByRole("button", { name: "More" }).click();
    const menu = page.getByRole("dialog", { name: "Navigation" });
    await expect(menu.getByRole("button", { name: "Sign out" })).toBeVisible();
    await menu.getByRole("link", { name: "People", exact: true }).click();
    await expect(page).toHaveURL(/\/people$/);

    for (const path of ["/", "/my-work", "/projects", "/calendar", "/people", "/settings/people", "/bugs", "/inbox"]) {
      await page.goto(path);
      const width = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(width, `${path} scrolls sideways`).toBeLessThanOrEqual(390);
    }
  });

  test("chat fits the screen with the message box in view", async ({ page }) => {
    await signIn(page, "anika");
    await page.goto("/chat/general");
    const box = page.getByPlaceholder("Message #general");
    await expect(box).toBeInViewport();
    const tall = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
    expect(tall).toBeLessThanOrEqual(4);
  });
});
