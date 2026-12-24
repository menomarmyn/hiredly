import "server-only";

/**
 * Sends email through Resend (https://resend.com): RESEND_API_KEY and MAIL_FROM ("Hiredly <login@your-domain>").
 * Without a key, AUTH_DEV_CODES=1 prints the message to the server log instead (local development only).
 */
export async function sendMail(to: string, subject: string, text: string, html?: string): Promise<{ ok: boolean; error?: string }> {
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    if (process.env.AUTH_DEV_CODES === "1") { console.log(`[mail to ${to}] ${subject}\n${text}`); return { ok: true }; }
    return { ok: false, error: "Отправка писем не настроена (RESEND_API_KEY)" };
  }
  const from = process.env.MAIL_FROM || "Hiredly <onboarding@resend.dev>";
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [to], subject, text, html }),
      signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) return { ok: false, error: `Не удалось отправить письмо (${r.status})` };
    return { ok: true };
  } catch {
    return { ok: false, error: "Не удалось отправить письмо" };
  }
}

export function loginCodeEmail(code: string) {
  const subject = `Код для входа в Hiredly: ${code}`;
  const text = `Ваш код для входа в Hiredly: ${code}\n\nКод действует 10 минут. Если вы не запрашивали вход, просто проигнорируйте это письмо.`;
  const html = `<div style="font-family:system-ui,sans-serif;max-width:420px;margin:auto;padding:24px;color:#101410">
<p style="font-size:15px">Ваш код для входа в <b>Hiredly</b>:</p>
<p style="font-size:34px;font-weight:700;letter-spacing:6px;margin:16px 0;color:#08482D">${code}</p>
<p style="font-size:13px;color:#555">Код действует 10 минут. Если вы не запрашивали вход, просто проигнорируйте это письмо.</p></div>`;
  return { subject, text, html };
}
