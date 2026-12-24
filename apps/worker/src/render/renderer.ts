/**
 * Gera o MP4 de uma partida: abre o jogo num Chrome sem janela, avança quadro a quadro
 * (sem depender da velocidade da máquina), manda cada quadro para o FFmpeg e, no fim,
 * monta a trilha sonora com o mesmo relógio dos quadros.
 */
import { execFile } from "node:child_process";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PHOTO_LIMIT, survivorsAt, type EngineParticipant, type MatchOutcome } from "@follower-arena/game-engine";
import type { Theme } from "@follower-arena/shared";
import puppeteer, { type Browser } from "puppeteer-core";
import { GAME_DIST_DIR } from "../config";
import { muxAudio, startVideoEncoder } from "./ffmpeg";
import { prefetchAvatars } from "./prefetch";
import { serveDirectory } from "./static-server";

/** O que o jogo recebe (mesmos nomes de GameOptions em apps/game/src/options.ts). */
export interface InjectedMatch {
  /** Todos, na ordem dos slots; ou, com multidão, só quem chega à fase com fotos (com `slot`). */
  participants: (EngineParticipant & { slot?: number })[];
  /** Com multidão: total de participantes (a lista acima vem parcial). */
  participantCount?: number;
  seed: number;
  speed: number;
  obstacleCount: number;
  battleSeconds: number;
  labelThreshold: number;
  sound: boolean;
  volume: number;
  platformLabel: string;
  handle: string;
  keyword: string;
  introText: string;
  championText: string;
  outroText: string;
  /** Tema visual do vídeo. */
  theme?: Theme;
}

export interface RenderOptions {
  match: InjectedMatch;
  outFile: string;
  fps?: number;
  /** Segundos extras no fim, com a tela final parada. */
  holdSeconds?: number;
  /** Trava de segurança: nenhum vídeo passa disso. */
  maxSeconds?: number;
  onProgress?: (info: { frame: number; seconds: number }) => void;
  /** Pasta do cache de fotos (padrão: AVATAR_CACHE_DIR ou a pasta temporária do sistema). */
  avatarCacheDir?: string;
}

export interface RenderResult {
  outcome: MatchOutcome;
  fingerprint: number;
  frames: number;
  durationMs: number;
  bytes: number;
  photosLoaded: number;
  /** Fotos baixadas agora / reaproveitadas do cache / que falharam. */
  photos: { fetched: number; cached: number; failed: number };
  /** Onde o tempo foi gasto (ms) e memória do jogo, para medir desempenho. */
  timings: {
    photosMs: number;
    setupMs: number;
    framesMs: number;
    /** Média por quadro: avançar o jogo / comprimir o JPEG (dentro do navegador). */
    stepMs: number;
    encodeMs: number;
    audioMs: number;
    muxMs: number;
    peakHeapMb: number;
  };
}

/**
 * Fecha o Chrome sem poluir o terminal. O Puppeteer pede para o Chrome fechar e, se ele não sair
 * em 5 s, roda `taskkill /T /F` com a saída ligada ao terminal: no Windows os processos filhos que
 * já fecharam viram linhas de "ERRO: … não pôde ser finalizado". Aqui esperamos mais e, se ainda
 * precisar, rodamos o taskkill calado.
 */
async function closeChrome(browser: Browser, graceMs = 20_000): Promise<void> {
  const proc = browser.process();
  const exited = proc && proc.exitCode === null && proc.signalCode === null ? once(proc, "exit") : null;
  if (exited) {
    try {
      const session = await browser.target().createCDPSession();
      void session.send("Browser.close").catch(() => {});
    } catch {
      // conexão já caiu: segue para o fallback
    }
    const gone = await Promise.race([exited.then(() => true), new Promise<false>((r) => setTimeout(() => r(false), graceMs).unref())]);
    if (!gone && process.platform === "win32" && proc!.pid) {
      await new Promise<void>((r) =>
        execFile("taskkill", ["/pid", String(proc!.pid), "/T", "/F"], { windowsHide: true }, () => r()),
      );
      await Promise.race([exited, new Promise((r) => setTimeout(r, 5_000).unref())]);
    }
  }
  // Com o processo já encerrado, o Puppeteer só desconecta (não chama o taskkill de novo)
  await browser.close().catch(() => {});
}

interface ArenaWindow {
  __ARENA_MATCH__?: InjectedMatch;
  __ARENA_RENDER__?: { fps: number };
  __ARENA__?: {
    ready: boolean;
    finished: boolean;
    outcome?: MatchOutcome;
    fingerprint?: number;
    photosLoaded?: number;
    bootTimings?: { photosMs: number; readyMs: number };
    renderFrames?: (count: number) => Promise<{ jpeg: string; finished: boolean; stepMs: number; encodeMs: number }[]>;
    renderAudio?: (seconds: number) => Promise<string>;
  };
}

const CHROME_CANDIDATES = [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
];

export function findChrome(): string {
  const fromEnv = process.env.CHROME_PATH;
  if (fromEnv) {
    if (!existsSync(fromEnv)) throw new Error(`CHROME_PATH aponta para um arquivo que não existe: ${fromEnv}`);
    return fromEnv;
  }
  const found = CHROME_CANDIDATES.find((p) => existsSync(p));
  if (!found) throw new Error("Chrome/Chromium não encontrado. Instale o Google Chrome ou defina CHROME_PATH no .env");
  return found;
}

/** Quadros por chamada ao navegador (comprime os JPEGs em paralelo). */
const FRAME_BATCH = Number(process.env.RENDER_FRAME_BATCH) || 8;

export async function renderMatchVideo(opts: RenderOptions): Promise<RenderResult> {
  const fps = opts.fps ?? 30;
  const holdFrames = Math.round((opts.holdSeconds ?? 1) * fps);
  const maxFrames = Math.round((opts.maxSeconds ?? 300) * fps);

  if (!existsSync(join(GAME_DIST_DIR, "index.html"))) {
    throw new Error("Build do jogo não encontrado. Rode: npm run game:build");
  }

  const t0 = performance.now();
  let peakHeap = 0;
  const tmp = await mkdtemp(join(tmpdir(), "follower-arena-"));
  const videoOnly = join(tmp, "video.mp4");
  const audioFile = join(tmp, "audio.wav");
  // Multidão: as fotos só aparecem quando restam até PHOTO_LIMIT, então só baixa as de quem chega lá
  // e o navegador só recebe essas pessoas (com 1 milhão, a lista inteira não caberia na página)
  let participants: InjectedMatch["participants"] = opts.match.participants;
  let participantCount: number | undefined;
  if (participants.length > PHOTO_LIMIT) {
    const m = opts.match;
    const keep = survivorsAt(participants, { seed: m.seed, speed: m.speed, obstacleCount: m.obstacleCount, battleSeconds: m.battleSeconds });
    participantCount = participants.length;
    participants = keep.map((slot) => ({ ...m.participants[slot]!, slot }));
  }
  const pre = await prefetchAvatars(participants, { mountPath: "/avatars/", dir: opts.avatarCacheDir });
  const tPhotos = performance.now();
  const server = await serveDirectory(GAME_DIST_DIR, { "/avatars/": pre.dir });
  const match: InjectedMatch = { ...opts.match, participants: pre.participants, participantCount };
  const browser = await puppeteer.launch({
    executablePath: findChrome(),
    headless: true,
    defaultViewport: { width: 1080, height: 1920, deviceScaleFactor: 1 },
    args: [
      "--autoplay-policy=no-user-gesture-required",
      "--ignore-gpu-blocklist",
      "--enable-unsafe-swiftshader",
      "--mute-audio",
      // Servidor sem placa de vídeo (Docker/VPS): WebGL por software e sem sandbox do Chrome
      ...(process.env.CHROME_NO_SANDBOX === "1"
        ? ["--no-sandbox", "--disable-dev-shm-usage", "--use-angle=swiftshader"]
        : []),
    ],
  });
  const encoder = startVideoEncoder(videoOnly, fps);

  try {
    const page = await browser.newPage();
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err instanceof Error ? err.message : String(err)));
    await page.evaluateOnNewDocument(
      (match, render) => {
        const w = window as unknown as ArenaWindow;
        w.__ARENA_MATCH__ = match;
        w.__ARENA_RENDER__ = render;
      },
      match,
      { fps },
    );
    // Não espera o evento "load" (que aguarda todas as fotos): quem diz que está pronto é o jogo
    await page.goto(server.url, { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.waitForFunction(
      () => {
        const a = (window as unknown as ArenaWindow).__ARENA__;
        return !!(a?.ready && a.renderFrames);
      },
      { timeout: 180_000, polling: 100 },
    );

    const sampleHeap = async () => {
      const m = await page.metrics();
      peakHeap = Math.max(peakHeap, m.JSHeapUsedSize ?? 0);
    };
    await sampleHeap();
    const boot = await page.evaluate(() => (window as unknown as ArenaWindow).__ARENA__!.bootTimings);
    if (boot) console.log(`\n  [jogo] fotos no navegador ${(boot.photosMs / 1000).toFixed(1)}s, pronto em ${(boot.readyMs / 1000).toFixed(1)}s`);
    const tFrames = performance.now();
    let frames = 0;
    let afterFinish = 0;
    // O FFmpeg recebe o quadro anterior enquanto o navegador já desenha o próximo
    let writing: Promise<void> = Promise.resolve();
    let stepTotal = 0;
    let encodeTotal = 0;
    let done = false;
    while (!done && frames < maxFrames) {
      if (pageErrors.length) throw new Error(`Erro no jogo: ${pageErrors[0]}`);
      const batch = await page.evaluate(
        (n) => (window as unknown as ArenaWindow).__ARENA__!.renderFrames!(n),
        Math.min(FRAME_BATCH, maxFrames - frames),
      );
      for (const f of batch) {
        stepTotal += f.stepMs;
        encodeTotal += f.encodeMs;
        await writing;
        writing = encoder.write(Buffer.from(f.jpeg, "base64"));
        frames++;
        if (frames % fps === 0) opts.onProgress?.({ frame: frames, seconds: frames / fps });
        if (f.finished && ++afterFinish >= holdFrames) {
          done = true; // quadros que sobraram no lote são descartados
          break;
        }
      }
      if (frames % (fps * 10) < FRAME_BATCH) await sampleHeap();
    }
    await writing;
    if (frames >= maxFrames) throw new Error(`O vídeo passou do limite de ${maxFrames / fps}s sem terminar`);
    await encoder.finish();
    const tAudio = performance.now();

    const seconds = frames / fps;
    const wav = await page.evaluate((s) => (window as unknown as ArenaWindow).__ARENA__!.renderAudio!(s), seconds);
    await writeFile(audioFile, Buffer.from(wav, "base64"));
    const tMux = performance.now();
    await muxAudio(videoOnly, audioFile, opts.outFile);
    const tEnd = performance.now();

    const state = await page.evaluate(() => {
      const a = (window as unknown as ArenaWindow).__ARENA__!;
      return { outcome: a.outcome!, fingerprint: a.fingerprint!, photosLoaded: a.photosLoaded ?? 0 };
    });
    return {
      ...state,
      frames,
      durationMs: Math.round(seconds * 1000),
      bytes: (await stat(opts.outFile)).size,
      photos: { fetched: pre.fetched, cached: pre.cached, failed: pre.failed },
      timings: {
        photosMs: Math.round(tPhotos - t0),
        setupMs: Math.round(tFrames - tPhotos),
        framesMs: Math.round(tAudio - tFrames),
        stepMs: +(stepTotal / frames).toFixed(1),
        encodeMs: +(encodeTotal / frames).toFixed(1),
        audioMs: Math.round(tMux - tAudio),
        muxMs: Math.round(tEnd - tMux),
        peakHeapMb: Math.round(peakHeap / 1e6),
      },
    };
  } catch (err) {
    encoder.kill();
    throw err;
  } finally {
    await closeChrome(browser);
    await server.close();
    await rm(tmp, { recursive: true, force: true });
  }
}
