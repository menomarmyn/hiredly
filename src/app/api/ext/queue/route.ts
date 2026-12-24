import { NextResponse } from "next/server";
import { withUser } from "@/db";
import { extUser, extQueue } from "@/core/ext";

export const dynamic = "force-dynamic";

/** Approved applications the extension may submit now (respects pause and the daily limit). */
export async function GET(req: Request) {
  const uid = await extUser(req);
  if (!uid) return NextResponse.json({ error: "Неверный ключ расширения" }, { status: 401 });
  return withUser(uid, async () => {
    return NextResponse.json(await extQueue(5));
  });
}
