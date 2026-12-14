/**
 * Chamadas à API oficial do Instagram, no modelo "API do Instagram com login unificado"
 * (o único disponível para apps novos da Meta desde o fim de outubro de 2026).
 *
 * - O login passa pelo facebook.com com o `config_id` da configuração criada no painel da Meta.
 * - O token é um "token de usuário do sistema" (SUAT) do portfólio empresarial: não precisa
 *   renovar a cada 60 dias. Se a configuração tiver validade, o painel avisa antes de vencer.
 * - Todas as chamadas vão para graph.facebook.com (graph.instagram.com não aceita esse token).
 *
 * Só servidor: usa o segredo do app e o token de acesso.
 */

export const GRAPH_VERSION = process.env.INSTAGRAM_GRAPH_VERSION || "v27.0";
const GRAPH = "https://graph.facebook.com";

/**
 * Permissões que o sistema usa (definidas na configuração do login no painel da Meta, não na URL).
 * Ficam registradas junto com a conexão, para conferência.
 */
export const SCOPES = ["instagram_basic", "instagram_manage_messages", "instagram_manage_comments"] as const;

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

  /** Token inválido/expirado/removido (precisa reconectar no painel). */
  get isAuthError() {
    return this.code === 190 || this.status === 401;
  }

  /** A Meta não entrega o perfil dessa pessoa (#9010 "No matching Instagram user"), mesmo ela tendo mandado mensagem. */
  get isProfileUnavailable() {
    return this.code === 9010;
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
const api = (path: string, params: Record<string, string> = {}) =>
  `${GRAPH}/${GRAPH_VERSION}/${path}${Object.keys(params).length ? `?${qs(params)}` : ""}`;

// -----------------------------------------------------------------------------
// Login
// -----------------------------------------------------------------------------
export function authorizeUrl(opts: { appId: string; configId: string; redirectUri: string; state: string }): string {
  return `https://www.facebook.com/dialog/oauth?${qs({
    client_id: opts.appId,
    config_id: opts.configId,
    redirect_uri: opts.redirectUri,
    response_type: "code",
    state: opts.state,
  })}`;
}

/** Troca o código do login pelo token de acesso (no servidor, com o segredo do app). */
export async function exchangeCode(opts: {
  appId: string;
  appSecret: string;
  redirectUri: string;
  code: string;
}): Promise<{ accessToken: string; expiresIn: number | null }> {
  const body = await call<{ access_token?: string; expires_in?: number }>(
    api("oauth/access_token", {
      client_id: opts.appId,
      client_secret: opts.appSecret,
      redirect_uri: opts.redirectUri,
      code: opts.code.replace(/#_$/, ""),
    }),
  );
  if (!body.access_token) throw new Error("A Meta não devolveu o token de acesso");
  // Sem expires_in (ou 0) = a configuração foi criada com validade "Nunca"
  return { accessToken: body.access_token, expiresIn: body.expires_in ? Number(body.expires_in) : null };
}

/**
 * Contas do Instagram que o cliente compartilhou no login. Com este token, "/me" é o usuário do
 * sistema da Meta, não o perfil do Instagram: o ID do perfil vem daqui.
 */
export async function getAssignedAccounts(token: string): Promise<{ igUserId: string; username: string }[]> {
  const out: { igUserId: string; username: string }[] = [];
  let url: string | undefined = api("me/assigned_instagram_accounts", { fields: "id,username", access_token: token });
  for (let page = 0; url && page < 10; page++) {
    const body: { data?: { id: string; username?: string }[]; paging?: { next?: string } } = await call(url);
    for (const a of body.data ?? []) out.push({ igUserId: String(a.id), username: a.username ?? "" });
    url = body.paging?.next;
  }
  return out;
}

/** Nome de exibição do perfil (opcional: se falhar, fica sem nome). */
export async function getAccountName(token: string, igUserId: string): Promise<string | null> {
  try {
    const me = await call<{ name?: string }>(api(encodeURIComponent(igUserId), { fields: "name", access_token: token }));
    return me.name ?? null;
  } catch {
    return null;
  }
}

/** Liga os webhooks (comentários e mensagens) para esta conta do Instagram. */
export async function subscribeWebhooks(token: string, igUserId: string): Promise<void> {
  await call(api(`${encodeURIComponent(igUserId)}/subscribed_apps`), {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: qs({ subscribed_fields: WEBHOOK_FIELDS.join(","), access_token: token }),
  });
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

/** API em nome da conta `igUserId` (o perfil do Instagram conectado). */
export function instagramApi(token: string, igUserId: string): InstagramApi {
  const send = (recipient: Record<string, string>, text: string) =>
    call(api(`${encodeURIComponent(igUserId)}/messages`), {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ recipient, message: { text } }),
    }).then(() => undefined);

  return {
    sendPrivateReply: (commentId, text) => send({ comment_id: commentId }, text),
    sendMessage: (userId, text) => send({ id: userId }, text),
    async getProfile(userId) {
      const p = await call<{ username: string; name?: string; profile_pic?: string; is_user_follow_business?: boolean }>(
        api(encodeURIComponent(userId), {
          fields: "username,name,profile_pic,is_user_follow_business",
          access_token: token,
        }),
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
