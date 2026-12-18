import postgres from "postgres";

/** Resolve emergencies left open by an interrupted run, so their alerts don't block other tests. */
export default async function globalSetup() {
  const url = process.env.DATABASE_URL ?? "postgres://karma:karma@localhost:5433/karma_thalo";
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    await sql`update incident set status = 'resolved', resolved_at = now() where status <> 'resolved' and title like 'E2E %'`;
  } finally {
    await sql.end();
  }
}
