/** Botão "Conectar Instagram": manda o admin para o login oficial da Meta (login unificado). */
import { randomBytes } from "node:crypto";
import { authorizeUrl, instagramConfig, redirectUri } from "@follower-arena/instagram";
import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { OAUTH_STATE_COOKIE } from "../oauth";

export async function GET(request: NextRequest) {
  await requireAdmin();
  const { config } = instagramConfig();
  if (!config) {
    const back = new URL("/instagram/configuracoes?ig=sem-config", request.nextUrl.origin);
    return NextResponse.redirect(back);
  }

  const state = randomBytes(24).toString("hex");
  const res = NextResponse.redirect(authorizeUrl({ appId: config.appId, configId: config.configId, redirectUri: redirectUri(config), state }));
  res.cookies.set(OAUTH_STATE_COOKIE, state, {
    httpOnly: true,
    secure: config.panelUrl.startsWith("https://"),
    sameSite: "lax",
    path: "/api/instagram",
    maxAge: 600,
  });
  return res;
}
