import { NextResponse } from "next/server";
import { isLimited, recordHit } from "@/lib/ratelimit";
import { issueLoginCode, normalizeEmail } from "@/lib/users";
import { loginCodeEmail, sendMail } from "@/lib/mail";

const WINDOW = 15 * 60_000;

/** Step 1 of email sign-in: send a 6-digit code. The same answer whether or not the account exists. */
export async function POST(req: Request) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (isLimited(`code:${ip}`, 10, WINDOW)) return NextResponse.json({ error: "Слишком много запросов. Подождите 15 минут." }, { status: 429 });
  recordHit(`code:${ip}`, WINDOW);
  const body = await req.json().catch(() => null) as { email?: unknown } | null;
  const email = normalizeEmail(String(body?.email ?? ""));
  const r = await issueLoginCode(email);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
  const m = loginCodeEmail(r.code);
  const sent = await sendMail(email, m.subject, m.text, m.html);
  if (!sent.ok) return NextResponse.json({ error: sent.error }, { status: 502 });
  return NextResponse.json({ ok: true });
}
