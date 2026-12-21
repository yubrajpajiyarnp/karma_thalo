import { expect, test } from "@playwright/test";
import { outbox, signIn } from "./helpers";

test("people can be invited as a Developer", async ({ page }) => {
  await signIn(page, "anika");
  await page.goto("/settings/people");
  const email = `dev-${Date.now()}@karmathalo.test`;
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Role", { exact: true }).selectOption({ label: "Developer" });
  await page.getByRole("button", { name: "Send invite", exact: true }).click();
  await expect(page.getByTestId("pending-invite").filter({ hasText: email })).toContainText(/developer/i);
  await expect.poll(async () => (await outbox(email)).length).toBe(1);
  expect((await outbox(email))[0]!.text).toContain("Role: Developer");
});
