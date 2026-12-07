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

/** Robôs do Telegram enviam arquivos de até 50 MB (com folga). */
export const TELEGRAM_VIDEO_LIMIT = 49 * 1024 * 1024;

export const telegramVideoOn = () =>
  Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID) && process.env.TELEGRAM_SEND_VIDEO !== "0";

/**
 * Manda o próprio vídeo no Telegram (com a legenda). Devolve false se não deu certo,
 * para quem chamou mandar só o texto com o link.
 */
export async function sendTelegramVideo(caption: string, video: Blob, filename: string): Promise<boolean> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chat = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chat || video.size > TELEGRAM_VIDEO_LIMIT) return false;
  const form = new FormData();
  form.append("chat_id", chat);
  form.append("caption", caption.slice(0, 1024));
  form.append("supports_streaming", "true");
  form.append("width", "1080");
  form.append("height", "1920");
  form.append("video", video.type === "video/mp4" ? video : new Blob([video], { type: "video/mp4" }), filename);
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendVideo`, {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(5 * 60_000),
    });
    if (res.ok) return true;
    console.warn(`[aviso] Telegram recusou o vídeo (${res.status}): ${(await res.text()).slice(0, 200)}`);
  } catch (err) {
    console.warn(`[aviso] não foi possível enviar o vídeo ao Telegram: ${String(err)}`);
  }
  return false;
}

/** Uma mensagem só no Telegram (ex.: a legenda pronta para copiar). */
export async function sendTelegramText(text: string): Promise<void> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chat = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chat) return;
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: chat, text, disable_web_page_preview: true }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) console.warn(`[aviso] Telegram respondeu ${res.status}`);
  } catch (err) {
    console.warn(`[aviso] não foi possível enviar ao Telegram: ${String(err)}`);
  }
}

/** Só o webhook do Discord/Slack (quando o Telegram já recebeu o vídeo). */
export async function notifyWebhookOnly(text: string): Promise<void> {
  const hook = process.env.ALERT_WEBHOOK_URL;
  if (!hook) return;
  await fetch(hook, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ content: text, text }),
    signal: AbortSignal.timeout(10_000),
  }).catch((err) => console.warn(`[aviso] não foi possível enviar: ${String(err)}`));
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
