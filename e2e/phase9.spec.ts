import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test("staff asks for approval, the client approves it on the portal", async ({ browser }) => {
  const title = `Footer copy ${Date.now()}`;
  const staff = await browser.newPage();
  await signIn(staff, "priya");
  await staff.goto("/clients");
  await staff.getByRole("link", { name: /Lumen Coffee/ }).click();
  await staff.getByRole("button", { name: "Ask for approval" }).click();
  await staff.getByLabel("What needs approving?").fill(title);
  await staff.getByRole("button", { name: "Send", exact: true }).click();
  await expect(staff.getByTestId("client-approval").filter({ hasText: title })).toContainText("Waiting");

  const client = await browser.newPage();
  await signIn(client, "tara");
  await expect(client).toHaveURL(/\/portal/);
  const card = client.getByTestId("approval").filter({ hasText: title });
  await card.getByRole("button", { name: "Approve" }).click();
  await expect(card).toHaveCount(0);
  await expect(client.getByText(`You approved “${title}”`)).toBeVisible();

  await staff.reload();
  await expect(staff.getByTestId("client-approval").filter({ hasText: title })).toContainText("Approved");
});

test("a client request becomes a [Client] task for the team", async ({ browser }) => {
  const title = `Opening hours wrong ${Date.now()}`;
  const client = await browser.newPage();
  await signIn(client, "tara");
  await client.getByRole("radio", { name: "Report a bug" }).click();
  await client.getByLabel("What's broken?").fill(title);
  await client.getByRole("button", { name: "Send to the team" }).click();
  await expect(client.getByText(title)).toBeVisible();

  const staff = await browser.newPage();
  await signIn(staff, "priya");
  await staff.goto("/clients");
  await staff.getByRole("link", { name: /Lumen Coffee/ }).click();
  await staff.getByRole("link", { name: title }).click();
  await expect(staff.getByRole("dialog").getByLabel("Title")).toHaveValue(`[Client] ${title}`);
  await expect(staff.getByRole("dialog")).toContainText("Visible in portal");
});

test("clients are kept out of staff pages and internal files", async ({ browser }) => {
  const staff = await browser.newPage();
  await signIn(staff, "rina");
  await staff.goto("/docs?tab=files");
  const name = `internal-${Date.now()}.txt`;
  await staff.getByLabel("Files to upload").setInputFiles({ name, mimeType: "text/plain", buffer: Buffer.from("internal only") });
  await staff.getByRole("button", { name: "Upload", exact: true }).click();
  await expect(staff.getByText("Uploaded.")).toBeVisible();
  const href = await staff.getByRole("row").filter({ hasText: name }).getByRole("link", { name }).getAttribute("href");

  const client = await browser.newPage();
  await signIn(client, "tara");
  for (const path of ["/projects", "/bugs", "/chat/general", "/clients"]) {
    await client.goto(path);
    await expect(client).toHaveURL(/\/portal$/);
  }
  expect((await client.request.get(href!)).status()).toBe(403);
  expect((await client.request.get("/api/bugs/export")).status()).toBe(403);
});
