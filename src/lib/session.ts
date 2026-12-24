import { SignJWT, jwtVerify } from "jose";

export const SESSION_COOKIE = "hl_session";
const MAX_AGE_DAYS = 30;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function secret() {
  const s = process.env.APP_SECRET;
  if (!s || s.length < 32) throw new Error("APP_SECRET must be set (at least 32 characters)");
  return new TextEncoder().encode("session:" + s);
}

/** Signed session for one user (sub = users.id). */
export async function createSessionToken(userId: string): Promise<string> {
  if (!UUID.test(userId)) throw new Error("bad user id");
  return new SignJWT({ sub: userId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE_DAYS}d`)
    .sign(secret());
}

/** The user id in a valid session token, otherwise null. Runs in middleware (edge) and on the server. */
export async function verifySessionToken(token: string | undefined): Promise<string | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret(), { algorithms: ["HS256"] });
    return typeof payload.sub === "string" && UUID.test(payload.sub) ? payload.sub : null;
  } catch {
    return null;
  }
}

export const sessionCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production" && process.env.INSECURE_COOKIES !== "1",
  sameSite: "lax" as const,
  path: "/",
  maxAge: MAX_AGE_DAYS * 24 * 3600,
};
