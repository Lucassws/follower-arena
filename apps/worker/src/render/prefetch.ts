/**
 * Baixa as fotos ANTES de abrir o navegador: em paralelo, com nova tentativa, gravando em disco.
 * O jogo então carrega tudo do servidor local (instantâneo), sem depender do CDN no meio da
 * gravação e sem o limite de conexões do navegador.
 *
 * Cache: cada foto nova ganha um nome novo no Storage, então a mesma URL é sempre a mesma
 * imagem. As fotos ficam guardadas e a partida do dia seguinte só baixa quem é novo.
 * Fotos sem uso há mais de 30 dias são apagadas do cache.
 */
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readdir, rm, stat, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { EngineParticipant } from "@follower-arena/game-engine";

const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const MAX_BYTES = 2 * 1024 * 1024;
const CACHE_DAYS = 30;

export const avatarCacheDir = () => process.env.AVATAR_CACHE_DIR || join(tmpdir(), "follower-arena-avatar-cache");

async function fetchImage(url: string, timeoutMs: number): Promise<{ bytes: Uint8Array; ext: string } | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const ext = EXT[(res.headers.get("content-type") ?? "").split(";")[0]!.trim()];
      if (!ext) return null;
      const bytes = new Uint8Array(await res.arrayBuffer());
      if (bytes.byteLength > MAX_BYTES) return null;
      return { bytes, ext };
    } catch {
      // tenta mais uma vez (rede instável); depois desiste e a bolinha fica com a inicial
    }
  }
  return null;
}

/** Apaga do cache as fotos não usadas há mais de 30 dias. */
async function pruneCache(dir: string) {
  const limit = Date.now() - CACHE_DAYS * 86_400_000;
  for (const name of await readdir(dir).catch(() => [] as string[])) {
    const file = join(dir, name);
    const s = await stat(file).catch(() => null);
    if (s && s.mtimeMs < limit) await rm(file, { force: true });
  }
}

export interface PrefetchResult<T extends EngineParticipant = EngineParticipant> {
  participants: T[];
  fetched: number;
  cached: number;
  failed: number;
  /** Pasta a publicar em `mountPath`. */
  dir: string;
}

export async function prefetchAvatars<T extends EngineParticipant>(
  participants: T[],
  opts: { mountPath: string; dir?: string; concurrency?: number; timeoutMs?: number },
): Promise<PrefetchResult<T>> {
  const dir = opts.dir ?? avatarCacheDir();
  await mkdir(dir, { recursive: true });
  await pruneCache(dir);

  const out = participants.map((p) => ({ ...p }));
  const jobs = out.filter((p) => p.avatarUrl);
  let cursor = 0;
  const result = { fetched: 0, cached: 0, failed: 0 };
  const now = new Date();

  const worker = async () => {
    while (cursor < jobs.length) {
      const p = jobs[cursor++]!;
      const key = createHash("sha1").update(p.avatarUrl!).digest("hex");
      const hit = Object.values(EXT).find((ext) => existsSync(join(dir, `${key}.${ext}`)));
      if (hit) {
        await utimes(join(dir, `${key}.${hit}`), now, now).catch(() => {});
        p.avatarUrl = `${opts.mountPath}${key}.${hit}`;
        result.cached++;
        continue;
      }
      const img = await fetchImage(p.avatarUrl!, opts.timeoutMs ?? 10_000);
      if (!img) {
        p.avatarUrl = null;
        result.failed++;
        continue;
      }
      const name = `${key}.${img.ext}`;
      await writeFile(join(dir, name), img.bytes);
      p.avatarUrl = `${opts.mountPath}${name}`;
      result.fetched++;
    }
  };
  await Promise.all(Array.from({ length: Math.min(opts.concurrency ?? 48, jobs.length) }, worker));
  return { participants: out, dir, ...result };
}
