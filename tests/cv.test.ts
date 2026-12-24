import { describe, it, expect } from "vitest";
import { checkCv, cvToText, emptyCv, sanitizeCv } from "@/lib/cv-shared";

const strong = () => sanitizeCv({
  fullName: "Аружан Касымова", headline: "Product Manager", email: "a@b.kz", phone: "+7 701 000 00 00", location: "Алматы",
  summary: "Продакт-менеджер с 3 годами опыта в финтехе. Запускала мобильные функции для 200 тыс. пользователей. Ищу роль PM в продуктовой компании.",
  experience: [{ title: "PM", org: "Kaspi", start: "03.2023", end: "сейчас", bullets: ["Запустила онбординг — активация +18%", "Сократила время релиза с 4 до 2 недель"] }],
  education: [{ title: "Бакалавр", org: "Narxoz" }], skills: ["SQL", "Figma", "Jira", "Amplitude", "Python", "A/B"], languages: ["Английский — C1"],
});

describe("resume checks", () => {
  it("an empty resume scores low and lists what to add", () => {
    const r = checkCv(emptyCv());
    expect(r.score).toBeLessThan(20);
    expect(r.checks.find((c) => c.id === "contacts")?.ok).toBe(false);
  });
  it("flags weak openings and missing numbers", () => {
    const d = strong(); d.experience[0].bullets = ["Отвечала за бэклог", "Участвовала в планировании"];
    const r = checkCv(d);
    expect(r.checks.find((c) => c.id === "weak")?.ok).toBe(false);
    expect(r.checks.find((c) => c.id === "numbers")?.ok).toBe(false);
  });
  it("a complete resume passes the main checks", () => {
    const r = checkCv(strong());
    for (const id of ["contacts", "headline", "summary", "experience", "dates", "numbers", "weak", "skills"]) expect(r.checks.find((c) => c.id === id)?.ok, id).toBe(true);
  });
  it("sanitize drops junk and bounds sizes", () => {
    const d = sanitizeCv({ fullName: "x".repeat(500), skills: ["a", 5, "", null], experience: "nope", evil: "<script>" });
    expect(d.fullName.length).toBe(120);
    expect(d.skills).toEqual(["a"]);
    expect(d.experience).toEqual([]);
    expect("evil" in d).toBe(false);
  });
  it("plain text keeps sections and bullets", () => {
    const t = cvToText(strong());
    expect(t).toMatch(/ОПЫТ РАБОТЫ/); expect(t).toMatch(/• Запустила онбординг/);
  });
});
