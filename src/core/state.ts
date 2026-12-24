import { db, schema } from "@/db";
import { decrypt, encrypt } from "@/lib/crypto";
import { ADAPTERS } from "@/sources/registry";

export async function getProfile() {
  // Row-level security limits both statements to the current user's row (user_id comes from the connection).
  await db.insert(schema.profile).values({}).onConflictDoNothing();
  const [p] = await db.select().from(schema.profile);
  return p;
}

export async function getSettings() {
  await db.insert(schema.settings).values({}).onConflictDoNothing();
  const [s] = await db.select().from(schema.settings);
  return s;
}

export async function updateSettings(patch: Partial<typeof schema.settings.$inferInsert>) {
  await getSettings();
  await db.update(schema.settings).set({ ...patch, updatedAt: new Date() });
}

export async function ensureSources() {
  for (const a of ADAPTERS) {
    await db.insert(schema.sources).values({ key: a.key, enabled: a.key === "remotive" ? false : false }).onConflictDoNothing();
  }
  return db.select().from(schema.sources);
}

export function readSecret(row: { secret: string | null }): Record<string, string> {
  if (!row.secret) return {};
  try { return JSON.parse(decrypt(row.secret)); } catch { return {}; }
}

export function writeSecret(obj: Record<string, string>): string | null {
  const clean = Object.fromEntries(Object.entries(obj).filter(([, v]) => v));
  return Object.keys(clean).length ? encrypt(JSON.stringify(clean)) : null;
}
