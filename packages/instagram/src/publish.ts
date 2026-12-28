/**
 * Publica um vídeo como Reel, em três passos (API oficial de publicação):
 *   1. cria o "container": a Meta baixa o vídeo do endereço informado
 *   2. espera a Meta processar
 *   3. publica
 *
 * Nunca posta duas vezes: o container é salvo antes de publicar e, numa nova tentativa, o
 * estado dele na Meta diz se o post já saiu (ex.: a internet caiu na hora da resposta).
 */
import type { PublishApi } from "./graph";

export interface PublishReelInput {
  api: PublishApi;
  /** Container de uma tentativa anterior, se houver. */
  containerId?: string | null;
  /** false = o container é de outro vídeo: só serve para saber se já foi publicado. */
  reuseContainer?: boolean;
  /** Chamado só quando precisa de um container novo (o endereço do vídeo tem validade). */
  source: () => Promise<{ videoUrl: string; caption: string; thumbOffsetMs?: number }>;
  /** Guarda o container ANTES de publicar. Se falhar, nada é publicado. */
  saveContainer: (id: string) => Promise<void>;
  pollMs?: number;
  maxWaitMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

/** `mediaId` vazio = o post já tinha saído numa tentativa anterior. */
export async function publishReel(input: PublishReelInput): Promise<{ mediaId: string | null }> {
  const { api, pollMs = 15_000, maxWaitMs = 5 * 60_000 } = input;
  const sleep = input.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));

  let id = input.containerId ?? null;
  let state = id ? await api.containerStatus(id) : null;
  if (state?.code === "PUBLISHED") return { mediaId: null };
  if (!id || input.reuseContainer === false || state?.code === "ERROR" || state?.code === "EXPIRED") {
    id = await api.createReel(await input.source());
    await input.saveContainer(id);
    state = null;
  }

  for (let waited = 0; ; waited += pollMs) {
    state ??= await api.containerStatus(id);
    if (state.code === "PUBLISHED") return { mediaId: null };
    if (state.code === "FINISHED") break;
    if (state.code === "ERROR" || state.code === "EXPIRED") {
      throw new Error(`O Instagram não aceitou o vídeo (${state.detail ?? state.code})`);
    }
    if (waited >= maxWaitMs) throw new Error("O Instagram ainda está processando o vídeo");
    await sleep(pollMs);
    state = null;
  }

  try {
    return { mediaId: await api.publish(id) };
  } catch (err) {
    // A resposta se perdeu, mas o post pode ter saído
    const after = await api.containerStatus(id).catch(() => null);
    if (after?.code === "PUBLISHED") return { mediaId: null };
    throw err;
  }
}
