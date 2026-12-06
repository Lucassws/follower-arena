import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";

export const ffmpegPath = () => process.env.FFMPEG_PATH || "ffmpeg";
const ffmpegBin = ffmpegPath;

function run(args: string[]): ChildProcessWithoutNullStreams {
  return spawn(ffmpegBin(), ["-hide_banner", "-loglevel", "error", "-y", ...args], { windowsHide: true });
}

function waitExit(proc: ChildProcessWithoutNullStreams, label: string): Promise<void> {
  let stderr = "";
  proc.stderr.on("data", (d: Buffer) => (stderr = (stderr + d.toString()).slice(-4000)));
  return new Promise((resolve, reject) => {
    proc.on("error", (err) =>
      reject(new Error(`FFmpeg não encontrado (${err.message}). Instale o FFmpeg ou defina FFMPEG_PATH no .env`)),
    );
    proc.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`FFmpeg (${label}) falhou: ${stderr.trim()}`))));
  });
}

/**
 * Codificador de vídeo que recebe quadros JPEG um a um (H.264, yuv420p: toca em qualquer celular).
 */
export function startVideoEncoder(outFile: string, fps: number) {
  const proc = run([
    "-f", "image2pipe", "-framerate", String(fps), "-c:v", "mjpeg", "-i", "-",
    // Teto de 5 Mbit/s: 60 s ≈ 37 MB, abaixo do limite de upload do plano gratuito do Supabase (50 MB)
    // JPEG usa cores em faixa cheia; vídeo para celular usa a faixa padrão (tv)
    "-vf", "scale=in_range=full:out_range=tv,format=yuv420p",
    "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-maxrate", "5M", "-bufsize", "10M",
    "-profile:v", "high", "-color_range", "tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
    "-r", String(fps), outFile,
  ]);
  const done = waitExit(proc, "vídeo");
  done.catch(() => {}); // o erro é entregue em finish()
  return {
    async write(frame: Buffer) {
      if (!proc.stdin.write(frame)) await new Promise((resolve) => proc.stdin.once("drain", resolve));
    },
    async finish() {
      proc.stdin.end();
      await done;
    },
    kill() {
      proc.kill("SIGKILL");
    },
  };
}

/** Junta vídeo + áudio (AAC) num MP4 pronto para redes sociais (faststart). */
export async function muxAudio(videoFile: string, audioFile: string, outFile: string): Promise<void> {
  await waitExit(
    run([
      "-i", videoFile, "-i", audioFile,
      "-map", "0:v:0", "-map", "1:a:0",
      "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ar", "48000",
      "-shortest", "-movflags", "+faststart", outFile,
    ]),
    "áudio",
  );
}
