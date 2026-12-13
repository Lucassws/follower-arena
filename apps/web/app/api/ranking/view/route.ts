/**
 * Registra um acesso à página pública do ranking (chamado pelo navegador do visitante).
 * Sem cookie e sem guardar IP: IP + navegador + data viram um código embaralhado que muda todo dia.
 */
import { createHash } from "node:crypto";
import { createServiceClient } from "@follower-arena/database/server";
import type { NextRequest } from "next/server";
import { sourceOf } from "@/lib/ranking-source";

const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|telegram|headless|lighthouse|monitor/i;
const PAGES = { ranking: /^\/ranking$/, history: /^\/ranking\/historico$/, day: /^\/ranking\/\d{4}-\d{2}-\d{2}$/ } as const;

export async function POST(request: NextRequest) {
  const ua = request.headers.get("user-agent") ?? "";
  if (!ua || BOT.test(ua)) return new Response(null, { status: 204 });

  let body: { path?: unknown; referrer?: unknown; entry?: unknown; searched?: unknown };
  try {
    body = JSON.parse(await request.text());
  } catch {
    return new Response(null, { status: 400 });
  }
  const path = typeof body.path === "string" ? body.path : "";
  const page = (Object.keys(PAGES) as (keyof typeof PAGES)[]).find((k) => PAGES[k].test(path));
  if (!page) return new Response(null, { status: 400 });

  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) return new Response(null, { status: 204 });
  const ip = (request.headers.get("x-forwarded-for") ?? "").split(",")[0]!.trim() || "0";
  const day = new Date().toISOString().slice(0, 10);
  const visitor = createHash("sha256").update(`${ip}|${ua}|${day}|${secret}`).digest("hex").slice(0, 32);

  const entry = body.entry === true;
  let source = entry ? sourceOf(typeof body.referrer === "string" ? body.referrer : "", request.nextUrl.hostname.replace(/^www\./, "")) : null;
  // O navegador de dentro do app do Instagram/Facebook muitas vezes não manda a origem: reconhece pelo app
  if (source === "direto" && /Instagram/.test(ua)) source = "instagram";
  else if (source === "direto" && /FBAN|FBAV/.test(ua)) source = "facebook";

  const { error } = await createServiceClient().rpc("track_page_view", {
    p_page: page,
    p_path: path,
    p_visitor: visitor,
    p_entry: entry && source !== null,
    p_source: source,
    p_device: /mobi|android|iphone|ipad/i.test(ua) ? "mobile" : "desktop",
    p_searched: body.searched === true,
  });
  // A métrica nunca atrapalha a página: erro só vai para o log da Vercel
  if (error) console.warn(`[ranking] não foi possível registrar o acesso: ${error.message}`);
  return new Response(null, { status: 204 });
}
