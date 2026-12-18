import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test("QA reports a bug, finds it by severity and marks it fixed", async ({ page }) => {
  await signIn(page, "bikash");
  await page.goto("/bugs?status=all");
  const title = `E2E search icon misaligned ${Date.now()}`;
  await page.getByRole("button", { name: "Report a bug" }).click();
  const dlg = page.getByRole("dialog");
  await dlg.getByLabel("What's broken?").fill(title);
  await dlg.getByLabel("Severity").selectOption("low");
  await dlg.getByLabel("Steps to reproduce").fill("1. Open the header\n2. Look at the search icon");
  await dlg.getByRole("button", { name: "Report bug" }).click();
  await expect(dlg).toBeHidden();

  const panel = page.getByRole("complementary").filter({ hasText: title });
  await expect(panel).toBeVisible();
  await expect(panel.getByText("Look at the search icon")).toBeVisible();
  await panel.getByRole("button", { name: "Mark fixed" }).click();
  await expect(panel.getByLabel("Status")).toHaveValue("fixed");

  await page.getByRole("navigation", { name: "Filter by severity" }).getByRole("link", { name: /^Low/ }).click();
  await expect(page).toHaveURL(/severity=low/);
  await expect(page.getByRole("link", { name: title })).toBeVisible();
  await expect(page.getByRole("cell", { name: /Card charged twice/ })).toHaveCount(0);

  const csv = await page.request.get("/api/bugs/export?severity=low&status=all");
  expect(csv.headers()["content-type"]).toContain("text/csv");
  expect(await csv.text()).toContain(title);
});

test("a failed test case turns into a linked bug", async ({ page }) => {
  await signIn(page, "bikash");
  await page.goto("/qa");
  await page.getByRole("button", { name: "Start a test run" }).click();
  const runName = `E2E run ${Date.now()}`;
  await page.getByLabel("Name").fill(runName);
  await page.getByLabel("Suite").selectOption("Accessibility");
  await page.getByRole("button", { name: "Start run" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(runName);

  const row = page.getByTestId("result").filter({ hasText: "Text zoom to 200%" });
  await row.getByRole("button", { name: "Fail" }).click();
  const dlg = page.getByRole("dialog");
  await expect(dlg.getByLabel("What's broken?")).toHaveValue("Text zoom to 200%: fails");
  await dlg.getByLabel("Actual").fill("Sidebar covers the content.");
  await dlg.getByRole("button", { name: "File bug" }).click();
  await expect(dlg).toBeHidden();
  await expect(row.getByRole("link", { name: /BUG-\d+/ })).toBeVisible();
  await expect(page.getByText("1 failed")).toBeVisible();
});

test("members can read QA but not manage it", async ({ page }) => {
  await signIn(page, "rohan");
  await page.goto("/qa?tab=cases");
  await expect(page.getByText("Keyboard-only walk-through")).toBeVisible();
  await expect(page.getByRole("button", { name: "Start a test run" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "New test case" })).toHaveCount(0);
});
