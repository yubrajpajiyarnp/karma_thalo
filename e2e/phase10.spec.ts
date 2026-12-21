import { expect, type Page, test } from "@playwright/test";
import { outbox, signIn } from "./helpers";


test("ideas: share, vote, and turn into a task", async ({ page }) => {
  const title = `E2E idea ${Date.now()}`;
  await signIn(page, "priya");
  await page.goto("/ideas");
  await page.getByRole("button", { name: "Share an idea" }).click();
  await page.getByLabel("The idea").fill(title);
  await page.getByRole("button", { name: "Share", exact: true }).click();
  const card = page.getByTestId("idea").filter({ hasText: title });
  // The author's own vote counts; voting again removes it.
  await expect(card.getByRole("button", { pressed: true })).toContainText("1");
  await card.getByRole("button", { name: /Remove your vote/ }).click();
  await expect(card.getByRole("button", { name: /Vote for/ })).toContainText("0");
  await card.getByRole("button", { name: "Make it work" }).click();
  await page.getByRole("button", { name: "Create task" }).click();
  await expect(page.getByRole("region", { name: "Planned" }).getByTestId("idea").filter({ hasText: title })).toContainText(/T-\d+/);
});

test("reports: charts, CSV, and track records", async ({ page }) => {
  await signIn(page, "priya");
  await page.goto("/reports?weeks=12");
  await expect(page.getByRole("heading", { name: "Throughput" })).toBeVisible();
  await expect(page.getByRole("group", { name: /Tasks finished per week/ })).toBeVisible();
  const csv = await page.request.get("/api/reports/export?report=workload&weeks=12");
  expect(csv.headers()["content-type"]).toContain("text/csv");
  expect(await csv.text()).toContain("Person,Open tasks,Overdue");
  await page.getByRole("link", { name: "Rina Joshi" }).click();
  await expect(page.getByRole("heading", { name: "Rina Joshi" })).toBeVisible();
  await expect(page.getByText("Tasks finished per week")).toBeVisible();
});

test("members see their own track record, not others' or the reports", async ({ page }) => {
  await signIn(page, "priya");
  await page.goto("/people");
  const rohanHref = await page.getByRole("listitem").filter({ hasText: "Rohan Thapa" }).getByRole("link", { name: "Track record" }).getAttribute("href");
  const rinaHref = await page.getByRole("listitem").filter({ hasText: "Rina Joshi" }).getByRole("link", { name: "Track record" }).getAttribute("href");
  await page.context().clearCookies();

  await signIn(page, "rohan");
  await page.goto(rohanHref!);
  await expect(page.getByText("Your track record")).toBeVisible();
  // Someone else's record is not found. (The status is 200, not 404: the app's loading screen
  // starts the response before the page decides; what matters is that nothing of Rina's shows.)
  await page.goto(rinaHref!);
  await expect(page.getByText("This page could not be found.")).toBeVisible();
  await expect(page.getByText("Rina Joshi")).toHaveCount(0);
  await page.goto("/reports");
  await expect(page).toHaveURL(/forbidden/);
  expect((await page.request.get("/api/reports/export?report=workload")).status()).toBe(403);
});

async function resetPassword(page: Page, email: string, newPassword: string) {
  const since = Date.now();
  await page.goto("/sign-in");
  await page.getByRole("link", { name: "Forgot password?" }).click();
  await expect(page.getByRole("heading", { name: /Forgot your password/ })).toBeVisible();
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByText(/a reset link is on its way/)).toBeVisible();
  let link: string | undefined;
  await expect
    .poll(async () => {
      const m = (await outbox(email)).find((x) => x.subject.startsWith("Reset your"));
      if (!m || new Date(m.date).getTime() < since - 1000) return null;
      link = m.text.match(/https?:\/\/\S+/)?.[0];
      return link ?? null;
    })
    .not.toBeNull();
  await page.goto(link!);
  await expect(page.getByRole("heading", { name: /Choose a new password/ })).toBeVisible();
  await page.getByLabel("New password").fill(newPassword);
  await page.getByLabel("Type it again").fill(newPassword);
  await page.getByRole("button", { name: "Save new password" }).click();
  await expect(page.getByText("Password changed. Sign in with the new one.")).toBeVisible();
  // The link works once.
  await page.goto(link!);
  await expect(page.getByRole("heading", { name: /This link has expired/ })).toBeVisible();
}

test("forgot password sends a working, single-use reset email", async ({ page }) => {
  const email = "maya@karmathalo.test";
  await resetPassword(page, email, "e2e-temporary-pass");
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("e2e-temporary-pass");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).not.toHaveURL(/sign-in/);
  // Put the demo password back for other tests.
  await page.context().clearCookies();
  await resetPassword(page, email, "demo-password-123");
});

test("main screens fit a phone without sideways scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, "priya");
  await page.goto("/projects");
  const project = await page.locator('a[href^="/projects/"]').first().getAttribute("href");
  for (const path of ["/", "/inbox", "/chat/general", "/calendar", `${project}/board`, "/ideas", "/reports", "/bugs"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(390);
  }
});
