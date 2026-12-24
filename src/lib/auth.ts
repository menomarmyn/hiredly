import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { rootDb, schema, withUser } from "@/db";
import { SESSION_COOKIE, verifySessionToken } from "./session";

export type SessionUser = typeof schema.users.$inferSelect;

/** The signed-in user's id from the session cookie, or null. */
export async function sessionUserId(): Promise<string | null> {
  const jar = await cookies();
  return verifySessionToken(jar.get(SESSION_COOKIE)?.value);
}

/** The signed-in user's account row, or null (also null if the account was deleted). */
export async function sessionUser(): Promise<SessionUser | null> {
  const id = await sessionUserId();
  if (!id) return null;
  const [u] = await rootDb().select().from(schema.users).where(eq(schema.users.id, id));
  return u ?? null;
}

/**
 * Wrap a server component page: no session → /login; otherwise the page runs as that user,
 * so every query inside sees only their rows.
 */
export function userPage<P>(fn: (props: P, user: SessionUser) => Promise<React.ReactNode>) {
  return async function Page(props: P) {
    const user = await sessionUser();
    if (!user) redirect("/login");
    return withUser(user.id, () => fn(props, user));
  };
}

/** Wrap a server action or route body. Throws "unauthorized" without a session. */
export async function asUser<T>(fn: (user: SessionUser) => Promise<T>): Promise<T> {
  const user = await sessionUser();
  if (!user) throw new Error("unauthorized");
  return withUser(user.id, () => fn(user));
}
