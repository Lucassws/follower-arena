/** Volta do login do Instagram: troca o código pelo token (no servidor) e salva a conexão. */
import { timingSafeEqual } from "node:crypto";
import { createServiceClient } from "@follower-arena/database/server";
import { completeConnection, instagramConfig } from "@follower-arena/instagram";
import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { OAUTH_STATE_COOKIE } from "../oauth";

function sameState(a: string | undefined | null, b: string | undefined | null) {
  if (!a || !b || a.length !== b.length) return false;
  return timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

export async function GET(request: NextRequest) {
  await requireAdmin();
  const { config } = instagramConfig();
  const base = config?.panelUrl ?? request.nextUrl.origin;
  const back = (status: string, motivo?: string) => {
    const url = new URL("/instagram/configuracoes", base);
    url.searchParams.set("ig", status);
    if (motivo) url.searchParams.set("motivo", motivo.slice(0, 200));
    const res = NextResponse.redirect(url);
    res.cookies.delete({ name: OAUTH_STATE_COOKIE, path: "/api/instagram" });
    return res;
  };
  if (!config) return back("sem-config");

  const p = request.nextUrl.searchParams;
  if (p.get("error")) return back("erro", p.get("error_description") ?? p.get("error_reason") ?? "Login cancelado");
  if (!sameState(p.get("state"), request.cookies.get(OAUTH_STATE_COOKIE)?.value)) {
    return back("erro", "Sessão do login expirou. Tente de novo.");
  }
  const code = p.get("code");
  if (!code) return back("erro", "O Instagram não enviou o código de acesso");

  const db = createServiceClient();
  const { data: account } = await db.from("social_accounts").select("id").eq("platform", "instagram").single();
  if (!account) return back("erro", "Arena do Instagram não encontrada no banco");

  try {
    const { username } = await completeConnection(db, config, account.id, code);
    await db.from("automation_logs").insert({
      source: "painel",
      level: "info",
      message: `Instagram conectado: @${username}`,
      social_account_id: account.id,
    });
    return back("conectado");
  } catch (err) {
    return back("erro", err instanceof Error ? err.message : String(err));
  }
}
