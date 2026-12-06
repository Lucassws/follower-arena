/**
 * Teste de desempenho do vídeo, sem banco: gera vídeos com N participantes COM foto
 * (servidas por um servidor local com atraso, como um CDN) e mostra onde o tempo vai.
 *
 *   npm run perf -- --n 300,2000,5000,20000 [--latency 60] [--fps 30] [--video 60] [--no-photos]
 */
import { execFileSync } from "node:child_process";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { outcomeFingerprint, prepareRoster, simulateMatch } from "@follower-arena/game-engine";
import { fakePeople } from "@follower-arena/shared";
import { loadRootEnv, VIDEO_OVERHEAD_SECONDS } from "./config";
import { ffmpegPath } from "./render/ffmpeg";
import { renderMatchVideo } from "./render/renderer";

loadRootEnv();

const { values } = parseArgs({
  options: {
    n: { type: "string", default: "300,2000,5000" },
    latency: { type: "string", default: "60" },
    fps: { type: "string", default: "30" },
    video: { type: "string", default: "60" },
    seed: { type: "string", default: "7" },
    "no-photos": { type: "boolean", default: false },
    /** Reusa o cache de fotos entre os tamanhos (simula o dia seguinte). */
    warm: { type: "boolean", default: false },
  },
});

const sizes = values.n!.split(",").map(Number);
const latency = Number(values.latency);
const fps = Number(values.fps);
const seed = Number(values.seed);

/** Fotos de teste (150×150, como as do Instagram) geradas pelo FFmpeg. */
async function makePhotos(dir: string): Promise<Buffer[]> {
  execFileSync(ffmpegPath(), [
    "-loglevel", "error", "-f", "lavfi", "-i", "testsrc2=size=150x150:rate=1", "-frames:v", "64", "-q:v", "4",
    join(dir, "p%02d.jpg"),
  ]);
  const files = (await readdir(dir)).filter((f) => f.endsWith(".jpg")).sort();
  return Promise.all(files.map((f) => readFile(join(dir, f))));
}

async function photoServer(photos: Buffer[]) {
  let served = 0;
  const server = createServer((req, res) => {
    const slot = Number(/\/a\/(\d+)\.jpg/.exec(req.url ?? "")?.[1] ?? 0);
    setTimeout(() => {
      served++;
      res.writeHead(200, {
        "content-type": "image/jpeg",
        "access-control-allow-origin": "*",
        "cache-control": "public, max-age=31536000",
      });
      res.end(photos[slot % photos.length]);
    }, latency);
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const { port } = server.address() as AddressInfo;
  return { base: `http://127.0.0.1:${port}`, served: () => served, close: () => new Promise((r) => server.close(r)) };
}

const tmp = await mkdtemp(join(tmpdir(), "arena-perf-"));
const photos = await makePhotos(tmp);
const server = await photoServer(photos);
const rows: string[] = [];

try {
  for (const n of sizes) {
    const participants = prepareRoster(
      fakePeople(n, seed).map((p, i) => ({
        id: p.platform_user_id,
        username: p.username,
        avatarUrl: values["no-photos"] ? null : `${server.base}/a/${i}.jpg`,
      })),
      seed,
    );
    const battleSeconds = Math.max(15, Number(values.video) - VIDEO_OVERHEAD_SECONDS);
    const config = { seed, speed: 1, obstacleCount: 6, battleSeconds };
    const expected = simulateMatch(participants, config);
    const started = performance.now();
    const out = join(tmp, `perf-${n}.mp4`);
    console.log(`\n▶ ${n} participantes`);
    const r = await renderMatchVideo({
      match: {
        participants,
        ...config,
        labelThreshold: 250,
        sound: true,
        volume: 0.7,
        platformLabel: "Instagram",
        handle: "seu_perfil",
        keyword: "ARENA",
        introText: "HOJE: {participantes} SEGUIDORES NA ARENA!",
        championText: "PARABÉNS AO CAMPEÃO!",
        outroText: "Quer participar da próxima batalha? Comente {palavra} no nosso último post!",
      },
      outFile: out,
      fps,
      avatarCacheDir: join(tmp, values.warm ? "cache" : `cache-${n}`),
      onProgress: ({ seconds }) => process.stdout.write(`\r  gravando… ${seconds.toFixed(0)}s`),
    });
    const total = (performance.now() - started) / 1000;
    const t = r.timings;
    const videoS = r.durationMs / 1000;
    const row =
      `${String(n).padStart(6)} | ${videoS.toFixed(0).padStart(4)}s | total ${total.toFixed(0).padStart(4)}s ` +
      `| fotos ${(t.photosMs / 1000).toFixed(1)}s | preparo ${(t.setupMs / 1000).toFixed(1).padStart(5)}s | quadros ${(t.framesMs / 1000).toFixed(0).padStart(4)}s ` +
      `(${((r.frames / t.framesMs) * 1000).toFixed(1)} q/s; jogo ${t.stepMs} ms + jpeg ${t.encodeMs} ms) | áudio ${(t.audioMs / 1000).toFixed(1)}s | mux ${(t.muxMs / 1000).toFixed(1)}s ` +
      `| heap ${t.peakHeapMb} MB | fotos ${r.photosLoaded}/${values["no-photos"] ? 0 : n} (baixadas ${r.photos.fetched}, cache ${r.photos.cached}) | ${(r.bytes / 1e6).toFixed(1)} MB ` +
      `| ${r.fingerprint === outcomeFingerprint(expected) ? "resultado ok" : "RESULTADO DIFERENTE"}`;
    rows.push(row);
    console.log(`\n  ${row}`);
  }
} finally {
  await server.close();
  await rm(tmp, { recursive: true, force: true });
}

console.log("\nResumo:");
for (const r of rows) console.log(r);
