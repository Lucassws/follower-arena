import { outcomeFingerprint, WORLD, type MatchOutcome } from "@follower-arena/game-engine";
import Phaser from "phaser";
import { ArenaScene } from "./arena-scene";
import { loadPhotos } from "./avatars";
import { FrameEncoderPool } from "./frame-encoder";
import { readOptions } from "./options";
import { Sfx } from "./sounds";
import { COLORS } from "./theme";
import { useVideoClockForTweens } from "./video-clock";

export interface RenderFrame {
  /** Quadro JPEG em base64 (sem o prefixo data:). */
  jpeg: string;
  finished: boolean;
  /** Tempo (ms) para avançar o jogo e para comprimir o quadro. */
  stepMs: number;
  encodeMs: number;
}

declare global {
  interface Window {
    /** Modo gravação de vídeo: o jogo só avança quando o worker pede o próximo quadro. */
    __ARENA_RENDER__?: { fps: number; quality?: number };
    /** Estado exposto para automação (gravação de vídeo / testes). */
    __ARENA__?: {
      ready: boolean;
      finished: boolean;
      outcome?: MatchOutcome;
      fingerprint?: number;
      photosLoaded?: number;
      /** Tempo (ms) para carregar as fotos no navegador e para o jogo ficar pronto. */
      bootTimings?: { photosMs: number; readyMs: number };
      game?: Phaser.Game;
      renderFrame?: () => Promise<RenderFrame>;
      /** Vários quadros de uma vez: o navegador comprime os JPEGs em paralelo. */
      renderFrames?: (count: number) => Promise<RenderFrame[]>;
      renderAudio?: (seconds: number) => Promise<string>;
    };
  }
}

const toBase64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).slice(String(reader.result).indexOf(",") + 1));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

async function boot() {
  const opts = readOptions();
  const render = window.__ARENA_RENDER__;
  const state: NonNullable<Window["__ARENA__"]> = { ready: false, finished: false };
  window.__ARENA__ = state;
  const bootStart = performance.now();
  const photos = await loadPhotos(opts.participants);
  state.photosLoaded = photos.size;
  const photosMs = performance.now() - bootStart;
  const sfx = new Sfx(opts.sound, opts.volume, opts.theme === "christmas");

  let frame = 0;
  if (render) {
    sfx.record(() => frame / render.fps);
    useVideoClockForTweens(1000 / render.fps);
  }

  const start = () => {
    const scene = new ArenaScene(opts, photos, sfx, {
      onFinished: (outcome) => {
        state.finished = true;
        state.outcome = outcome;
        state.fingerprint = outcomeFingerprint(outcome);
        console.info("[arena] pódio:", outcome.podium, `(${outcome.durationSeconds.toFixed(1)}s)`);
      },
    });
    const game = new Phaser.Game({
      type: render ? Phaser.WEBGL : Phaser.AUTO,
      parent: "game",
      width: WORLD.width,
      height: WORLD.height,
      backgroundColor: COLORS.bg,
      scale: render
        ? { mode: Phaser.Scale.NONE }
        : { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
      render: { antialias: true, powerPreference: "high-performance", preserveDrawingBuffer: !!render },
      fps: { target: 60 },
      scene,
      banner: false,
      callbacks: render
        ? {
            // Sem relógio do navegador: o laço de animação nunca liga, quem avança é renderFrame()
            postBoot: (g) => {
              g.loop.start = () => {};
              state.bootTimings = { photosMs, readyMs: performance.now() - bootStart };
              state.ready = true;
            },
          }
        : undefined,
    });
    state.game = game;

    if (!render) {
      state.ready = true;
      return;
    }
    const dt = 1000 / render.fps;
    const quality = render.quality ?? 0.92;
    state.renderFrame = async () => {
      frame++;
      const t0 = performance.now();
      game.step(frame * dt, dt);
      const t1 = performance.now();
      const blob = await new Promise<Blob | null>((resolve) => game.canvas.toBlob(resolve, "image/jpeg", quality));
      if (!blob) throw new Error("falha ao capturar o quadro");
      const jpeg = await toBase64(blob);
      return { jpeg, finished: state.finished, stepMs: t1 - t0, encodeMs: performance.now() - t1 };
    };
    const pool = new FrameEncoderPool();
    console.info(`[arena] compressão de quadros em ${pool.size} workers`);
    state.renderFrames = async (count) => {
      const pending: { jpeg: Promise<string>; finished: boolean; stepMs: number }[] = [];
      const t0 = performance.now();
      for (let i = 0; i < count; i++) {
        frame++;
        const s = performance.now();
        game.step(frame * dt, dt);
        const stepMs = performance.now() - s;
        // Copia o quadro e manda comprimir num worker; o próximo step já pode desenhar
        pending.push({ jpeg: (await pool.encode(game.canvas, quality)).jpeg, finished: state.finished, stepMs });
      }
      const out: RenderFrame[] = [];
      for (const p of pending) out.push({ jpeg: await p.jpeg, finished: p.finished, stepMs: p.stepMs, encodeMs: 0 });
      const total = performance.now() - t0;
      const steps = pending.reduce((a, p) => a + p.stepMs, 0);
      for (const f of out) f.encodeMs = (total - steps) / count;
      return out;
    };
    state.renderAudio = async (seconds) => toBase64(new Blob([await sfx.renderRecording(seconds)]));
  };

  if (sfx.needsGesture) {
    const overlay = document.getElementById("start")!;
    overlay.style.display = "grid";
    overlay.addEventListener(
      "click",
      async () => {
        overlay.style.display = "none";
        await sfx.unlock();
        start();
      },
      { once: true },
    );
  } else {
    start();
  }
}

void boot();
