// Applies the committed SQL migrations in ./drizzle. Used by the production image on start
// (drizzle-kit is a dev tool and isn't shipped). Run locally: pnpm tsx --env-file=.env scripts/migrate.ts
import path from "node:path";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const pg = postgres(url, { max: 1, onnotice: () => {} });
  try {
    await migrate(drizzle(pg), { migrationsFolder: path.resolve(process.env.MIGRATIONS_DIR ?? "drizzle") });
    console.log("✓ database is up to date");
  } finally {
    await pg.end();
  }
}

main().catch((e) => {
  console.error("✗ migration failed:", e instanceof Error ? e.message : e);
  process.exit(1);
});
