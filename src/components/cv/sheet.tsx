import type { CvData, CvEntry } from "@/db/schema";

const HEAD = {
  ru: { summary: "О себе", experience: "Опыт работы", projects: "Проекты", education: "Образование", skills: "Навыки", languages: "Языки" },
  en: { summary: "Summary", experience: "Experience", projects: "Projects", education: "Education", skills: "Skills", languages: "Languages" },
  kk: { summary: "Өзім туралы", experience: "Жұмыс тәжірибесі", projects: "Жобалар", education: "Білімі", skills: "Дағдылар", languages: "Тілдер" },
} as const;

const clean = (xs: string[]) => xs.map((x) => x.trim()).filter(Boolean);
const hasEntry = (e: CvEntry) => !!(e.title.trim() || e.org.trim() || clean(e.bullets).length);

function Entries({ title, items }: { title: string; items: CvEntry[] }) {
  const list = items.filter(hasEntry);
  if (!list.length) return null;
  return (
    <section className="cvs-sec">
      <h2>{title}</h2>
      {list.map((e) => (
        <div key={e.id} className="cvs-entry">
          <div className="cvs-row">
            <div><b>{e.title}</b>{e.org && <>{e.title ? ", " : ""}<span>{e.org}</span></>}{e.place && <span className="cvs-muted"> · {e.place}</span>}</div>
            {(e.start || e.end) && <div className="cvs-muted cvs-dates">{[e.start, e.end].filter(Boolean).join(" — ")}</div>}
          </div>
          {clean(e.bullets).length > 0 && <ul>{clean(e.bullets).map((b, i) => <li key={i}>{b}</li>)}</ul>}
        </div>
      ))}
    </section>
  );
}

/** The resume as it is printed: one clean column that ATS parsers read reliably. */
export function CvSheet({ d, lang }: { d: CvData; lang: string }) {
  const h = HEAD[(lang in HEAD ? lang : "ru") as keyof typeof HEAD];
  const contacts = clean([d.location, d.email, d.phone, ...d.links]);
  return (
    <article className="cv-sheet">
      <header>
        <h1>{d.fullName || "Имя Фамилия"}</h1>
        {d.headline && <p className="cvs-headline">{d.headline}</p>}
        {contacts.length > 0 && <p className="cvs-contacts">{contacts.map((c, i) => <span key={i}>{c}</span>)}</p>}
      </header>
      {d.summary.trim() && <section className="cvs-sec"><h2>{h.summary}</h2><p>{d.summary}</p></section>}
      <Entries title={h.experience} items={d.experience} />
      <Entries title={h.projects} items={d.projects} />
      <Entries title={h.education} items={d.education} />
      {clean(d.skills).length > 0 && <section className="cvs-sec"><h2>{h.skills}</h2><p>{clean(d.skills).join(" · ")}</p></section>}
      {clean(d.languages).length > 0 && <section className="cvs-sec"><h2>{h.languages}</h2><p>{clean(d.languages).join(" · ")}</p></section>}
    </article>
  );
}
