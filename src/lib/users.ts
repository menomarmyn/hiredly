import "server-only";
import { createHmac, randomInt } from "node:crypto";
import { and, eq, gte, isNull, sql, desc } from "drizzle-orm";
import { rootDb, schema, withUser, db } from "@/db";
import { safeEqual } from "./crypto";

export const CODE_TTL_MIN = 10;
export const MAX_CODE_ATTEMPTS = 5;
export const MAX_CODES_PER_HOUR = 5;

export const normalizeEmail = (e: string) => e.trim().toLowerCase();
export const validEmail = (e: string) => e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);

function hashCode(email: string, code: string) {
  const s = process.env.APP_SECRET;
  if (!s || s.length < 32) throw new Error("APP_SECRET must be set (at least 32 characters)");
  return createHmac("sha256", "login-code:" + s).update(`${email}\n${code}`).digest("hex");
}

/** New 6-digit code for this email. Refuses when too many were requested in the last hour. */
export async function issueLoginCode(emailRaw: string): Promise<{ ok: true; code: string } | { ok: false; error: string }> {
  const email = normalizeEmail(emailRaw);
  if (!validEmail(email)) return { ok: false, error: "Неверный email" };
  const [r] = await rootDb().select({ n: sql<number>`count(*)::int` }).from(schema.authCodes)
    .where(and(eq(schema.authCodes.email, email), gte(schema.authCodes.createdAt, new Date(Date.now() - 3600_000))));
  if ((r?.n ?? 0) >= MAX_CODES_PER_HOUR) return { ok: false, error: "Слишком много кодов за час. Попробуйте позже." };
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await rootDb().insert(schema.authCodes).values({ email, codeHash: hashCode(email, code), expiresAt: new Date(Date.now() + CODE_TTL_MIN * 60_000) });
  return { ok: true, code };
}

/** Check the latest unused code for this email. Each wrong try counts; a used or expired code never works again. */
export async function consumeLoginCode(emailRaw: string, codeRaw: string): Promise<{ ok: true; email: string } | { ok: false; error: string }> {
  const email = normalizeEmail(emailRaw);
  const code = codeRaw.replace(/\D/g, "");
  if (!validEmail(email) || code.length !== 6) return { ok: false, error: "Введите 6 цифр из письма" };
  const [row] = await rootDb().select().from(schema.authCodes)
    .where(and(eq(schema.authCodes.email, email), isNull(schema.authCodes.usedAt)))
    .orderBy(desc(schema.authCodes.createdAt)).limit(1);
  if (!row || row.expiresAt < new Date()) return { ok: false, error: "Код устарел или уже использован. Запросите новый." };
  if (row.attempts >= MAX_CODE_ATTEMPTS) return { ok: false, error: "Слишком много попыток. Запросите новый код." };
  if (!safeEqual(hashCode(email, code), row.codeHash)) {
    await rootDb().update(schema.authCodes).set({ attempts: row.attempts + 1 }).where(eq(schema.authCodes.id, row.id));
    return { ok: false, error: "Неверный код" };
  }
  // Mark used only if still unused, so two parallel requests cannot both sign in with one code.
  const used = await rootDb().update(schema.authCodes).set({ usedAt: new Date() })
    .where(and(eq(schema.authCodes.id, row.id), isNull(schema.authCodes.usedAt))).returning({ id: schema.authCodes.id });
  if (!used.length) return { ok: false, error: "Код уже использован" };
  return { ok: true, email };
}

/**
 * Find or create the account for a verified email (and Google id, if any). New accounts get an empty
 * profile and default settings; the name from Google goes into the profile.
 */
export async function signInUser(input: { email: string; name?: string; avatarUrl?: string | null; googleSub?: string }): Promise<{ user: typeof schema.users.$inferSelect; created: boolean }> {
  const email = normalizeEmail(input.email);
  const r = rootDb();
  let [user] = input.googleSub ? await r.select().from(schema.users).where(eq(schema.users.googleSub, input.googleSub)) : [];
  if (!user) [user] = await r.select().from(schema.users).where(eq(schema.users.email, email));
  let created = false;
  if (!user) {
    [user] = await r.insert(schema.users).values({ email, name: input.name ?? "", avatarUrl: input.avatarUrl ?? null, googleSub: input.googleSub ?? null })
      .onConflictDoNothing().returning();
    if (!user) [user] = await r.select().from(schema.users).where(eq(schema.users.email, email)); // created by a parallel request
    else created = true;
  }
  const patch: Partial<typeof schema.users.$inferInsert> = { lastLoginAt: new Date() };
  if (input.googleSub && !user.googleSub) patch.googleSub = input.googleSub;
  if (input.name && !user.name) patch.name = input.name;
  if (input.avatarUrl && !user.avatarUrl) patch.avatarUrl = input.avatarUrl;
  [user] = await r.update(schema.users).set(patch).where(eq(schema.users.id, user.id)).returning();
  if (created) {
    await withUser(user.id, async () => {
      await db.insert(schema.profile).values({ fullName: input.name ?? "" }).onConflictDoNothing();
      await db.insert(schema.settings).values({}).onConflictDoNothing();
    });
  }
  return { user, created };
}
