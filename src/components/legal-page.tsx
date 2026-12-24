import Link from "next/link";
import type { ReactNode } from "react";
import { HiredlyMark } from "@/components/nav";

/** Shell for public legal pages: readable without signing in. */
export function LegalPage({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-bg px-5 py-8 text-ink">
      <article className="mx-auto max-w-2xl">
        <Link href="/login" className="mb-8 inline-flex items-center gap-2 font-bold"><HiredlyMark size={26} /> Hiredly</Link>
        <h1 className="h1 mb-2">{title}</h1>
        <p className="mb-8 text-sm text-muted">Обновлено {updated}</p>
        <div className="space-y-5 text-[15px] leading-relaxed [&_h2]:h2 [&_h2]:mt-8 [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-5 [&_a]:underline">{children}</div>
      </article>
    </div>
  );
}
