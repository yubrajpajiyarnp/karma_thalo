import { defineConfig, devices } from "@playwright/test";

// The tests run against their own dev server on port 3100 with MAIL_TRANSPORT=mailpit, so invites,
// password resets and reminders land in the local test inbox even when .env has real Gmail settings.
// (Reusing `pnpm dev` on :3000 would email the seeded @karmathalo.test people through Gmail.)
const PORT = 3100;
const BASE = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/global-setup.ts",
  // One worker: every test shares the seeded demo workspace, and an emergency alerts everyone in it.
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  use: { baseURL: process.env.E2E_BASE_URL ?? BASE, trace: "on-first-retry" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: `pnpm exec next dev --port ${PORT}`,
        url: `${BASE}/sign-in`,
        reuseExistingServer: !process.env.CI,
        timeout: 180_000,
        env: { MAIL_TRANSPORT: "mailpit", BETTER_AUTH_URL: BASE, NEXT_DIST_DIR: ".next-e2e" },
      },
});
