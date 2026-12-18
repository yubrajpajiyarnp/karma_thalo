import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test("open a project board and a task panel", async ({ page }) => {
  await signIn(page);
  await page.goto("/projects");
  await page.getByRole("link", { name: /Website rebuild/ }).first().click();
  await page.getByRole("link", { name: "Board", exact: true }).click();
  await expect(page.getByRole("region", { name: "Done" })).toBeVisible();

  await page.getByRole("button", { name: /Build homepage/ }).first().click();
  await expect(page).toHaveURL(/\?task=/);
  await expect(page.getByText("Checklist", { exact: false }).first()).toBeVisible();
});

test("my work lists my open tasks", async ({ page }) => {
  await signIn(page, "rina");
  await page.goto("/my-work");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});
