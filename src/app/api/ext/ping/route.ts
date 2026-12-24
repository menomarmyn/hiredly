import { NextResponse } from "next/server";
import { withUser } from "@/db";
import { extUser } from "@/core/ext";

export const dynamic = "force-dynamic";

/** The extension checks its key here. */
export async function GET(req: Request) {
  const uid = await extUser(req);
  if (!uid) return NextResponse.json({ error: "Неверный ключ расширения" }, { status: 401 });
  return withUser(uid, async () => {
    return NextResponse.json({ ok: true, app: "Hiredly" });
  });
}
