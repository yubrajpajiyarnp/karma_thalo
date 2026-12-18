import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test("whiteboard from a template saves, and a share link opens without signing in", async ({ page, browser }) => {
  await signIn(page, "rina");
  await page.goto("/whiteboards");
  await page.getByRole("button", { name: "New board" }).click();
  const dlg = page.getByRole("dialog", { name: "New whiteboard" });
  const title = `E2E retro ${Date.now()}`;
  await dlg.getByLabel("Name").fill(title);
  await dlg.getByRole("radio", { name: /Retro/ }).click();
  await dlg.getByRole("button", { name: "Create board" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
  await expect(page.locator(".excalidraw")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("Autosaved")).toBeVisible({ timeout: 10_000 });

  await page.getByRole("button", { name: "Share" }).click();
  await page.getByRole("button", { name: "Create link" }).click();
  const url = await page.getByLabel("Share link").inputValue();
  expect(url).toMatch(/\/share\/board\//);

  const anon = await browser.newContext();
  const p2 = await anon.newPage();
  await p2.goto(url);
  await expect(p2.getByRole("heading", { level: 1 })).toHaveText(title);
  await expect(p2.getByText("View only")).toBeVisible();
  await anon.close();
});

test("a doc autosaves and keeps versions", async ({ page }) => {
  await signIn(page, "priya");
  await page.goto("/docs");
  await page.getByRole("button", { name: "New doc" }).click();
  const title = `E2E brief ${Date.now()}`;
  await page.getByLabel("Title").fill(title);
  await page.getByRole("button", { name: "Create doc" }).click();
  await expect(page.getByLabel("Title")).toHaveValue(title);
  await page.getByLabel("Document body").click();
  await page.keyboard.type("Ship the homepage by Friday.");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible({ timeout: 10_000 });
  await page.reload();
  await expect(page.getByLabel("Document body")).toContainText("Ship the homepage by Friday.");
  await page.getByRole("button", { name: "Versions" }).click();
  await expect(page.getByRole("complementary", { name: "Versions" })).toContainText("v1");
});

test("files upload to the library with versions", async ({ page }) => {
  await signIn(page, "rina");
  await page.goto("/docs?tab=files");
  const name = `e2e-notes-${Date.now()}.txt`;
  for (const text of ["first", "second"]) {
    await page.getByLabel("Files to upload").setInputFiles({ name, mimeType: "text/plain", buffer: Buffer.from(text) });
    await page.getByRole("button", { name: "Upload", exact: true }).click();
    await expect(page.getByText("Uploaded.")).toBeVisible();
  }
  const row = page.getByRole("row").filter({ hasText: name });
  await expect(row).toContainText("v2");
  await expect(row).toContainText("1 older version");
  const href = await row.getByRole("link", { name }).getAttribute("href");
  const res = await page.request.get(href!);
  expect(await res.text()).toBe("second");
});
