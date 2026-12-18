import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test("inbox: a test notification arrives live and E archives it", async ({ page }) => {
  await signIn(page, "rina");
  await page.goto("/settings/notifications");
  await page.getByRole("button", { name: "Send a test" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Test notification" })).toBeVisible();

  await page.goto("/inbox");
  const item = page.getByTestId("notification").filter({ hasText: "Test notification" }).first();
  await expect(item).toBeVisible();
  const before = await page.getByTestId("notification").count();
  await item.hover();
  await page.keyboard.press("e");
  await expect(page.getByTestId("notification")).toHaveCount(before - 1);
  await page.getByRole("link", { name: "Archived" }).click();
  await expect(page.getByTestId("notification").filter({ hasText: "Test notification" }).first()).toBeVisible();
});

test("notification preferences save", async ({ page }) => {
  await signIn(page, "rohan");
  await page.goto("/settings/notifications");
  const box = page.getByLabel("Automations by email");
  const was = await box.isChecked();
  await box.click();
  await page.getByLabel("Digest").selectOption("weekly");
  await page.getByRole("button", { name: "Save preferences" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Automations by email")).toBeChecked({ checked: !was });
  await expect(page.getByLabel("Digest")).toHaveValue("weekly");
});

test("admin builds an automation; members can't open automations or the audit log", async ({ page }) => {
  await signIn(page, "anika");
  await page.goto("/settings/automations");
  const name = `E2E lead won ${Date.now()}`;
  await page.getByRole("button", { name: "New automation" }).click();
  const dlg = page.getByRole("dialog");
  await dlg.getByLabel("Name").fill(name);
  await dlg.getByLabel("Trigger").selectOption("lead.status_changed");
  await dlg.getByRole("button", { name: "Add condition" }).click();
  await dlg.getByLabel("Value").selectOption("satisfied");
  await dlg.getByLabel("Action").selectOption("post_channel");
  await dlg.getByLabel("Channel").fill("general");
  await dlg.getByRole("button", { name: "Save automation" }).click();
  await expect(dlg).toBeHidden();
  const card = page.getByTestId("automation").filter({ hasText: name });
  await expect(card).toContainText("Status is Satisfied");
  await expect(card).toContainText("Post in a channel (general)");

  await page.goto("/settings/audit?type=automation");
  await expect(page.getByRole("cell", { name: "Created" }).first()).toBeVisible();
  await page.goto("/settings/automations");
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: `Delete ${name}` }).click();
  await expect(card).toHaveCount(0);

  await page.context().clearCookies();
  await signIn(page, "rohan");
  for (const path of ["/settings/automations", "/settings/audit"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).not.toHaveText(/Automations|Audit log/);
  }
});
