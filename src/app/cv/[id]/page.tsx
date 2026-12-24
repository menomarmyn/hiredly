import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { ChevronLeft } from "lucide-react";
import { db, schema } from "@/db";
import { userPage } from "@/lib/auth";
import { aiConfigured } from "@/core/ai";
import { sanitizeCv } from "@/core/cv";
import { CvEditor } from "@/components/cv/editor";

async function CvPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [cv] = await db.select().from(schema.cvs).where(eq(schema.cvs.id, id));
  if (!cv) notFound();
  return (
    <div className="space-y-3">
      <Link href="/cv" className="inline-flex items-center gap-1 text-sm text-muted hover:text-ink"><ChevronLeft size={16} />Все резюме</Link>
      <CvEditor id={cv.id} aiAvailable={aiConfigured()}
        initial={{ title: cv.title, lang: cv.lang, data: sanitizeCv(cv.data), review: cv.review ?? null, updatedAt: cv.updatedAt.toISOString() }} />
    </div>
  );
}

export default userPage(CvPage);
