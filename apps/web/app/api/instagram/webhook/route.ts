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
    return new Response("invalid signature", { status: 401 });
  }

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return new Response("bad request", { status: 400 });
  }

  const db = createServiceClient();
  let ids: string[];
  try {
    ids = await ingestEvents(db, parseWebhook(body));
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
