"use client";
import { useEffect, useRef, useState } from "react";
import { HeroCarousel, type HeroCard } from "@/components/hero-carousel";
import { HiredlyMark } from "@/components/nav";

const CARDS: HeroCard[] = [
  { role: "Product Manager", place: "Алматы · гибрид", source: "hh.kz", match: 91, bg: "#08482D", ink: "#F5F8EF" },
  { role: "Бизнес-аналитик", place: "Астана · офис", source: "LinkedIn", match: 87, bg: "#DAE7C7", ink: "#08482D" },
  { role: "AI Product Analyst", place: "Удалённо", source: "Greenhouse", match: 84, bg: "#C8E86B", ink: "#16300F" },
  { role: "Data Analyst", place: "Алматы · офис", source: "Jooble", match: 79, bg: "#FFFFFF", ink: "#101410" },
  { role: "Project Manager", place: "Удалённо", source: "Remotive", match: 76, bg: "#0F5C3B", ink: "#E8F3DA" },
  { role: "Account Manager", place: "Алматы · гибрид", source: "hh.kz", match: 74, bg: "#F2D7A6", ink: "#3D2A00" },
  { role: "Solutions Analyst", place: "Удалённо", source: "Lever", match: 82, bg: "#B9D7A8", ink: "#0B3A24" },
  { role: "Business Development", place: "Алматы · офис", source: "LinkedIn", match: 78, bg: "#101410", ink: "#DAE7C7" },
  { role: "Операционный менеджер", place: "Шымкент · офис", source: "hh.kz", match: 71, bg: "#E6EFD9", ink: "#08482D" },
  { role: "Junior PM", place: "Удалённо", source: "Ashby", match: 88, bg: "#2F7A4F", ink: "#F5F8EF" },
];

const ERRORS: Record<string, string> = {
  google_off: "Вход через Google пока не настроен. Войдите по коду на email.",
  google_state: "Сессия входа устарела. Попробуйте ещё раз.",
  google_token: "Google не подтвердил вход. Попробуйте ещё раз.",
  google_email: "У этого Google-аккаунта не подтверждён email.",
};

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

const Arrow = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
);

export default function Login() {
  const [open, setOpen] = useState(false), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const [step, setStep] = useState<"email" | "code">("email"), [email, setEmail] = useState(""), [info, setInfo] = useState("");
  const field = useRef<HTMLInputElement>(null);
  const reveal = () => { setOpen(true); setTimeout(() => field.current?.focus(), 60); };

  useEffect(() => {
    const e = new URLSearchParams(location.search).get("error");
    if (e) { setOpen(true); setErr(ERRORS[e] ?? "Не удалось войти. Попробуйте ещё раз."); }
  }, []);

  async function post(url: string, body: object) {
    const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return { ok: r.ok, data: await r.json().catch(() => ({})) as { error?: string; next?: string } };
  }

  async function sendCode(e?: React.FormEvent) {
    e?.preventDefault(); setBusy(true); setErr(""); setInfo("");
    const r = await post("/api/auth/code", { email });
    setBusy(false);
    if (!r.ok) { setErr(r.data.error ?? "Не удалось отправить код"); return; }
    setStep("code"); setInfo(`Код отправлен на ${email}`);
    setTimeout(() => field.current?.focus(), 60);
  }

  async function verify(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setErr("");
    const code = String(new FormData(e.currentTarget).get("code") ?? "");
    const r = await post("/api/auth/verify", { email, code });
    if (r.ok) location.href = r.data.next ?? "/";
    else { setErr(r.data.error ?? "Ошибка входа"); setBusy(false); }
  }

  return (
    <div className="hl">
      <div className="hl-frame">
        <header className="hl-top">
          <a href="/login" className="hl-logo" aria-label="Hiredly"><HiredlyMark size={28} /><span>Hiredly</span></a>
          <button type="button" className="hl-pill hl-pill-dark" onClick={reveal}>Войти</button>
        </header>

        <p className="hl-badge">Персональный AI-агент для поиска работы</p>
        <h1 className="hl-h1"><span className="hl-l1">Работа сама</span><span className="hl-l2">находит тебя</span></h1>
        <p className="hl-sub">Hiredly собирает вакансии с hh.kz, LinkedIn и карьерных сайтов, помогает собрать сильное резюме, сверяет вакансии с ним и готовит отклики. Тебе остаётся выбрать.</p>

        <svg className="hl-doodle" viewBox="0 0 60 60" aria-hidden="true"><path d="M14 46 L30 14 M30 46 L46 14" /></svg>
        <div className="hl-note hl-note-a" aria-hidden="true">Матч<br />с резюме</div>
        <svg className="hl-arrow-a" viewBox="0 0 200 240" aria-hidden="true"><path d="M150 10 C 190 70, 170 150, 70 210 M70 210 l 26 -4 M70 210 l 10 -24" /></svg>

        <HeroCarousel cards={CARDS} />

        <div className="hl-cta">
          {open ? (
            <div className="hl-auth">
              <a className="hl-google" href="/api/auth/google"><GoogleIcon /> Продолжить с Google</a>
              <p className="hl-or"><span>или по коду на email</span></p>
              {step === "email" ? (
                <form onSubmit={sendCode} className="hl-form">
                  <label htmlFor="email" className="sr-only">Email</label>
                  <input ref={field} id="email" name="email" type="email" autoComplete="email" inputMode="email" placeholder="you@example.com" required value={email} onChange={(e) => setEmail(e.target.value)} />
                  <button className="hl-go" disabled={busy} aria-label="Получить код">{busy ? "…" : <Arrow />}</button>
                </form>
              ) : (
                <>
                  <form onSubmit={verify} className="hl-form">
                    <label htmlFor="code" className="sr-only">Код из письма</label>
                    <input ref={field} id="code" name="code" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} placeholder="Код из письма" required />
                    <button className="hl-go" disabled={busy} aria-label="Войти">{busy ? "…" : <Arrow />}</button>
                  </form>
                  <p className="hl-hint">
                    {info} · <button type="button" className="hl-link" onClick={() => sendCode()} disabled={busy}>отправить ещё раз</button>
                    {" · "}<button type="button" className="hl-link" onClick={() => { setStep("email"); setInfo(""); setErr(""); }}>другой email</button>
                  </p>
                </>
              )}
            </div>
          ) : (
            <button type="button" className="hl-pill hl-pill-big" onClick={reveal}>Начать бесплатно</button>
          )}
          {err && <p className="hl-err" role="alert">{err}</p>}
          {open && <p className="hl-legal">Продолжая, вы принимаете <a href="/terms">условия</a> и <a href="/privacy">политику конфиденциальности</a>.</p>}
        </div>
        <div className="hl-note hl-note-b" aria-hidden="true">без ручного<br />поиска</div>
        <svg className="hl-arrow-b" viewBox="0 0 80 60" aria-hidden="true"><path d="M8 8 C 20 40, 40 50, 70 48 M70 48 l -14 -8 M70 48 l -14 8" /></svg>
      </div>
    </div>
  );
}
