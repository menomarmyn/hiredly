import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { sql } from "drizzle-orm";
import { db, rootDb, schema, withUser, getPool, currentUserId } from "@/db";

const hasDb = !!process.env.DATABASE_URL;

describe.runIf(hasDb)("data isolation between users", () => {
  let a = "", b = "";
  beforeAll(async () => {
    const tag = Date.now();
    [{ id: a }] = await rootDb().insert(schema.users).values({ email: `a${tag}@test.kz` }).returning({ id: schema.users.id });
    [{ id: b }] = await rootDb().insert(schema.users).values({ email: `b${tag}@test.kz` }).returning({ id: schema.users.id });
  });
  afterAll(async () => { await rootDb().delete(schema.users).where(sql`${schema.users.id} in (${a}, ${b})`); });

  it("each user sees only their own rows", async () => {
    await withUser(a, () => db.insert(schema.cvs).values({ title: "A's CV", data: {} as never }));
    await withUser(b, () => db.insert(schema.cvs).values({ title: "B's CV", data: {} as never }));
    const seenByA = await withUser(a, () => db.select().from(schema.cvs));
    const seenByB = await withUser(b, () => db.select().from(schema.cvs));
    expect(seenByA.map((r) => r.title)).toEqual(["A's CV"]);
    expect(seenByB.map((r) => r.title)).toEqual(["B's CV"]);
    expect(seenByA[0].userId).toBe(a);
  });

  it("a user cannot change or delete another user's rows", async () => {
    const upd = await withUser(b, () => db.update(schema.cvs).set({ title: "hacked" }).returning());
    expect(upd.every((r) => r.userId === b)).toBe(true);
    const aRows = await withUser(a, () => db.select().from(schema.cvs));
    expect(aRows[0].title).toBe("A's CV");
  });

  it("a user cannot write a row owned by someone else", async () => {
    const err = await withUser(b, () => db.insert(schema.cvs).values({ userId: a, title: "planted", data: {} as never })).catch((e) => e);
    expect(String((err as { cause?: Error }).cause?.message)).toMatch(/row-level security/);
  });

  it("without a signed-in user nothing is visible and writes fail", async () => {
    expect(currentUserId()).toBeNull();
    expect(await db.select().from(schema.cvs)).toEqual([]);
    await expect(db.insert(schema.cvs).values({ title: "x", data: {} as never })).rejects.toThrow();
  });

  it("the user setting does not leak to the next request on the same connection", async () => {
    await withUser(a, async () => { await db.select().from(schema.cvs); });
    const c = await getPool().connect();
    try {
      const r = await c.query("select current_setting('app.user_id', true) as v");
      expect(r.rows[0].v ?? "").toBe("");
    } finally { c.release(); }
  });

  it("parallel requests of two users stay separate", async () => {
    const [ra, rb] = await Promise.all([
      withUser(a, async () => { await new Promise((r) => setTimeout(r, 30)); return db.select().from(schema.cvs); }),
      withUser(b, () => db.select().from(schema.cvs)),
    ]);
    expect(ra.every((r) => r.userId === a) && ra.length > 0).toBe(true);
    expect(rb.every((r) => r.userId === b) && rb.length > 0).toBe(true);
  });
});
