"use client";
import { useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import { createPortal } from "react-dom";
import clsx from "clsx";
import { ArrowDown, ArrowUp, Check, Download, Plus, Sparkles, Trash2, X, Copy, Target, CircleAlert, CircleCheck } from "lucide-react";
import type { CvData, CvEntry, CvReview } from "@/db/schema";
import { CV_LANGS, checkCv, emptyEntry } from "@/lib/cv-shared";
import { CvSheet } from "./sheet";
import { deleteCv, duplicateCv, improveCvPart, reviewCv, saveCv, setCvForMatching } from "@/app/cv/actions";

type Suggestion = { key: string; text?: string; bullets?: string[] };
type Tab = "edit" | "preview" | "review";

const ENTRY_LABELS = {
  experience: { add: "Добавить место работы", title: "Должность", org: "Компания", hint: "Каждая строка — отдельный пункт. Начинайте с действия и добавляйте цифры: «Запустил онбординг — активация выросла на 18%»." },
  projects: { add: "Добавить проект", title: "Название проекта", org: "Где / для кого", hint: "Что сделали, на чём, и какой результат." },
  education: { add: "Добавить образование", title: "Специальность, степень", org: "Учебное заведение", hint: "Необязательно: награды, тема диплома, GPA, если высокий." },
} as const;

function Field({ label, children, action }: { label: string; children: ReactNode; action?: ReactNode }) {
  return (
    <label className="block">
      <span className="label flex items-center justify-between gap-2">{label}{action}</span>
      {children}
    </label>
  );
}

function AiButton({ onClick, busy, label = "Улучшить с AI", disabled }: { onClick: () => void; busy: boolean; label?: string; disabled?: boolean }) {
  return (
    <button type="button" onClick={(e) => { e.preventDefault(); onClick(); }} disabled={busy || disabled}
      className="inline-flex items-center gap-1 rounded-full bg-mint px-2.5 py-0.5 text-[12px] font-semibold text-forest transition-all hover:brightness-95 disabled:opacity-50 dark:bg-accent-soft dark:text-accent">
      <Sparkles size={12} />{busy ? "Думаю…" : label}
    </button>
  );
}

function SuggestionBox({ s, onAccept, onReject }: { s: Suggestion; onAccept: () => void; onReject: () => void }) {
  return (
    <div className="mt-2 rounded-2xl border border-accent/40 bg-mint/40 p-3 text-sm dark:bg-accent-soft/40">
      <div className="mb-1.5 flex items-center gap-1.5 text-[12px] font-semibold text-forest dark:text-accent"><Sparkles size={13} /> Вариант от AI</div>
      {s.text !== undefined && <p className="whitespace-pre-line">{s.text}</p>}
      {s.bullets && <ul className="list-disc space-y-0.5 pl-5">{s.bullets.map((b, i) => <li key={i}>{b}</li>)}</ul>}
      {/\[[^\]]+\]/.test(s.text ?? s.bullets?.join(" ") ?? "") && <p className="mt-1.5 text-[12px] text-muted">В квадратных скобках — места для ваших реальных цифр. Замените их перед отправкой.</p>}
      <div className="mt-2.5 flex gap-2">
        <button type="button" className="btn-primary min-h-8 px-3 py-1 text-[13px]" onClick={onAccept}><Check size={14} /> Заменить</button>
        <button type="button" className="btn min-h-8 px-3 py-1 text-[13px]" onClick={onReject}><X size={14} /> Оставить как было</button>
      </div>
    </div>
  );
}

function TagInput({ values, onChange, placeholder }: { values: string[]; onChange: (v: string[]) => void; placeholder: string }) {
  const [draft, setDraft] = useState("");
  const add = (raw: string) => {
    const parts = raw.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean);
    if (!parts.length) return;
    const next = [...values];
    for (const p of parts) if (!next.some((v) => v.toLowerCase() === p.toLowerCase())) next.push(p);
    onChange(next); setDraft("");
  };
  return (
    <div className="input flex min-h-11 flex-wrap items-center gap-1.5 py-2">
      {values.map((v, i) => (
        <span key={`${v}-${i}`} className="inline-flex items-center gap-1 rounded-full bg-sunken px-2.5 py-1 text-[13px]">
          {v}<button type="button" aria-label={`Убрать ${v}`} onClick={() => onChange(values.filter((_, j) => j !== i))} className="text-muted hover:text-bad"><X size={12} /></button>
        </span>
      ))}
      <input className="min-w-[8rem] flex-1 bg-transparent outline-none" value={draft} placeholder={values.length ? "" : placeholder}
        onChange={(e) => { if (/[,;]/.test(e.target.value)) add(e.target.value); else setDraft(e.target.value); }}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(draft); } else if (e.key === "Backspace" && !draft && values.length) onChange(values.slice(0, -1)); }}
        onBlur={() => add(draft)} />
    </div>
  );
}

export function CvEditor({ id, initial, aiAvailable }: { id: string; initial: { title: string; lang: string; data: CvData; review: CvReview | null; updatedAt: string }; aiAvailable: boolean }) {
  const [title, setTitle] = useState(initial.title);
  const [lang, setLang] = useState(initial.lang);
  const [d, setD] = useState<CvData>(initial.data);
  const [review, setReview] = useState<CvReview | null>(initial.review);
  const [status, setStatus] = useState<{ kind: "saved" | "saving" | "dirty" | "error"; text: string }>({ kind: "saved", text: "Сохранено" });
  const [tab, setTab] = useState<Tab>("edit");
  const [side, setSide] = useState<"preview" | "review">("preview");
  const [suggest, setSuggest] = useState<Suggestion | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const [target, setTarget] = useState("");
  const [reviewing, startReview] = useTransition();
  const [mounted, setMounted] = useState(false);
  const first = useRef(true);
  const latest = useRef({ title, lang, d });
  latest.current = { title, lang, d };

  useEffect(() => setMounted(true), []);

  // Autosave a moment after the last change.
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    setStatus({ kind: "dirty", text: "Есть изменения" });
    const t = setTimeout(async () => {
      setStatus({ kind: "saving", text: "Сохраняем…" });
      const r = await saveCv(id, { title, lang, data: d }).catch(() => ({ error: "Нет связи" }));
      if ("error" in r) setStatus({ kind: "error", text: `Не сохранено: ${r.error}` });
      else setStatus({ kind: "saved", text: `Сохранено в ${new Date(r.savedAt).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })}` });
    }, 1200);
    return () => clearTimeout(t);
  }, [id, title, lang, d]);

  // Do not lose unsaved edits when the tab closes.
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (status.kind === "dirty" || status.kind === "saving") e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [status.kind]);

  const checks = useMemo(() => checkCv(d), [d]);
  const set = <K extends keyof CvData>(k: K, v: CvData[K]) => setD((p) => ({ ...p, [k]: v }));
  const setEntry = (k: "experience" | "education" | "projects", i: number, patch: Partial<CvEntry>) =>
    setD((p) => ({ ...p, [k]: p[k].map((e, j) => (j === i ? { ...e, ...patch } : e)) }));
  const moveEntry = (k: "experience" | "education" | "projects", i: number, dir: -1 | 1) =>
    setD((p) => { const xs = [...p[k]]; const j = i + dir; if (j < 0 || j >= xs.length) return p; [xs[i], xs[j]] = [xs[j], xs[i]]; return { ...p, [k]: xs }; });

  async function improve(key: string, kind: "summary" | "headline" | "bullets", input: { text?: string; bullets?: string[]; role?: string; org?: string }) {
    setBusy(key); setErr(""); setSuggest(null);
    const r = await improveCvPart(id, kind, input, latest.current.d).catch(() => ({ error: "Нет связи с сервером" }));
    setBusy(null);
    if ("error" in r && r.error) { setErr(r.error); return; }
    const ok = r as { text?: string; bullets?: string[] };
    if (!ok.text && !ok.bullets?.length) { setErr("AI не предложил вариант. Попробуйте ещё раз."); return; }
    setSuggest({ key, ...ok });
  }

  function runReview() {
    setErr("");
    startReview(async () => {
      // Make sure the AI reads the latest text.
      await saveCv(id, { title: latest.current.title, lang: latest.current.lang, data: latest.current.d }).catch(() => undefined);
      const r = await reviewCv(id, target).catch(() => ({ error: "Нет связи с сервером" }));
      if ("error" in r) setErr(r.error); else { setReview(r.review); setSide("review"); setTab("review"); }
    });
  }

  const sug = (key: string, apply: (s: Suggestion) => void) =>
    suggest?.key === key ? <SuggestionBox s={suggest} onAccept={() => { apply(suggest); setSuggest(null); }} onReject={() => setSuggest(null)} /> : null;

  const entryList = (k: "experience" | "education" | "projects", heading: string) => {
    const L = ENTRY_LABELS[k];
    return (
      <section className="card space-y-3">
        <div className="h2">{heading}</div>
        {d[k].map((e, i) => (
          <div key={e.id} className="rounded-2xl border border-line p-3 sm:p-4">
            <div className="grid gap-2.5 sm:grid-cols-2">
              <Field label={L.title}><input className="input" value={e.title} onChange={(ev) => setEntry(k, i, { title: ev.target.value })} /></Field>
              <Field label={L.org}><input className="input" value={e.org} onChange={(ev) => setEntry(k, i, { org: ev.target.value })} /></Field>
              <Field label="Начало"><input className="input" placeholder="09.2023" value={e.start} onChange={(ev) => setEntry(k, i, { start: ev.target.value })} /></Field>
              <Field label="Окончание"><input className="input" placeholder="настоящее время" value={e.end} onChange={(ev) => setEntry(k, i, { end: ev.target.value })} /></Field>
              <div className="sm:col-span-2"><Field label="Город или формат"><input className="input" placeholder="Алматы / удалённо" value={e.place} onChange={(ev) => setEntry(k, i, { place: ev.target.value })} /></Field></div>
            </div>
            <div className="mt-2.5">
              <Field label={k === "education" ? "Детали" : "Что сделали и чего добились"}
                action={k !== "education" && aiAvailable ? <AiButton busy={busy === `${k}:${e.id}`} disabled={!e.title && !e.bullets.some(Boolean)} onClick={() => improve(`${k}:${e.id}`, "bullets", { bullets: e.bullets, role: e.title, org: e.org })} /> : undefined}>
                <textarea className="input min-h-28" value={e.bullets.join("\n")} onChange={(ev) => setEntry(k, i, { bullets: ev.target.value.split("\n") })} />
              </Field>
              <p className="mt-1 text-[12px] text-muted">{L.hint}</p>
              {sug(`${k}:${e.id}`, (s) => s.bullets && setEntry(k, i, { bullets: s.bullets }))}
            </div>
            <div className="mt-2.5 flex justify-end gap-1">
              <button type="button" className="btn min-h-8 px-2.5" aria-label="Выше" disabled={i === 0} onClick={() => moveEntry(k, i, -1)}><ArrowUp size={15} /></button>
              <button type="button" className="btn min-h-8 px-2.5" aria-label="Ниже" disabled={i === d[k].length - 1} onClick={() => moveEntry(k, i, 1)}><ArrowDown size={15} /></button>
              <button type="button" className="btn-danger min-h-8 px-2.5" aria-label="Удалить" onClick={() => { if (confirm("Удалить этот пункт?")) set(k, d[k].filter((_, j) => j !== i)); }}><Trash2 size={15} /></button>
            </div>
          </div>
        ))}
        <button type="button" className="btn w-full border-dashed" onClick={() => set(k, [...d[k], emptyEntry()])}><Plus size={16} />{L.add}</button>
      </section>
    );
  };

  const editor = (
    <div className="space-y-4">
      <section className="card space-y-3">
        <div className="h2">Основное</div>
        <div className="grid gap-2.5 sm:grid-cols-2">
          <Field label="Имя и фамилия"><input className="input" autoComplete="name" value={d.fullName} onChange={(e) => set("fullName", e.target.value)} /></Field>
          <Field label="Желаемая должность" action={aiAvailable ? <AiButton label="Подсказать" busy={busy === "headline"} onClick={() => improve("headline", "headline", { text: d.headline })} /> : undefined}>
            <input className="input" placeholder="Product Manager" value={d.headline} onChange={(e) => set("headline", e.target.value)} />
          </Field>
          <Field label="Email"><input className="input" type="email" autoComplete="email" value={d.email} onChange={(e) => set("email", e.target.value)} /></Field>
          <Field label="Телефон"><input className="input" type="tel" autoComplete="tel" placeholder="+7 700 000 00 00" value={d.phone} onChange={(e) => set("phone", e.target.value)} /></Field>
          <Field label="Город"><input className="input" placeholder="Алматы" value={d.location} onChange={(e) => set("location", e.target.value)} /></Field>
          <Field label="Ссылки (LinkedIn, GitHub, портфолио)"><TagInput values={d.links} onChange={(v) => set("links", v)} placeholder="linkedin.com/in/…" /></Field>
        </div>
        {sug("headline", (s) => s.text && set("headline", s.text))}
      </section>

      <section className="card space-y-2">
        <Field label="О себе" action={aiAvailable ? <AiButton busy={busy === "summary"} onClick={() => improve("summary", "summary", { text: d.summary })} /> : undefined}>
          <textarea className="input min-h-28" value={d.summary} placeholder="2–4 предложения: кто вы, в чём сильны, главный результат и что ищете." onChange={(e) => set("summary", e.target.value)} />
        </Field>
        <p className="text-[12px] text-muted">{d.summary.length} символов · хорошо 120–700</p>
        {sug("summary", (s) => s.text && set("summary", s.text))}
      </section>

      {entryList("experience", "Опыт работы")}
      {entryList("projects", "Проекты")}
      {entryList("education", "Образование")}

      <section className="card space-y-3">
        <Field label="Навыки"><TagInput values={d.skills} onChange={(v) => set("skills", v)} placeholder="SQL, Figma, Jira… — Enter или запятая" /></Field>
        <Field label="Языки"><TagInput values={d.languages} onChange={(v) => set("languages", v)} placeholder="Английский — B2" /></Field>
      </section>
    </div>
  );

  const preview = <div className="mx-auto max-w-[720px]"><CvSheet d={d} lang={lang} /></div>;

  const reviewPanel = (
    <div className="space-y-4">
      <section className="card space-y-3">
        <div className="flex items-center gap-3">
          <div className={clsx("flex h-16 w-16 shrink-0 flex-col items-center justify-center rounded-2xl", checks.score >= 75 ? "bg-lime text-forest" : checks.score >= 50 ? "bg-mint text-forest" : "bg-[#F2D7A6] text-[#3D2A00]")}>
            <span className="display text-[24px] font-extrabold leading-none">{checks.score}</span><span className="text-[10px] font-semibold opacity-75">из 100</span>
          </div>
          <div><div className="h2">Автоматическая проверка</div><p className="text-sm text-muted">Бесплатно, обновляется по ходу правок.</p></div>
        </div>
        <ul className="space-y-1.5 text-sm">
          {[...checks.checks].sort((a, b) => Number(a.ok) - Number(b.ok) || b.weight - a.weight).map((c) => (
            <li key={c.id} className="flex gap-2">
              {c.ok ? <CircleCheck size={17} className="mt-0.5 shrink-0 text-good" /> : <CircleAlert size={17} className="mt-0.5 shrink-0 text-warn" />}
              <span>{c.ok ? <span className="text-muted">{c.text}</span> : <><b className="font-semibold">{c.section}:</b> {c.tip}</>}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="card space-y-3">
        <div className="flex items-center gap-2"><Sparkles size={18} className="text-accent" /><div className="h2">Разбор с AI</div></div>
        <Field label="Под какую вакансию? Необязательно">
          <textarea className="input min-h-20" value={target} placeholder="Например «Junior PM в финтехе» или вставьте текст вакансии — AI проверит соответствие." onChange={(e) => setTarget(e.target.value)} />
        </Field>
        <button type="button" className="btn-primary w-full" disabled={!aiAvailable || reviewing} onClick={runReview}>
          <Target size={16} />{reviewing ? "AI читает резюме…" : review ? "Разобрать заново" : "Разобрать резюме"}
        </button>
        {!aiAvailable && <p className="text-[13px] text-muted">AI не подключён на сервере — доступна только автоматическая проверка.</p>}
        {review && (
          <div className="space-y-3 pt-1">
            <div className="flex items-center gap-3 rounded-2xl bg-sunken p-3">
              <span className="display text-[28px] font-extrabold text-forest dark:text-accent">{review.score}</span>
              <p className="text-sm">{review.verdict}</p>
            </div>
            {review.target && <p className="text-[12px] text-muted">Цель: {review.target}</p>}
            {review.strengths.length > 0 && <div><div className="mb-1 text-sm font-semibold text-good">Плюсы</div><ul className="list-disc space-y-0.5 pl-5 text-sm">{review.strengths.map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
            {review.weaknesses.length > 0 && <div><div className="mb-1 text-sm font-semibold text-bad">Минусы</div><ul className="list-disc space-y-0.5 pl-5 text-sm">{review.weaknesses.map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
            {review.fixes.length > 0 && (
              <div>
                <div className="mb-1.5 text-sm font-semibold">Что исправить</div>
                <ol className="space-y-2 text-sm">
                  {review.fixes.map((f, i) => (
                    <li key={i} className="rounded-2xl border border-line p-3">
                      <div className="text-[12px] font-semibold uppercase tracking-wide text-muted">{f.section}</div>
                      <div className="mt-0.5">{f.problem}</div>
                      {f.suggestion && <div className="mt-1.5 rounded-xl bg-mint/50 p-2 text-[13px] dark:bg-accent-soft/50">→ {f.suggestion}</div>}
                    </li>
                  ))}
                </ol>
              </div>
            )}
            {review.atsIssues.length > 0 && <div><div className="mb-1 text-sm font-semibold">Для автоматического отбора (ATS)</div><ul className="list-disc space-y-0.5 pl-5 text-sm">{review.atsIssues.map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
            <p className="text-[12px] text-muted">Разбор от {new Date(review.at).toLocaleString("ru-RU", { dateStyle: "short", timeStyle: "short" })}. После правок нажмите «Разобрать заново».</p>
          </div>
        )}
      </section>
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="card flex flex-col gap-3 lg:flex-row lg:items-center">
        <input aria-label="Название резюме" className="input display min-w-0 flex-1 text-[18px] font-bold" value={title} onChange={(e) => setTitle(e.target.value)} />
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Язык резюме" className="input w-auto min-w-0" value={lang} onChange={(e) => setLang(e.target.value)}>
            {Object.entries(CV_LANGS).map(([k, v]) => <option key={k} value={k}>{v[0].toUpperCase() + v.slice(1)}</option>)}
          </select>
          <button type="button" className="btn-primary" onClick={() => { const t = document.title; document.title = [d.fullName || title, "CV"].join(" — "); window.print(); document.title = t; }}><Download size={16} />PDF</button>
          <button type="button" className="btn" title="Агент будет подбирать вакансии и писать отклики по этому резюме"
            onClick={async () => { await saveCv(id, { title: latest.current.title, lang: latest.current.lang, data: latest.current.d }); const r = await setCvForMatching(id); if ("error" in r) setErr(r.error); else alert("Готово: агент будет подбирать вакансии по этому резюме."); }}>
            <Target size={16} />Для подбора
          </button>
          <button type="button" className="btn" aria-label="Копия" title="Сделать копию" onClick={() => duplicateCv(id)}><Copy size={16} /></button>
          <button type="button" className="btn-danger" aria-label="Удалить резюме" onClick={() => { if (confirm("Удалить резюме целиком?")) void deleteCv(id); }}><Trash2 size={16} /></button>
        </div>
        <span className={clsx("text-[13px] lg:w-36 lg:text-right", status.kind === "error" ? "text-bad" : "text-muted")} role="status">{status.text}</span>
      </div>

      {err && <div className="rounded-2xl border border-bad/30 bg-bad/5 px-4 py-2.5 text-sm text-bad" role="alert">{err} <button className="ml-2 underline" onClick={() => setErr("")}>скрыть</button></div>}

      {/* phones: tabs switch between editor, preview and review */}
      <div className="flex gap-1.5 lg:hidden" role="tablist">
        {([["edit", "Редактор"], ["preview", "Превью"], ["review", `Разбор · ${review?.score ?? checks.score}`]] as const).map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={clsx("chip flex-1 justify-center", tab === k && "chip-on")} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>

      {/* desktop: editor on the left, preview or review on the right */}
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-5">
        <div className={clsx(tab === "edit" ? "block" : "hidden", "lg:block")}>{editor}</div>
        <div className="space-y-3 lg:sticky lg:top-4 lg:max-h-[calc(100dvh-2rem)] lg:self-start lg:overflow-y-auto lg:pb-4">
          <div className="hidden gap-1.5 lg:flex">
            <button type="button" className={clsx("chip", side === "preview" && "chip-on")} onClick={() => setSide("preview")}>Превью</button>
            <button type="button" className={clsx("chip", side === "review" && "chip-on")} onClick={() => setSide("review")}>Разбор · {review?.score ?? checks.score}</button>
          </div>
          <div className={clsx(tab === "preview" ? "block" : "hidden", side === "preview" ? "lg:block" : "lg:hidden", "-mx-1 overflow-x-auto lg:mx-0")}>{preview}</div>
          <div className={clsx(tab === "review" ? "block" : "hidden", side === "review" ? "lg:block" : "lg:hidden")}>{reviewPanel}</div>
        </div>
      </div>

      {mounted && createPortal(<div className="cv-print-root"><CvSheet d={d} lang={lang} /></div>, document.body)}
    </div>
  );
}
