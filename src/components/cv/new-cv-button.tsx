"use client";
import { useState, useTransition, type ReactNode } from "react";
import { createCv } from "@/app/cv/actions";

/** Creates a resume and opens it; shows the reason if it could not be created. */
export function NewCvButton({ from, resumeId, className = "btn", disabled, pendingLabel = "Создаём…", children }: { from: "blank" | "profile" | "upload"; resumeId?: string; className?: string; disabled?: boolean; pendingLabel?: string; children: ReactNode }) {
  const [pending, start] = useTransition();
  const [err, setErr] = useState("");
  return (
    <div className="mt-auto">
      <button type="button" className={`${className} w-full`} disabled={pending || disabled}
        onClick={() => { setErr(""); start(async () => { const r = await createCv(from, resumeId); if (r?.error) setErr(r.error); }); }}>
        {pending ? pendingLabel : children}
      </button>
      {err && <p className="mt-2 text-[13px] text-bad" role="alert">{err}</p>}
    </div>
  );
}
