/** Where Google sends the user back. APP_URL wins (set it in production); otherwise the request's own origin. */
export function googleRedirectUri(req: Request): string {
  const base = process.env.APP_URL?.replace(/\/$/, "") || new URL(req.url).origin;
  return `${base}/api/auth/google/callback`;
}
