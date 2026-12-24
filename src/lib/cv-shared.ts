/** Resume helpers shared by the server and the editor in the browser: no database or AI imports here. */
import type { CvData, CvEntry, profile } from "@/db/schema";

const uid = () => globalThis.crypto.randomUUID();

export const CV_LANGS = { ru: "русский", en: "английский", kk: "казахский" } as const;
export type CvLang = keyof typeof CV_LANGS;

export const emptyEntry = (): CvEntry => ({ id: uid(), title: "", org: "", place: "", start: "", end: "", bullets: [""] });

export function emptyCv(): CvData {
  return { fullName: "", headline: "", email: "", phone: "", location: "", links: [], summary: "", experience: [], education: [], projects: [], skills: [], languages: [] };
}

const s = (v: unknown, max = 2000) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const list = (v: unknown, max = 60, len = 200) => (Array.isArray(v) ? v.map((x) => s(x, len)).filter(Boolean).slice(0, max) : []);

function entries(v: unknown): CvEntry[] {
  if (!Array.isArray(v)) return [];
  return v.slice(0, 30).map((e) => {
    const o = (e ?? {}) as Record<string, unknown>;
    return { id: s(o.id, 64) || uid(), title: s(o.title, 200), org: s(o.org, 200), place: s(o.place, 120), start: s(o.start, 40), end: s(o.end, 40), bullets: list(o.bullets, 15, 600) };
  });
}

/** Clean and bound anything that came from the browser or from the AI before it is stored. */
export function sanitizeCv(v: unknown): CvData {
  const o = (v ?? {}) as Record<string, unknown>;
  return {
    fullName: s(o.fullName, 120), headline: s(o.headline, 160), email: s(o.email, 160), phone: s(o.phone, 60), location: s(o.location, 120),
    links: list(o.links, 6, 300), summary: s(o.summary, 2000),
    experience: entries(o.experience), education: entries(o.education), projects: entries(o.projects),
    skills: list(o.skills, 40, 60), languages: list(o.languages, 10, 80),
  };
}

/** A first draft from what the user already entered in their profile. */
export function cvFromProfile(p: typeof profile.$inferSelect | undefined, email: string): CvData {
  const cv = emptyCv();
  cv.email = email;
  if (!p) return cv;
  cv.fullName = p.fullName ?? "";
  cv.headline = p.desiredTitles?.[0] ?? "";
  cv.location = p.cities?.[0] ?? "";
  cv.skills = [...(p.skills ?? [])].slice(0, 25);
  return cv;
}

/** Plain text of the resume: used for AI requests and as resume text for vacancy matching. */
export function cvToText(d: CvData): string {
  const out: string[] = [];
  const line = (...p: string[]) => p.filter(Boolean).join(" · ");
  out.push(d.fullName, d.headline, line(d.location, d.email, d.phone, ...d.links));
  if (d.summary) out.push("", "О СЕБЕ", d.summary);
  const sec = (name: string, xs: CvEntry[]) => {
    if (!xs.length) return;
    out.push("", name);
    for (const e of xs) {
      out.push(line(e.title, e.org, e.place) + (e.start || e.end ? ` (${[e.start, e.end].filter(Boolean).join(" — ")})` : ""));
      for (const b of e.bullets.filter(Boolean)) out.push(`• ${b}`);
    }
  };
  sec("ОПЫТ РАБОТЫ", d.experience);
  sec("ПРОЕКТЫ", d.projects);
  sec("ОБРАЗОВАНИЕ", d.education);
  if (d.skills.length) out.push("", "НАВЫКИ", d.skills.join(", "));
  if (d.languages.length) out.push("", "ЯЗЫКИ", d.languages.join(", "));
  return out.filter((x, i, a) => x !== "" || a[i - 1] !== "").join("\n").trim();
}

// ---------- free rule-based check (no AI) ----------

export type CvCheck = { id: string; ok: boolean; weight: number; section: string; text: string; tip: string };

const WEAK = /^(отвечал|отвечала|участвовал|участвовала|занимался|занималась|помогал|помогала|работал с|работала с|responsible for|worked on|helped|assisted|involved in|duties included)/i;
const NUM = /\d|%|₸|\$|€|x\d|×/;
const PRONOUN = /(^|[\s,.])(я|мне|мой|моя|мои|меня)(?=[\s,.!?]|$)/i;

/** Deterministic checks that recruiters and ATS filters care about. Always available, costs nothing. */
export function checkCv(d: CvData): { score: number; checks: CvCheck[] } {
  const bullets = [...d.experience, ...d.projects].flatMap((e) => e.bullets.filter(Boolean));
  const withNumbers = bullets.filter((b) => NUM.test(b)).length;
  const weak = bullets.filter((b) => WEAK.test(b.trim()));
  const long = bullets.filter((b) => b.length > 220);
  const words = cvToText(d).split(/\s+/).filter(Boolean).length;
  const undated = d.experience.filter((e) => !e.start);
  const thin = d.experience.filter((e) => e.bullets.filter(Boolean).length < 2);
  const allText = [d.summary, ...bullets].join(" ");
  const checks: CvCheck[] = [
    { id: "contacts", weight: 10, section: "Контакты", ok: !!d.email && !!d.phone, text: "Есть email и телефон", tip: "Добавьте и email, и телефон — без них рекрутер не свяжется." },
    { id: "headline", weight: 6, section: "Заголовок", ok: d.headline.length >= 3, text: "Указана желаемая должность", tip: "Напишите под именем должность, на которую откликаетесь, например «Product Manager»." },
    { id: "summary", weight: 10, section: "О себе", ok: d.summary.length >= 120 && d.summary.length <= 700, text: "Блок «О себе» 2–4 предложения", tip: d.summary.length < 120 ? "Расширьте «О себе» до 2–4 предложений: кто вы, сильная сторона, главный результат." : "Сократите «О себе» до 2–4 предложений — длинный блок не дочитывают." },
    { id: "experience", weight: 14, section: "Опыт", ok: d.experience.length > 0 || d.projects.length >= 2, text: "Есть опыт работы или проекты", tip: "Добавьте опыт работы. Если его мало — стажировки, фриланс или учебные проекты с результатами." },
    { id: "dates", weight: 6, section: "Опыт", ok: d.experience.length > 0 && undated.length === 0, text: "У каждого места работы указаны даты", tip: undated.length ? `Укажите даты для: ${undated.map((e) => e.org || e.title).slice(0, 3).join(", ")}.` : "Укажите даты начала и окончания работы." },
    { id: "bullets", weight: 10, section: "Опыт", ok: d.experience.length > 0 && thin.length === 0, text: "По 2+ пункта на каждое место", tip: "Опишите каждое место 2–5 пунктами: что сделали и какой результат." },
    { id: "numbers", weight: 14, section: "Опыт", ok: bullets.length > 0 && withNumbers / bullets.length >= 0.4, text: "Результаты подкреплены цифрами", tip: `Цифры есть в ${withNumbers} из ${bullets.length} пунктов. Добавьте метрики: %, суммы, сроки, количество клиентов.` },
    { id: "weak", weight: 8, section: "Опыт", ok: bullets.length > 0 && weak.length === 0, text: "Пункты начинаются с действия", tip: weak.length ? `Замените «${weak[0].slice(0, 40)}…» на глагол результата: «Запустил», «Сократил», «Увеличил».` : "Начинайте пункты с глагола действия." },
    { id: "long", weight: 4, section: "Опыт", ok: long.length === 0, text: "Пункты короткие (до 2 строк)", tip: "Разбейте длинные пункты: один пункт — одно достижение." },
    { id: "skills", weight: 8, section: "Навыки", ok: d.skills.length >= 6 && d.skills.length <= 25, text: "6–25 ключевых навыков", tip: d.skills.length < 6 ? "Добавьте навыки из вакансий, на которые откликаетесь: ATS ищет совпадения слов." : "Оставьте самые сильные навыки — длинный список размывает фокус." },
    { id: "education", weight: 4, section: "Образование", ok: d.education.length > 0, text: "Указано образование", tip: "Добавьте образование или курсы." },
    { id: "languages", weight: 3, section: "Языки", ok: d.languages.length > 0, text: "Указаны языки", tip: "Укажите языки и уровень, например «Английский — B2»." },
    { id: "length", weight: 2, section: "Объём", ok: words >= 200 && words <= 900, text: "Объём на 1–2 страницы", tip: words < 200 ? "Резюме слишком короткое — добавьте результаты по опыту." : "Сократите до 1–2 страниц: уберите старый и нерелевантный опыт." },
    { id: "pronouns", weight: 1, section: "Стиль", ok: !PRONOUN.test(allText), text: "Без «я / мой»", tip: "В резюме принято писать без «я» и «мой»: «Запустил продукт», а не «Я запустил продукт»." },
  ];
  const total = checks.reduce((a, c) => a + c.weight, 0);
  const got = checks.reduce((a, c) => a + (c.ok ? c.weight : 0), 0);
  return { score: Math.round((got / total) * 100), checks };
}

