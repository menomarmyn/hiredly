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
// Row-level security does nothing for roles that bypass it; refuse to deploy on such a role.
const { rows } = await pool.query("select rolsuper or rolbypassrls as bypass from pg_roles where rolname = current_user");
await pool.end();
if (rows[0]?.bypass && process.env.ALLOW_RLS_BYPASS !== "1") {
  console.error("The database role bypasses row-level security: users could see each other's data. Use a role without SUPERUSER/BYPASSRLS.");
  process.exit(1);
}
console.log("migrations applied");
