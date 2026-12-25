import { AsyncLocalStorage } from "node:async_hooks";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";
import { cleanDatabaseUrl } from "@/lib/dburl";

type Db = NodePgDatabase<typeof schema>;
type Store = { db: Db; userId: string; closed: boolean };
const g = globalThis as unknown as { __pool?: Pool; __db?: Db; __als?: AsyncLocalStorage<Store> };

export function getPool(): Pool {
  if (!g.__pool) {
    // A direct connection, not a transaction pooler (Neon: *_UNPOOLED): the current user is kept as
    // session state on the connection, which a pooler could hand to another server connection mid-request.
    const url = cleanDatabaseUrl(process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL);
    if (!url) throw new Error("DATABASE_URL is not set");
    const pool = new Pool({ connectionString: url, max: Number(process.env.DB_POOL_MAX ?? 5), connectionTimeoutMillis: 15000 });
    // Work as the role without BYPASSRLS (migration 0002), so row-level security applies to every query.
    const role = process.env.DB_APP_ROLE ?? "hiredly_rls";
    if (role !== "none") {
      pool.on("connect", (c) => {
        c.query(`set role "${role.replace(/"/g, "")}"`).catch((e: Error) => console.error(`set role ${role} failed:`, e.message));
      });
    }
    g.__pool = pool;
  }
  return g.__pool;
}

const als = (g.__als ??= new AsyncLocalStorage());

/** Connection without a user: sees only the tables that are not row-level-secured (users, auth_codes). */
export function rootDb(): Db {
  if (!g.__db) g.__db = drizzle(getPool(), { schema });
  return g.__db;
}

/**
 * `db` is the current user's view of the database. Inside withUser() it runs on a connection where
 * app.user_id is set, so row-level security returns only that user's rows and new rows get their user_id.
 * Outside withUser() it falls back to rootDb(): per-user tables then return nothing and inserts fail,
 * so a forgotten wrapper can never show one user's data to another.
 */
export const db: Db = new Proxy({} as Db, {
  get(_t, prop) {
    const store = als.getStore();
    // Work left running after its request ended (e.g. a timed-out tool) must not reuse the connection,
    // which may already serve another user.
    if (store?.closed) throw new Error("database used after the request finished");
    return Reflect.get(store?.db ?? rootDb(), prop);
  },
});

/** The user whose data the current code works with, or null outside withUser(). */
export const currentUserId = (): string | null => als.getStore()?.userId ?? null;

export function requireUserId(): string {
  const id = currentUserId();
  if (!id) throw new Error("no user context");
  return id;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Run fn as the given user: one pooled connection with app.user_id set for the whole call. */
export async function withUser<T>(userId: string, fn: () => Promise<T>): Promise<T> {
  if (!UUID.test(userId)) throw new Error("bad user id");
  const outer = als.getStore();
  if (outer?.userId === userId && !outer.closed) return fn();
  const client = await getPool().connect();
  const store: Store = { db: drizzle(client, { schema }), userId, closed: false };
  let broken: Error | undefined;
  try {
    // Role and user together: if switching to the safe role fails, the request fails instead of bypassing RLS.
    const role = process.env.DB_APP_ROLE ?? "hiredly_rls";
    if (role === "none") await client.query("select set_config('app.user_id', $1, false)", [userId]);
    else await client.query("select set_config('role', $2, false), set_config('app.user_id', $1, false)", [userId, role]);
    return await als.run(store, fn);
  } finally {
    store.closed = true;
    await client.query("select set_config('app.user_id', '', false)").catch((e: Error) => { broken = e; });
    // A connection whose reset failed is destroyed rather than returned to the pool with the old user on it.
    client.release(broken);
  }
}

export { schema };
