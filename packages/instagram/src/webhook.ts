import { createHmac, timingSafeEqual } from "node:crypto";

/** Confere a assinatura X-Hub-Signature-256 (HMAC-SHA256 do corpo cru com o segredo do app). */
export function verifySignature(rawBody: string | Buffer, header: string | null, appSecret: string): boolean {
  if (!header?.startsWith("sha256=") || !appSecret) return false;
  const expected = createHmac("sha256", appSecret).update(rawBody).digest();
  const got = Buffer.from(header.slice(7), "hex");
  return got.length === expected.length && timingSafeEqual(got, expected);
}

export interface CommentEvent {
  kind: "comment";
  /** ID da conta do Instagram que recebeu (entry.id). */
  accountId: string;
  key: string;
  senderId: string;
  username: string;
  commentId: string;
  mediaId: string;
  text: string;
}

export interface MessageEvent {
  kind: "message";
  accountId: string;
  key: string;
  senderId: string;
  mid: string;
  text: string;
}

export type InstagramEvent = CommentEvent | MessageEvent;

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" ? (v as Obj) : {});
const str = (v: unknown): string => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");

/**
 * Transforma o corpo do webhook em eventos que interessam ao fluxo de inscrição.
 * Ignora o que a própria conta fez (respostas, mensagens enviadas, ecos) e mensagens apagadas.
 */
export function parseWebhook(body: unknown): InstagramEvent[] {
  const root = obj(body);
  if (root.object !== "instagram" || !Array.isArray(root.entry)) return [];
  const events: InstagramEvent[] = [];

  for (const e of root.entry.map(obj)) {
    const accountId = str(e.id);
    if (!accountId) continue;

    for (const change of Array.isArray(e.changes) ? e.changes.map(obj) : []) {
      if (change.field !== "comments") continue;
      const v = obj(change.value);
      const from = obj(v.from);
      const commentId = str(v.comment_id) || str(v.id);
      const senderId = str(from.id);
      if (!commentId || !senderId || senderId === accountId) continue;
      events.push({
        kind: "comment",
        accountId,
        key: `comment:${commentId}`,
        senderId,
        username: str(from.username) || senderId,
        commentId,
        mediaId: str(obj(v.media).id),
        text: str(v.text),
      });
    }

    for (const m of Array.isArray(e.messaging) ? e.messaging.map(obj) : []) {
      const senderId = str(obj(m.sender).id);
      if (!senderId || senderId === accountId) continue;
      const message = obj(m.message);
      const postback = obj(m.postback);
      if (m.message) {
        if (message.is_echo || message.is_deleted || message.is_self) continue;
        const mid = str(message.mid);
        if (!mid) continue;
        events.push({ kind: "message", accountId, key: `message:${mid}`, senderId, mid, text: str(message.text) });
      } else if (m.postback) {
        const mid = str(postback.mid) || `${senderId}:${str(m.timestamp)}`;
        events.push({
          kind: "message",
          accountId,
          key: `message:${mid}`,
          senderId,
          mid,
          text: str(postback.title) || str(postback.payload),
        });
      }
    }
  }
  return events;
}
