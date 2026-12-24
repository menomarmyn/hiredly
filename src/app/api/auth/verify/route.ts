import { NextResponse } from "next/server";
import { isLimited, recordHit } from "@/lib/ratelimit";
import { consumeLoginCode, signInUser } from "@/lib/users";
import { createSessionToken, SESSION_COOKIE, sessionCookieOptions } from "@/lib/session";

const WINDOW = 15 * 60_000;

/** Step 2 of email sign-in: check the code, create the account on first sign-in, set the session cookie. */
export async function POST(req: Request) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (isLimited(`verify:${ip}`, 20, WINDOW)) return NextResponse.json({ error: "Слишком много попыток. Подождите 15 минут." }, { status: 429 });
  recordHit(`verify:${ip}`, WINDOW);
  const body = await req.json().catch(() => null) as { email?: unknown; code?: unknown } | null;
  const r = await consumeLoginCode(String(body?.email ?? ""), String(body?.code ?? ""));
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
  const { user, created } = await signInUser({ email: r.email });
  const res = NextResponse.json({ ok: true, next: created ? "/profile?welcome=1" : "/" });
  res.cookies.set(SESSION_COOKIE, await createSessionToken(user.id), sessionCookieOptions);
  return res;
}
