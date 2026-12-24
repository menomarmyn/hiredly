import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { FileText, Upload, UserRound, Plus } from "lucide-react";
import { db, schema } from "@/db";
import { userPage } from "@/lib/auth";
import { aiConfigured } from "@/core/ai";
import { checkCv } from "@/core/cv";
import { PageHeader, fmtDate } from "@/components/ui";
import { NewCvButton } from "@/components/cv/new-cv-button";

function Score({ n, ai }: { n: number; ai: boolean }) {
  const tone = n >= 75 ? "bg-lime text-forest" : n >= 50 ? "bg-mint text-forest" : "bg-[#F2D7A6] text-[#3D2A00]";
  return (
    <div className={`flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-2xl ${tone}`} title={ai ? "Оценка AI" : "Автоматическая проверка"}>
      <span className="display text-[20px] font-extrabold leading-none">{n}</span>
      <span className="text-[10px] font-semibold opacity-75">{ai ? "AI" : "чек"}</span>
    </div>
  );
}

async function CvListPage() {
  const cvs = await db.select().from(schema.cvs).orderBy(desc(schema.cvs.updatedAt));
  const [upload] = await db.select({ id: schema.resumes.id, title: schema.resumes.title }).from(schema.resumes)
    .where(eq(schema.resumes.kind, "original")).orderBy(desc(schema.resumes.createdAt)).limit(1);
  const ai = aiConfigured();
  return (
    <div className="stagger space-y-4">
      <PageHeader title="Резюме" note="твоя визитка" subtitle="Соберите резюме в конструкторе, проверьте его и улучшите формулировки с AI. Готовое — скачайте в PDF." />

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="card flex flex-col gap-3">
          <Plus className="text-accent" size={22} />
          <div><div className="h2">С нуля</div><p className="mt-1 text-sm text-muted">Пустой шаблон с подсказками по каждому разделу.</p></div>
          <NewCvButton from="blank" className="btn-primary">Создать</NewCvButton>
        </div>
        <div className="card flex flex-col gap-3">
          <UserRound className="text-accent" size={22} />
          <div><div className="h2">Из профиля</div><p className="mt-1 text-sm text-muted">Имя, должность, город и навыки подставятся сами.</p></div>
          <NewCvButton from="profile">Заполнить из профиля</NewCvButton>
        </div>
        <div className="card flex flex-col gap-3">
          <Upload className="text-accent" size={22} />
          <div><div className="h2">Из файла</div><p className="mt-1 text-sm text-muted">{upload ? <>AI разложит «{upload.title}» по разделам — без выдуманных фактов.</> : <>Загрузите PDF или DOCX в <Link className="underline" href="/profile">профиле</Link>, и AI разложит его по разделам.</>}</p></div>
          <NewCvButton from="upload" resumeId={upload?.id} disabled={!upload || !ai} pendingLabel="AI разбирает файл…">Импортировать</NewCvButton>
        </div>
      </div>

      <div className="card">
        <div className="h2 mb-2">Мои резюме</div>
        {cvs.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted">Пока пусто. Начните с одного из вариантов выше.</p>
        ) : (
          <ul className="divide-y divide-line">
            {cvs.map((cv) => {
              const n = cv.review?.score ?? checkCv(cv.data).score;
              return (
                <li key={cv.id}>
                  <Link href={`/cv/${cv.id}`} className="flex items-center gap-4 py-3 transition-opacity hover:opacity-80">
                    <Score n={n} ai={!!cv.review} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 font-semibold"><FileText size={16} className="shrink-0 text-muted" /><span className="truncate">{cv.title}</span></div>
                      <div className="mt-0.5 truncate text-sm text-muted">{[cv.data.fullName, cv.data.headline].filter(Boolean).join(" — ") || "Не заполнено"}</div>
                    </div>
                    <span className="hidden text-sm text-muted sm:block">{fmtDate(cv.updatedAt)}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

export default userPage(CvListPage);
