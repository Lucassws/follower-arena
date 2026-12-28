/**
 * Conexão da conta: login unificado da Meta, aviso de vencimento e reverificação de quem segue.
 */
import type { ServiceClient } from "@follower-arena/database/server";
import { exchangeCode, getAccountName, getAssignedAccounts, InstagramApiError, instagramApi, PUBLISH_SCOPE, publishApi, SCOPES, subscribeWebhooks } from "./graph";
import { supabaseStore } from "./store";

export interface InstagramAppConfig {
  /** ID e chave secreta do app da Meta (Configurações do app → Básico). */
  appId: string;
  appSecret: string;
  /** ID da configuração do login unificado (Casos de uso → API do Instagram → login unificado). */
  configId: string;
  verifyToken: string;
  /** Endereço público do painel (https://...), base do redirect do login. */
  panelUrl: string;
}

/** Lê a configuração do app da Meta do ambiente. Devolve o que falta, se faltar algo. */
export function instagramConfig(): { config: InstagramAppConfig | null; missing: string[] } {
  const env = {
    INSTAGRAM_APP_ID: process.env.INSTAGRAM_APP_ID,
    INSTAGRAM_APP_SECRET: process.env.INSTAGRAM_APP_SECRET,
    INSTAGRAM_LOGIN_CONFIG_ID: process.env.INSTAGRAM_LOGIN_CONFIG_ID,
    INSTAGRAM_WEBHOOK_VERIFY_TOKEN: process.env.INSTAGRAM_WEBHOOK_VERIFY_TOKEN,
    PANEL_URL: process.env.PANEL_URL,
  };
  const missing = Object.entries(env)
    .filter(([, v]) => !v)
    .map(([k]) => k);
  if (missing.length) return { config: null, missing };
  return {
    config: {
      appId: env.INSTAGRAM_APP_ID!,
      appSecret: env.INSTAGRAM_APP_SECRET!,
      configId: env.INSTAGRAM_LOGIN_CONFIG_ID!.trim(),
      verifyToken: env.INSTAGRAM_WEBHOOK_VERIFY_TOKEN!,
      panelUrl: env.PANEL_URL!.replace(/\/+$/, ""),
    },
    missing,
  };
}

export const redirectUri = (cfg: InstagramAppConfig) => `${cfg.panelUrl}/api/instagram/callback`;

/** Conclui o login: token, conta do Instagram compartilhada, webhooks ligados, tudo salvo. */
export async function completeConnection(
  db: ServiceClient,
  cfg: InstagramAppConfig,
  accountId: string,
  code: string,
): Promise<{ username: string }> {
  const token = await exchangeCode({ appId: cfg.appId, appSecret: cfg.appSecret, redirectUri: redirectUri(cfg), code });
  const accounts = await getAssignedAccounts(token.accessToken);
  if (!accounts.length) {
    throw new Error(
      "Nenhum perfil do Instagram foi compartilhado no login. Conecte de novo e, na tela da Meta, selecione o seu perfil.",
    );
  }
  // Se o login compartilhou mais de um perfil, fica com o que já estava ligado a esta arena
  const { data: current } = await db.from("social_accounts").select("external_account_id").eq("id", accountId).maybeSingle();
  const picked = accounts.find((a) => a.igUserId === current?.external_account_id) ?? accounts[0]!;
  const me = { ...picked, name: await getAccountName(token.accessToken, picked.igUserId) };
  await subscribeWebhooks(token.accessToken, me.igUserId);
  const canPublish = await publishApi(token.accessToken, me.igUserId).canPublish();
  const expiresAt = token.expiresIn ? new Date(Date.now() + token.expiresIn * 1000).toISOString() : null;

  // A mesma conta do Instagram não pode estar ligada a duas arenas
  await db.from("instagram_credentials").delete().eq("ig_user_id", me.igUserId).neq("social_account_id", accountId);

  const { error } = await db.from("instagram_credentials").upsert({
    social_account_id: accountId,
    ig_user_id: me.igUserId,
    username: me.username,
    access_token: token.accessToken,
    scopes: canPublish ? [...SCOPES, PUBLISH_SCOPE] : [...SCOPES],
    expires_at: expiresAt,
    refreshed_at: new Date().toISOString(),
  });
  if (error) throw new Error(`Salvar conexão: ${error.message}`);

  const { error: accErr } = await db
    .from("social_accounts")
    .update({
      handle: me.username,
      display_name: me.name,
      external_account_id: me.igUserId,
      connection_status: "connected",
      token_expires_at: expiresAt,
      can_publish: canPublish,
    })
    .eq("id", accountId);
  if (accErr) throw new Error(`Atualizar conta: ${accErr.message}`);
  return { username: me.username };
}

/** Desconecta: apaga o token. (Para revogar o acesso de vez, remova o app no Instagram também.) */
export async function disconnect(db: ServiceClient, accountId: string) {
  await db.from("instagram_credentials").delete().eq("social_account_id", accountId);
  await db
    .from("social_accounts")
    .update({ connection_status: "not_connected", token_expires_at: null })
    .eq("id", accountId);
}

const DAY = 86_400_000;

/**
 * O token do login unificado não é renovado pelo sistema: se a configuração da Meta tiver
 * validade "Nunca", ele não vence. Se tiver, avisa (no máximo uma vez por dia) quando faltar
 * uma semana, e marca como expirado quando vencer. Devolve os avisos para mandar ao celular.
 */
export async function checkConnections(db: ServiceClient, now = new Date()): Promise<string[]> {
  const warnings: string[] = [];
  const { data, error } = await db.from("instagram_credentials").select("*");
  if (error) throw new Error(`Ler conexões: ${error.message}`);

  for (const c of data ?? []) {
    if (!c.expires_at) continue;
    const left = new Date(c.expires_at).getTime() - now.getTime();
    if (left <= 0) {
      await db.from("social_accounts").update({ connection_status: "expired" }).eq("id", c.social_account_id);
      warnings.push(`O acesso ao Instagram @${c.username} expirou. Conecte de novo em Configurações.`);
      continue;
    }
    // refreshed_at guarda o último aviso, para não repetir o tempo todo
    if (left > 7 * DAY || now.getTime() - new Date(c.refreshed_at).getTime() < DAY) continue;
    await db.from("instagram_credentials").update({ refreshed_at: now.toISOString() }).eq("social_account_id", c.social_account_id);
    warnings.push(
      `O acesso ao Instagram @${c.username} vence em ${Math.ceil(left / DAY)} dia(s). Conecte de novo em Configurações (dica: na Meta, crie a configuração com validade "Nunca").`,
    );
  }
  return warnings;
}

/**
 * Reverificação: confere aos poucos se os participantes ainda seguem o perfil (e atualiza
 * nome e foto). Cada pessoa é conferida no máximo uma vez a cada `everyDays` dias.
 */
export async function recheckFollowers(
  db: ServiceClient,
  opts: { limit?: number; everyDays?: number; now?: Date } = {},
): Promise<{ checked: number; left: number; back: number }> {
  const { limit = 60, everyDays = 7, now = new Date() } = opts;
  const out = { checked: 0, left: 0, back: 0 };
  const { data: creds } = await db.from("instagram_credentials").select("social_account_id, access_token, ig_user_id");
  const store = supabaseStore(db);
  const cutoff = new Date(now.getTime() - everyDays * DAY).toISOString();
  const photoCutoff = new Date(now.getTime() - 30 * DAY).getTime();

  for (const c of creds ?? []) {
    const api = instagramApi(c.access_token, c.ig_user_id);
    const { data: list } = await db
      .from("followers")
      .select("id, platform_user_id, username, status, avatar_path, avatar_updated_at")
      .eq("social_account_id", c.social_account_id)
      .in("status", ["active", "inactive"])
      .in("source", ["comment", "direct_message"])
      .or(`follow_checked_at.is.null,follow_checked_at.lt.${cutoff}`)
      .order("follow_checked_at", { ascending: true, nullsFirst: true })
      .limit(limit);

    for (const f of list ?? []) {
      let profile;
      try {
        profile = await api.getProfile(f.platform_user_id);
      } catch (err) {
        if (err instanceof InstagramApiError && err.isAuthError) throw err;
        // Sem consentimento/bloqueou a conta/perfil removido: não dá para conferir; tenta daqui a uma semana
        await db.from("followers").update({ follow_checked_at: now.toISOString() }).eq("id", f.id);
        continue;
      }
      out.checked++;

      const needsPhoto =
        profile.followsUs &&
        profile.profilePic &&
        (!f.avatar_path || !f.avatar_updated_at || new Date(f.avatar_updated_at).getTime() < photoCutoff);
      let avatarPath: string | undefined;
      if (needsPhoto) avatarPath = await store.saveAvatar(f.platform_user_id, profile.profilePic!).catch(() => undefined);

      const res = await store.confirmEntry({
        p_social_account_id: c.social_account_id,
        p_user_id: f.platform_user_id,
        p_username: profile.username,
        p_display_name: profile.name ?? "",
        p_follows: profile.followsUs,
        p_avatar_path: avatarPath,
        p_avatar_source_url: avatarPath ? profile.profilePic ?? undefined : undefined,
        p_from_recheck: true,
      });
      if (res.old_avatar_path) await store.removeAvatar(res.old_avatar_path).catch(() => {});
      if (f.status === "active" && !profile.followsUs) out.left++;
      if (f.status === "inactive" && profile.followsUs) out.back++;
    }
  }
  return out;
}
