/**
 * Login unificado da Meta: cada chamada vai para o endereço e com os parâmetros da documentação
 * oficial (developers.facebook.com → Instagram API with Unified Login). A internet é simulada.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  authorizeUrl,
  exchangeCode,
  getAssignedAccounts,
  InstagramApiError,
  instagramApi,
  subscribeWebhooks,
} from "./graph";

interface Call {
  url: URL;
  method: string;
  headers: Record<string, string>;
  body: string | undefined;
}

function mockFetch(...responses: unknown[]) {
  const calls: Call[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string, init: RequestInit = {}) => {
      calls.push({
        url: new URL(input),
        method: init.method ?? "GET",
        headers: Object.fromEntries(Object.entries((init.headers as Record<string, string>) ?? {})),
        body: init.body as string | undefined,
      });
      const r = responses.shift() ?? {};
      const status = (r as { error?: unknown }).error ? 400 : 200;
      return new Response(JSON.stringify(r), { status, headers: { "content-type": "application/json" } });
    }),
  );
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

describe("login unificado", () => {
  it("monta o login no facebook.com com o config_id", () => {
    const u = new URL(authorizeUrl({ appId: "111", configId: "999", redirectUri: "https://painel.test/api/instagram/callback", state: "abc" }));
    expect(u.origin + u.pathname).toBe("https://www.facebook.com/dialog/oauth");
    expect(Object.fromEntries(u.searchParams)).toEqual({
      client_id: "111",
      config_id: "999",
      redirect_uri: "https://painel.test/api/instagram/callback",
      response_type: "code",
      state: "abc",
    });
  });

  it("troca o código no graph.facebook.com; sem validade = não vence", async () => {
    const calls = mockFetch({ access_token: "SUAT", token_type: "bearer" });
    const t = await exchangeCode({ appId: "111", appSecret: "seg", redirectUri: "https://p/cb", code: "COD#_" });
    expect(t).toEqual({ accessToken: "SUAT", expiresIn: null });
    expect(calls[0]!.url.origin + calls[0]!.url.pathname).toBe("https://graph.facebook.com/v27.0/oauth/access_token");
    expect(calls[0]!.url.searchParams.get("client_secret")).toBe("seg");
    expect(calls[0]!.url.searchParams.get("code")).toBe("COD");
  });

  it("lê os perfis compartilhados (com paginação)", async () => {
    const calls = mockFetch(
      { data: [{ id: "17841", username: "arena" }], paging: { next: "https://graph.facebook.com/v27.0/next-page" } },
      { data: [{ id: "17842", username: "outra" }] },
    );
    expect(await getAssignedAccounts("SUAT")).toEqual([
      { igUserId: "17841", username: "arena" },
      { igUserId: "17842", username: "outra" },
    ]);
    expect(calls[0]!.url.pathname).toBe("/v27.0/me/assigned_instagram_accounts");
    expect(calls[0]!.url.searchParams.get("fields")).toBe("id,username");
  });

  it("assina os webhooks no ID do perfil", async () => {
    const calls = mockFetch({ success: true });
    await subscribeWebhooks("SUAT", "17841");
    expect(calls[0]!.method).toBe("POST");
    expect(calls[0]!.url.href).toBe("https://graph.facebook.com/v27.0/17841/subscribed_apps");
    expect(new URLSearchParams(calls[0]!.body).get("subscribed_fields")).toBe("comments,messages");
  });

  it("resposta privada e direct saem em nome do perfil, com o token no cabeçalho", async () => {
    const calls = mockFetch({ recipient_id: "1", message_id: "m" }, { recipient_id: "1", message_id: "m2" });
    const api = instagramApi("SUAT", "17841");
    await api.sendPrivateReply("C1", "oi");
    await api.sendMessage("U1", "confirmado");
    expect(calls[0]!.url.href).toBe("https://graph.facebook.com/v27.0/17841/messages");
    expect(calls[0]!.headers.authorization).toBe("Bearer SUAT");
    expect(JSON.parse(calls[0]!.body!)).toEqual({ recipient: { comment_id: "C1" }, message: { text: "oi" } });
    expect(JSON.parse(calls[1]!.body!)).toEqual({ recipient: { id: "U1" }, message: { text: "confirmado" } });
    // o token não vai na URL
    expect(calls[0]!.url.searchParams.has("access_token")).toBe(false);
  });

  it("perfil de quem mandou mensagem: foto, nome e se segue", async () => {
    const calls = mockFetch({ username: "ana", name: "Ana", profile_pic: "https://cdn/x.jpg", is_user_follow_business: true });
    expect(await instagramApi("SUAT", "17841").getProfile("U1")).toEqual({
      username: "ana",
      name: "Ana",
      profilePic: "https://cdn/x.jpg",
      followsUs: true,
    });
    expect(calls[0]!.url.pathname).toBe("/v27.0/U1");
  });

  it("token recusado vira erro de autenticação (pede reconexão)", async () => {
    mockFetch({ error: { message: "Invalid OAuth access token", code: 190 } });
    const err = await instagramApi("X", "1").sendMessage("U", "t").catch((e) => e);
    expect(err).toBeInstanceOf(InstagramApiError);
    expect(err.isAuthError).toBe(true);
  });
});
