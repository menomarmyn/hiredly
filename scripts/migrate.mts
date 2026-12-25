import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";
import { cleanDatabaseUrl } from "../src/lib/dburl";

// Migrations take locks and run in transactions: use the direct connection when the host provides one (Neon: *_UNPOOLED).
const url = cleanDatabaseUrl(process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL);
if (!url) {
  console.log("DATABASE_URL is not set: migrations skipped");
  process.exit(0);
}
const pool = new Pool({ connectionString: url });
await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
// The app connects as the owner and switches to hiredly_rls (src/db/index.ts). Check that this works and
// that row-level security really applies to it, or refuse to deploy: users could see each other's data.
const role = process.env.DB_APP_ROLE ?? "hiredly_rls";
const c = await pool.connect();
let problem = "";
try {
  if (role !== "none") await c.query(`set role "${role.replace(/"/g, "")}"`);
  const { rows } = await c.query("select rolsuper or rolbypassrls as bypass from pg_roles where rolname = current_user");
  if (rows[0]?.bypass) problem = `role ${role === "none" ? "of the connection" : role} bypasses row-level security`;
  else {
    const { rows: seen } = await c.query("select count(*)::int as n from cvs");
    if (seen[0].n !== 0) problem = "rows are visible without a signed-in user";
  }
} catch (e) {
  problem = `cannot work as ${role}: ${(e as Error).message}`;
} finally {
  c.release();
  await pool.end();
}
if (problem && process.env.ALLOW_RLS_BYPASS !== "1") {
  console.error(`Row-level security check failed: ${problem}. Users could see each other's data.`);
  process.exit(1);
}
console.log("migrations applied");
