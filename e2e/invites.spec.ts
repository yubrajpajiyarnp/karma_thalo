import { expect, test } from "@playwright/test";
import postgres from "postgres";
import { outbox, signIn } from "./helpers";

test("an invite email is delivered with the details, and Resend sends the same link", async ({ page }) => {
  const email = `e2e-invite-${Date.now()}@example.com`;
  await signIn(page, "priya");
  await page.goto("/settings/people");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Team", { exact: true }).selectOption({ label: "Design" });
  await page.getByRole("button", { name: "Send invite", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "saved to the local outbox folder" })).toBeVisible({ timeout: 15_000 });

  await expect.poll(async () => (await outbox(email)).length).toBe(1);
  const [first] = await outbox(email);
  expect(first!.subject).toBe("Priya Karki invited you to join Aayatra Studio on कर्म थलो");
  expect(first!.text).toContain("Role: Member, Design team");
  expect(first!.text).toMatch(/This link works until \w+, \d+ \w+ \d{4}/);
  expect(first!.html).toContain("Accept the invite");
  const link = first!.text.match(/https?:\/\/\S+\/invite\/\S+/)![0];

  const row = page.getByTestId("pending-invite").filter({ hasText: email });
  await row.getByRole("button", { name: `Resend invite to ${email}` }).click();
  await expect(row.getByRole("status")).toHaveText("Saved to outbox");
  await expect.poll(async () => (await outbox(email)).length).toBe(2);
  const [second] = await outbox(email);
  expect(second!.text).toContain(link);

  await row.getByRole("button", { name: "Revoke" }).click();
  await expect(row).toHaveCount(0);
});

// A 1×1 PNG, enough for the photo cropper to load and save.
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

test("the invite link onboards a new person into the right team and role", async ({ page, browser }) => {
  test.setTimeout(90_000);
  const email = `e2e-join-${Date.now()}@example.com`;
  await signIn(page, "priya");
  await page.goto("/settings/people");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Team", { exact: true }).selectOption({ label: "Design" });
  await page.getByLabel("Start date").fill("2027-01-04");
  await page.getByRole("button", { name: "Send invite", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "saved to the local outbox folder" })).toBeVisible({ timeout: 15_000 });

  // The email: start date, replies to the inviting admin.
  await expect.poll(async () => (await outbox(email)).length).toBe(1);
  const [msg] = await outbox(email);
  expect(msg!.text).toContain("Start date: Monday, 4 January 2027");
  expect(msg!.replyTo).toBe("priya@karmathalo.test");
  const link = msg!.text.match(/https?:\/\/\S+\/invite\/\S+/)![0];

  // The new person, in a fresh browser with no session.
  const ctx = await browser.newContext();
  const guest = await ctx.newPage();
  await guest.goto(link);
  await expect(guest.getByRole("heading", { name: /Join the team/ })).toBeVisible();
  await expect(guest.getByText("You're joining as Member")).toBeVisible();
  await guest.getByLabel("Your name").fill("Nima Sherpa");
  await guest.getByLabel("Choose a password").fill("e2e-password-123");
  await guest.getByRole("button", { name: /^Join / }).click();
  await expect(guest).toHaveURL(/\/onboarding/, { timeout: 20_000 });

  // Photo.
  await guest.locator('input[type="file"]').setInputFiles({ name: "me.png", mimeType: "image/png", buffer: PNG });
  await guest.getByRole("button", { name: "Save photo" }).click();
  await expect(guest.getByText("Add a profile photo")).toHaveClass(/line-through/, { timeout: 15_000 });

  // Name, time zone, emergency phone (a reserved fictional number).
  await expect(guest.getByLabel("Name", { exact: true })).toHaveValue("Nima Sherpa");
  await guest.getByLabel("Time zone").selectOption("Europe/London");
  await guest.getByLabel("Emergency phone").fill("+1 202 555 0143");
  await guest.getByRole("button", { name: "Finish and go to Home" }).click();
  await expect(guest).toHaveURL(/localhost:\d+\/?$/, { timeout: 15_000 });
  await ctx.close();

  // Seen from the admin: on the Design team as a Member, starting 4 January.
  const db = postgres(process.env.DATABASE_URL ?? "postgres://karma:karma@localhost:5432/karma_thalo", { max: 1, onnotice: () => {} });
  try {
    const [m] = await db`
      select u.name, u.timezone, u.phone, u.image is not null as has_photo, r.name as role, m.start_date::date::text as start,
             (select t.name from team_member tm join team t on t.id = tm.team_id where tm.user_id = u.id) as team
      from "user" u join membership m on m.user_id = u.id join role r on r.id = m.role_id where u.email = ${email}`;
    expect(m).toEqual({ name: "Nima Sherpa", timezone: "Europe/London", phone: "+1 202 555 0143", has_photo: true, role: "Member", start: "2027-01-04", team: "Design" });
  } finally {
    // Leave the seeded workspace as it was: the account, its membership and its own log rows.
    await db`delete from activity_log where actor_id in (select id from "user" where email = ${email})`;
    await db`delete from "user" where email = ${email}`;
    await db`delete from invite where email = ${email}`;
    await db.end();
  }
});
