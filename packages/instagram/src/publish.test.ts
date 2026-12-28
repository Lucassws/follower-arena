import { afterEach, describe, expect, it, vi } from "vitest";
import { type ContainerState, InstagramApiError, publishApi, type PublishApi } from "./graph";
import { publishReel } from "./publish";

/** Meta de mentira: devolve os estados na ordem e anota o que foi chamado. */
function fakeApi(states: ContainerState["code"][], publish: () => Promise<string> = async () => "post1") {
  const calls: string[] = [];
  let n = 0;
  const api: PublishApi = {
    createReel: async () => (calls.push("create"), `c${++n}`),
    containerStatus: async (id) => (calls.push(`status:${id}`), { code: states.shift() ?? "FINISHED", detail: null }),
    publish: async (id) => (calls.push(`publish:${id}`), publish()),
    permalink: async () => null,
    canPublish: async () => true,
  };
  const run = (over: Partial<Parameters<typeof publishReel>[0]> = {}) =>
    publishReel({
      api,
      source: async () => ({ videoUrl: "https://x/v.mp4", caption: "oi" }),
      saveContainer: async (id) => void calls.push(`save:${id}`),
      sleep: async () => {},
      ...over,
    });
  return { calls, run };
}

describe("postar o Reel", () => {
  it("cria, salva o container, espera processar e só então publica", async () => {
    const { calls, run } = fakeApi(["IN_PROGRESS", "FINISHED"]);
    expect(await run()).toEqual({ mediaId: "post1" });
    expect(calls).toEqual(["create", "save:c1", "status:c1", "status:c1", "publish:c1"]);
  });

  it("se não conseguir salvar o container, não publica", async () => {
    const { calls, run } = fakeApi([]);
    await expect(run({ saveContainer: async () => { throw new Error("banco fora"); } })).rejects.toThrow("banco fora");
    expect(calls).toEqual(["create"]);
  });

  it("nova tentativa: post que já saiu não é repetido", async () => {
    const { calls, run } = fakeApi(["PUBLISHED"]);
    expect(await run({ containerId: "velho" })).toEqual({ mediaId: null });
    expect(calls).toEqual(["status:velho"]);
  });

  it("nova tentativa: aproveita o container pronto; o que deu erro ou venceu é refeito", async () => {
    const a = fakeApi(["FINISHED"]);
    await a.run({ containerId: "velho" });
    expect(a.calls).toEqual(["status:velho", "publish:velho"]);
    const b = fakeApi(["EXPIRED", "FINISHED"]);
    await b.run({ containerId: "velho" });
    expect(b.calls).toEqual(["status:velho", "create", "save:c1", "status:c1", "publish:c1"]);
  });

  it("container de outra partida nunca é publicado", async () => {
    const { calls, run } = fakeApi(["FINISHED", "FINISHED"]);
    await run({ containerId: "outra", reuseContainer: false });
    expect(calls).not.toContain("publish:outra");
    expect(calls).toContain("publish:c1");
  });

  it("resposta perdida ao publicar: confere se saiu antes de dar erro", async () => {
    const lost = async () => { throw new Error("tempo esgotado"); };
    expect(await fakeApi(["FINISHED", "PUBLISHED"], lost).run()).toEqual({ mediaId: null });
    await expect(fakeApi(["FINISHED", "FINISHED"], lost).run()).rejects.toThrow("tempo esgotado");
  });

  it("vídeo recusado ou demorado demais dá erro sem publicar", async () => {
    const a = fakeApi(["ERROR"]);
    await expect(a.run()).rejects.toThrow("não aceitou");
    const b = fakeApi(Array(100).fill("IN_PROGRESS"));
    await expect(b.run()).rejects.toThrow("processando");
    expect([...a.calls, ...b.calls].some((c) => c.startsWith("publish"))).toBe(false);
  });
});

describe("chamadas à Meta", () => {
  afterEach(() => vi.unstubAllGlobals());
  const mock = (body: unknown, status = 200) => {
    const f = vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify(body), { status }));
    vi.stubGlobal("fetch", f);
    return f;
  };

  it("cria o Reel com os parâmetros da documentação e sem o token no endereço", async () => {
    const f = mock({ id: "c9" });
    expect(await publishApi("TOKEN", "17841").createReel({ videoUrl: "https://x/v.mp4?token=a", caption: "oi", thumbOffsetMs: 1000 })).toBe("c9");
    const [url, init] = f.mock.calls[0]!;
    expect(url).toMatch(/^https:\/\/graph\.facebook\.com\/v[\d.]+\/17841\/media$/);
    expect(JSON.parse(String(init!.body))).toEqual({
      media_type: "REELS", video_url: "https://x/v.mp4?token=a", caption: "oi", share_to_feed: true, thumb_offset: 1000,
    });
    expect((init!.headers as Record<string, string>).authorization).toBe("Bearer TOKEN");
  });

  it("reconhece a falta da permissão, sem confundir com a Meta fora do ar", async () => {
    mock({ error: { message: "sem permissão", code: 10 } }, 403);
    expect(await publishApi("t", "1").canPublish()).toBe(false);
    mock({ error: { message: "tente depois", code: 2 } }, 500);
    expect(await publishApi("t", "1").canPublish()).toBeNull();
    mock({ data: [{ quota_usage: 0 }] });
    expect(await publishApi("t", "1").canPublish()).toBe(true);
    expect(new InstagramApiError("x", 400, 200).isPermissionError).toBe(true);
    expect(new InstagramApiError("x", 400, 190).isPermissionError).toBe(false);
  });
});
