// Creates the first workspace and its Owner on a fresh install. Run once, in the app folder
// (on cPanel: Terminal, after entering the app's Node environment), e.g.:
//   node scripts/create-owner.mjs --workspace "Aayatra Studio" --name "Your Name" --email you@example.com
// Reads DATABASE_URL from the environment or from a .env file in the current folder.
// The password comes from OWNER_PASSWORD, or a random one is generated and printed once.
import { hashPassword } from "better-auth/crypto";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { randomBytes, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { parseArgs } from "node:util";
import * as s from "../src/server/db/schema";
import { seedDefaultRoles } from "../src/server/rbac/bootstrap";
import { DEFAULT_STATUSES } from "../src/server/statuses";

if (!process.env.DATABASE_URL && existsSync(".env")) process.loadEnvFile(".env");

const { values } = parseArgs({ options: { workspace: { type: "string" }, name: { type: "string" }, email: { type: "string" }, timezone: { type: "string" } } });

async function main() {
  const { workspace: wsName, name, email } = values;
  if (!wsName || !name || !email) throw new Error('Usage: create-owner --workspace "Studio" --name "Full Name" --email you@example.com [--timezone Asia/Kathmandu]');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error("That email doesn't look right.");
  const password = process.env.OWNER_PASSWORD || randomBytes(12).toString("base64url");
  if (password.length < 10) throw new Error("OWNER_PASSWORD must be at least 10 characters.");

  const pg = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
  const db = drizzle(pg, { schema: s });
  try {
    const [taken] = await db.select({ id: s.user.id }).from(s.user).where(eq(s.user.email, email.toLowerCase()));
    if (taken) throw new Error("A user with that email already exists.");
    const slug = wsName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "studio";
    await db.transaction(async (tx) => {
      const [ws] = await tx.insert(s.workspace).values({ name: wsName, slug: `${slug}-${randomBytes(2).toString("hex")}`, settings: { ackEscalationMinutes: 2, currency: "NPR" } }).returning();
      const roles = await seedDefaultRoles(tx as unknown as typeof db, ws!.id);
      await tx.insert(s.status).values(DEFAULT_STATUSES.map((st) => ({ workspaceId: ws!.id, ...st })));
      const id = randomUUID();
      await tx.insert(s.user).values({ id, name, email: email.toLowerCase(), emailVerified: true, timezone: values.timezone ?? "UTC", skills: [] });
      await tx.insert(s.account).values({ id: randomUUID(), accountId: id, providerId: "credential", userId: id, password: await hashPassword(password) });
      await tx.insert(s.membership).values({ workspaceId: ws!.id, userId: id, roleId: roles.owner, title: "Owner", presence: "online", startDate: new Date() });
    });
    console.log(`✓ Workspace "${wsName}" created. Sign in as ${email}`);
    if (!process.env.OWNER_PASSWORD) console.log(`  Temporary password (shown once, change it in Settings → Profile): ${password}`);
  } finally {
    await pg.end();
  }
}

main().catch((e) => {
  console.error("✗", e instanceof Error ? e.message : e);
  process.exit(1);
});
