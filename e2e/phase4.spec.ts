import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test("sales adds a client lead and opens its history", async ({ page }) => {
  await signIn(page, "maya");
  await page.goto("/calendar");
  await expect(page.getByRole("region", { name: /Client leads/ }).or(page.getByText("Client leads").first())).toBeVisible();

  const stamp = Date.now();
  const biz = `E2E Bakery ${stamp}`;
  const contact = `Asha Tamang ${stamp}`;
  await page.getByLabel("Client name").fill(contact);
  await page.getByLabel("Business name").fill(biz);
  await page.getByLabel("Phone number").fill("+977 9811111111");
  await page.getByRole("button", { name: "Add to calendar" }).click();
  await expect(page.getByText("Added. It shows on")).toBeVisible();

  await page.getByRole("link", { name: contact }).first().click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(biz);
  await expect(page.getByText("Added as Willing")).toBeVisible();
  await expect(page.getByRole("link", { name: /\+977 9811111111/ })).toHaveAttribute("href", "tel:+9779811111111");
});

test("members don't see lead phone numbers or the leads table", async ({ page }) => {
  await signIn(page, "rohan");
  await page.goto("/calendar");
  await expect(page.getByRole("heading", { name: "Leads this week" })).toHaveCount(0);
  await expect(page.getByLabel("Client name")).toHaveCount(0);
});

test("the public booking page shows free times without signing in", async ({ page }) => {
  await page.goto("/book/aayatra-design");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Intro call with design");
  await expect(page.getByRole("radio").first()).toBeVisible();
});
