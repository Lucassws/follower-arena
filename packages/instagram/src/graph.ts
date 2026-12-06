/**
 * Chamadas à API oficial do Instagram (API do Instagram com login do Instagram).
 * Só servidor: usa o segredo do app e o token de acesso.
 */

export const GRAPH_VERSION = process.env.INSTAGRAM_GRAPH_VERSION || "v27.0";
const GRAPH = "https://graph.instagram.com";

/** Permissões pedidas no login (são as que precisam de aprovação da Meta). */
export const SCOPES = [
  "instagram_business_basic",
  "instagram_business_manage_messages",
  "instagram_business_manage_comments",
] as const;

/** Campos do webhook assinados pela conta. */
export const WEBHOOK_FIELDS = ["comments", "messages"] as const;

export class InstagramApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: number,
    readonly subcode?: number,
  ) {
    super(message);
    this.name = "InstagramApiError";
  }

  /** Token inválido/expirado (precisa reconectar no painel). */
  get isAuthError() {
    return this.code === 190 || this.status === 401;
  }
}

async function call<T>(url: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(15_000) });
  const body = (await res.json().catch(() => ({}))) as { error?: { message?: string; code?: number; error_subcode?: number } };
  if (!res.ok || body.error) {
    const e = body.error ?? {};
    throw new InstagramApiError(e.message ?? `HTTP ${res.status}`, res.status, e.code, e.error_subcode);
  }
  return body as T;
}

const qs = (params: Record<string, string>) => new URLSearchParams(params).toString();

// -----------------------------------------------------------------------------
// Login (OAuth)
// -----------------------------------------------------------------------------
export function authorizeUrl(opts: { appId: string; redirectUri: string; state: string }): string {
  return `https://www.instagram.com/oauth/authorize?${qs({
    client_id: opts.appId,
    redirect_uri: opts.redirectUri,
    response_type: "code",
    scope: SCOPES.join(","),
    state: opts.state,
  })}`;
}

/** Troca o código do login por um token curto (1 h). */
export async function exchangeCode(opts: {
  appId: string;
  appSecret: string;
  redirectUri: string;
  code: string;
}): Promise<{ accessToken: string; userId: string; permissions: string[] }> {
  const body = await call<{
    access_token?: string;
    user_id?: string | number;
    permissions?: string[] | string;
    data?: { access_token: string; user_id: string | number; permissions?: string[] | string }[];
  }>("https://api.instagram.com/oauth/access_token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: qs({
      client_id: opts.appId,
      client_secret: opts.appSecret,
      grant_type: "authorization_code",
      redirect_uri: opts.redirectUri,
      code: opts.code.replace(/#_$/, ""),
    }),
  });
  const d = body.data?.[0] ?? body;
  if (!d.access_token) throw new Error("O Instagram não devolveu o token de acesso");
  const perms = d.permissions ?? [];
  return {
    accessToken: d.access_token,
    userId: String(d.user_id ?? ""),
    permissions: Array.isArray(perms) ? perms : perms.split(",").filter(Boolean),
  };
}

/** Token curto → token longo (60 dias). */
export async function longLivedToken(appSecret: string, shortToken: string) {
  const body = await call<{ access_token: string; expires_in: number }>(
    `${GRAPH}/access_token?${qs({ grant_type: "ig_exchange_token", client_secret: appSecret, access_token: shortToken })}`,
  );
  return { accessToken: body.access_token, expiresIn: body.expires_in };
}

/** Renova o token longo (precisa ter mais de 24 h e não ter expirado). Mais 60 dias. */
export async function refreshLongLivedToken(token: string) {
  const body = await call<{ access_token: string; expires_in: number }>(
    `${GRAPH}/refresh_access_token?${qs({ grant_type: "ig_refresh_token", access_token: token })}`,
  );
  return { accessToken: body.access_token, expiresIn: body.expires_in };
}

export async function getMe(token: string): Promise<{ igUserId: string; username: string; name: string | null }> {
  const me = await call<{ id: string; user_id?: string | number; username: string; name?: string }>(
    `${GRAPH}/${GRAPH_VERSION}/me?${qs({ fields: "user_id,username,name", access_token: token })}`,
  );
  return { igUserId: String(me.user_id ?? me.id), username: me.username, name: me.name ?? null };
}

/** Liga os webhooks (comentários e mensagens) para esta conta. */
export async function subscribeWebhooks(token: string): Promise<void> {
  await call(
    `${GRAPH}/${GRAPH_VERSION}/me/subscribed_apps?${qs({ subscribed_fields: WEBHOOK_FIELDS.join(","), access_token: token })}`,
    { method: "POST" },
  );
}

// -----------------------------------------------------------------------------
// Mensagens e perfil (usadas no fluxo de inscrição)
// -----------------------------------------------------------------------------
export interface UserProfile {
  username: string;
  name: string | null;
  profilePic: string | null;
  followsUs: boolean;
}

/** O que o fluxo de inscrição precisa da API (facilita os testes). */
export interface InstagramApi {
  /** Resposta privada a um comentário (uma por comentário, até 7 dias depois). */
  sendPrivateReply(commentId: string, text: string): Promise<void>;
  /** Mensagem no direct (só dentro de 24 h da última mensagem da pessoa). */
  sendMessage(userId: string, text: string): Promise<void>;
  /** Perfil de quem já mandou mensagem para a conta (consentimento exigido pela Meta). */
  getProfile(userId: string): Promise<UserProfile>;
}

export function instagramApi(token: string): InstagramApi {
  const send = (recipient: Record<string, string>, text: string) =>
    call(`${GRAPH}/${GRAPH_VERSION}/me/messages?${qs({ access_token: token })}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ recipient, message: { text } }),
    }).then(() => undefined);

  return {
    sendPrivateReply: (commentId, text) => send({ comment_id: commentId }, text),
    sendMessage: (userId, text) => send({ id: userId }, text),
    async getProfile(userId) {
      const p = await call<{ username: string; name?: string; profile_pic?: string; is_user_follow_business?: boolean }>(
        `${GRAPH}/${GRAPH_VERSION}/${encodeURIComponent(userId)}?${qs({
          fields: "username,name,profile_pic,is_user_follow_business",
          access_token: token,
        })}`,
      );
      return {
        username: p.username,
        name: p.name ?? null,
        profilePic: p.profile_pic ?? null,
        followsUs: p.is_user_follow_business === true,
      };
    },
  };
}
