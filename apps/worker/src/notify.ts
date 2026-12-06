/**
 * Avisos no celular (opcionais). Configure no .env um ou mais canais:
 *   TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID   → mensagem no Telegram
 *   ALERT_WEBHOOK_URL                        → webhook do Discord ou Slack
 *   ALERT_ON_SUCCESS=0                       → só avisa falhas (padrão: avisa também quando o vídeo fica pronto)
 */
export function notifyChannels(): string[] {
  const out: string[] = [];
  if (process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID) out.push("telegram");
  if (process.env.ALERT_WEBHOOK_URL) out.push("webhook");
  return out;
}

export const notifyOnSuccess = () => process.env.ALERT_ON_SUCCESS !== "0";

/** Link para uma página do painel, se PANEL_URL estiver configurada. */
export function panelLink(path: string): string {
  const base = process.env.PANEL_URL?.replace(/\/+$/, "");
  return base ? `\n${base}${path}` : "";
}

export async function notify(text: string): Promise<void> {
  const jobs: Promise<unknown>[] = [];
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chat = process.env.TELEGRAM_CHAT_ID;
  if (token && chat) {
    jobs.push(
      fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ chat_id: chat, text, disable_web_page_preview: true }),
        signal: AbortSignal.timeout(10_000),
      }),
    );
  }
  const hook = process.env.ALERT_WEBHOOK_URL;
  if (hook) {
    jobs.push(
      fetch(hook, {
        method: "POST",
        headers: { "content-type": "application/json" },
        // "content" = Discord, "text" = Slack
        body: JSON.stringify({ content: text, text }),
        signal: AbortSignal.timeout(10_000),
      }),
    );
  }
  const results = await Promise.allSettled(jobs);
  for (const r of results) {
    if (r.status === "rejected") console.warn(`[aviso] não foi possível enviar: ${String(r.reason)}`);
    else if (r.value instanceof Response && !r.value.ok) console.warn(`[aviso] canal respondeu ${r.value.status}`);
  }
}
