"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { desc, eq } from "drizzle-orm";
import { db, rootDb, requireUserId, schema } from "@/db";
import { asUser } from "@/lib/auth";
import { isLimited, recordHit } from "@/lib/ratelimit";
import { AiUnavailable, aiConfigured } from "@/core/ai";
import { getProfile } from "@/core/state";
import { aiImportCv, aiImprove, aiReviewCv, cvFromProfile, cvToText, emptyCv, sanitizeCv, CV_LANGS, type CvLang, type ImproveKind } from "@/core/cv";
import type { CvReview } from "@/db/schema";

const MAX_CVS = 10;
const AI_WINDOW = 3600_000, AI_PER_HOUR = 30;

type Fail = { error: string };

function aiGate(): Fail | null {
  if (!aiConfigured()) return { error: "AI не подключён на сервере." };
  const key = `cv-ai:${requireUserId()}`;
  if (isLimited(key, AI_PER_HOUR, AI_WINDOW)) return { error: "Слишком много AI-запросов за час. Попробуйте позже." };
  recordHit(key, AI_WINDOW);
  return null;
}

const aiError = (e: unknown): Fail => ({ error: e instanceof AiUnavailable ? e.message : "AI не ответил. Попробуйте ещё раз." });

async function loadCv(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [cv] = await db.select().from(schema.cvs).where(eq(schema.cvs.id, id));
  return cv ?? null;
}

/** New resume: empty, prefilled from the profile, or imported from an uploaded file by AI. */
export async function createCv(from: "blank" | "profile" | "upload", resumeId?: string): Promise<Fail | void> {
  const id = await asUser(async (): Promise<string | Fail> => {
    const count = (await db.select({ id: schema.cvs.id }).from(schema.cvs)).length;
    if (count >= MAX_CVS) return { error: `Можно хранить до ${MAX_CVS} резюме. Удалите лишнее.` };
    const [u] = await rootDb().select({ email: schema.users.email }).from(schema.users).where(eq(schema.users.id, requireUserId()));
    let data = from === "profile" ? cvFromProfile(await getProfile(), u?.email ?? "") : emptyCv();
    let title = from === "profile" ? "Резюме из профиля" : "Новое резюме";
    if (from === "upload") {
      const [r] = resumeId
        ? await db.select().from(schema.resumes).where(eq(schema.resumes.id, resumeId))
        : await db.select().from(schema.resumes).where(eq(schema.resumes.kind, "original")).orderBy(desc(schema.resumes.createdAt)).limit(1);
      if (!r?.text) return { error: "Сначала загрузите резюме в PDF или DOCX." };
      const gate = aiGate(); if (gate) return gate;
      try { data = await aiImportCv(r.text); } catch (e) { return aiError(e); }
      if (!data.email) data.email = u?.email ?? "";
      title = r.title.replace(/\.(pdf|docx?)$/i, "") || "Импорт";
    }
    const [row] = await db.insert(schema.cvs).values({ title, data }).returning({ id: schema.cvs.id });
    return row.id;
  });
  if (typeof id !== "string") return id;
  redirect(`/cv/${id}`);
}

export async function saveCv(id: string, input: { title: string; lang: string; data: unknown }): Promise<{ ok: true; savedAt: string } | Fail> {
  return asUser(async () => {
    const lang = (Object.keys(CV_LANGS).includes(input.lang) ? input.lang : "ru") as CvLang;
    const res = await db.update(schema.cvs)
      .set({ title: String(input.title ?? "").trim().slice(0, 120) || "Резюме", lang, data: sanitizeCv(input.data), updatedAt: new Date() })
      .where(eq(schema.cvs.id, id)).returning({ id: schema.cvs.id });
    if (!res.length) return { error: "Резюме не найдено" };
    return { ok: true as const, savedAt: new Date().toISOString() };
  });
}

export async function deleteCv(id: string) {
  await asUser(() => db.delete(schema.cvs).where(eq(schema.cvs.id, id)));
  revalidatePath("/cv");
  redirect("/cv");
}

export async function duplicateCv(id: string) {
  const newId = await asUser(async () => {
    const cv = await loadCv(id);
    if (!cv) return null;
    const [row] = await db.insert(schema.cvs).values({ title: `${cv.title} (копия)`.slice(0, 120), lang: cv.lang, data: cv.data }).returning({ id: schema.cvs.id });
    return row.id;
  });
  if (newId) redirect(`/cv/${newId}`);
}

/** AI review of the saved resume, optionally against a target role or pasted vacancy text. */
export async function reviewCv(id: string, target: string): Promise<{ review: CvReview } | Fail> {
  return asUser(async () => {
    const cv = await loadCv(id);
    if (!cv) return { error: "Резюме не найдено" };
    const gate = aiGate(); if (gate) return gate;
    try {
      const review = await aiReviewCv(cv.data, target.trim() || null);
      await db.update(schema.cvs).set({ review }).where(eq(schema.cvs.id, id));
      return { review };
    } catch (e) { return aiError(e); }
  });
}

/** AI rewrite of one part; the editor shows it as a suggestion the user accepts or rejects. */
export async function improveCvPart(id: string, kind: ImproveKind, input: { text?: string; bullets?: string[]; role?: string; org?: string }, current: unknown): Promise<{ text?: string; bullets?: string[] } | Fail> {
  return asUser(async () => {
    const cv = await loadCv(id);
    if (!cv) return { error: "Резюме не найдено" };
    if (!["summary", "bullets", "headline"].includes(kind)) return { error: "bad kind" };
    const gate = aiGate(); if (gate) return gate;
    try { return await aiImprove(kind, input, sanitizeCv(current), cv.lang as CvLang); } catch (e) { return aiError(e); }
  });
}

/** Use this resume for vacancy matching and application materials (becomes the latest "original"). */
export async function setCvForMatching(id: string): Promise<{ ok: true } | Fail> {
  const r = await asUser(async () => {
    const cv = await loadCv(id);
    if (!cv) return { error: "Резюме не найдено" };
    const text = cvToText(cv.data);
    if (text.length < 100) return { error: "Резюме пока слишком короткое." };
    await db.insert(schema.resumes).values({ kind: "original", title: `${cv.title} (конструктор)`.slice(0, 200), text });
    return { ok: true as const };
  });
  revalidatePath("/profile");
  return r;
}
