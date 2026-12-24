import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { safeEqual } from "@/lib/crypto";
import { signInUser } from "@/lib/users";
import { createSessionToken, SESSION_COOKIE, sessionCookieOptions } from "@/lib/session";
import { googleRedirectUri } from "../../google-config";

const JWKS = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));

/** Google sends the user back here: check state, exchange the code, verify the ID token, sign in. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const fail = (reason: string) => {
    const res = NextResponse.redirect(new URL(`/login?error=${reason}`, req.url));
    res.cookies.set("hl_g_state", "", { path: "/", maxAge: 0 });
    res.cookies.set("hl_g_nonce", "", { path: "/", maxAge: 0 });
    return res;
  };
  const jar = await cookies();
  const state = jar.get("hl_g_state")?.value, nonce = jar.get("hl_g_nonce")?.value;
  const code = url.searchParams.get("code");
  if (!code || !state || !nonce || !safeEqual(url.searchParams.get("state") ?? "", state)) return fail("google_state");
  const clientId = process.env.GOOGLE_CLIENT_ID, clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) return fail("google_off");

  const tok = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ code, client_id: clientId, client_secret: clientSecret, redirect_uri: googleRedirectUri(req), grant_type: "authorization_code" }),
    signal: AbortSignal.timeout(15000),
  }).then((r) => (r.ok ? r.json() : null)).catch(() => null) as { id_token?: string } | null;
  if (!tok?.id_token) return fail("google_token");

  let claims: { sub?: string; email?: string; email_verified?: boolean; name?: string; picture?: string; nonce?: string };
  try {
    ({ payload: claims } = await jwtVerify(tok.id_token, JWKS, { issuer: ["https://accounts.google.com", "accounts.google.com"], audience: clientId }));
  } catch {
    return fail("google_token");
  }
  if (!claims.sub || !claims.email || claims.email_verified !== true || claims.nonce !== nonce) return fail("google_email");

  const { user, created } = await signInUser({ email: claims.email, name: claims.name, avatarUrl: claims.picture ?? null, googleSub: claims.sub });
  const res = NextResponse.redirect(new URL(created ? "/profile?welcome=1" : "/", req.url));
  res.cookies.set(SESSION_COOKIE, await createSessionToken(user.id), sessionCookieOptions);
  res.cookies.set("hl_g_state", "", { path: "/", maxAge: 0 });
  res.cookies.set("hl_g_nonce", "", { path: "/", maxAge: 0 });
  return res;
}
