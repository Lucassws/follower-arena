/**
 * Webhook da Meta (comentários e mensagens do Instagram).
 * Público, mas só aceita chamadas assinadas com o segredo do app.
 *   GET  → verificação feita pela Meta ao cadastrar a URL
 *   POST → grava os eventos e responde 200 na hora; o processamento roda logo depois
 *          (e o worker refaz o que falhar)
 */
import { createServiceClient } from "@follower-arena/database/server";
import { ingestEvents, instagramConfig, parseWebhook, processEvents, verifySignature } from "@follower-arena/instagram";
import { after, type NextRequest } from "next/server";

export const maxDuration = 60;

export async function GET(request: NextRequest) {
  const { config } = instagramConfig();
  const p = request.nextUrl.searchParams;
  if (config && p.get("hub.mode") === "subscribe" && p.get("hub.verify_token") === config.verifyToken) {
    return new Response(p.get("hub.challenge") ?? "", { status: 200, headers: { "content-type": "text/plain" } });
  }
  return new Response("forbidden", { status: 403 });
}

export async function POST(request: NextRequest) {
  const { config } = instagramConfig();
  if (!config) return new Response("not configured", { status: 503 });

  const raw = await request.text();
  if (!verifySignature(raw, request.headers.get("x-hub-signature-256"), config.appSecret)) {
    console.warn("[webhook instagram] assinatura inválida: confira INSTAGRAM_APP_SECRET na Vercel");
    return new Response("invalid signature", { status: 401 });
  }

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return new Response("bad request", { status: 400 });
  }

  const events = parseWebhook(body);
  // Resumo sem dados pessoais, para conferir nos logs da Vercel o que a Meta mandou
  const b = body as { object?: unknown; entry?: { id?: unknown; changes?: { field?: unknown }[]; messaging?: unknown[] }[] };
  console.log(
    "[webhook instagram] recebido",
    JSON.stringify({
      object: b?.object,
      entries: (Array.isArray(b?.entry) ? b.entry : []).map((e) => ({
        id: e?.id,
        changes: Array.isArray(e?.changes) ? e.changes.map((c) => c?.field) : [],
        messaging: Array.isArray(e?.messaging) ? e.messaging.length : 0,
      })),
      events: events.length,
    }),
  );

  const db = createServiceClient();
  let ids: string[];
  try {
    ids = await ingestEvents(db, events);
  } catch (err) {
    console.error("[webhook instagram]", err);
    return new Response("error", { status: 500 }); // a Meta tenta de novo
  }

  if (ids.length) {
    after(async () => {
      try {
        await processEvents(db, { ids, limit: ids.length });
      } catch (err) {
        console.error("[webhook instagram] processamento", err);
      }
    });
  }
  return new Response("ok", { status: 200 });
}
