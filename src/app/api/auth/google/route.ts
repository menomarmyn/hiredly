import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { googleRedirectUri } from "../google-config";

/** Start "Sign in with Google": redirect to Google with a random state kept in a short-lived cookie. */
export async function GET(req: Request) {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId) return NextResponse.redirect(new URL("/login?error=google_off", req.url));
  const state = randomBytes(24).toString("base64url");
  const nonce = randomBytes(24).toString("base64url");
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: clientId, redirect_uri: googleRedirectUri(req), response_type: "code",
    scope: "openid email profile", state, nonce, prompt: "select_account",
  }).toString();
  const res = NextResponse.redirect(url);
  const opts = { httpOnly: true, secure: process.env.NODE_ENV === "production" && process.env.INSECURE_COOKIES !== "1", sameSite: "lax" as const, path: "/", maxAge: 600 };
  res.cookies.set("hl_g_state", state, opts);
  res.cookies.set("hl_g_nonce", nonce, opts);
  return res;
}
