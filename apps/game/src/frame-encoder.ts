/**
 * Compressão dos quadros em paralelo (modo gravação de vídeo).
 * O quadro é copiado da tela como ImageBitmap (rápido, na GPU) e vai para um worker,
 * que comprime em JPEG e devolve em base64. Vários workers = vários quadros ao mesmo tempo.
 */
interface Pending {
  resolve: (jpeg: string) => void;
  reject: (err: Error) => void;
}

const WORKER_SOURCE = `
let canvas = null, ctx = null;
self.onmessage = async (e) => {
  const { id, bitmap, quality } = e.data;
  try {
    if (!canvas || canvas.width !== bitmap.width || canvas.height !== bitmap.height) {
      canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      ctx = canvas.getContext("2d", { alpha: false });
    }
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    const blob = await canvas.convertToBlob({ type: "image/jpeg", quality });
    const url = new FileReaderSync().readAsDataURL(blob);
    self.postMessage({ id, jpeg: url.slice(url.indexOf(",") + 1) });
  } catch (err) {
    self.postMessage({ id, error: String(err) });
  }
};
`;

export class FrameEncoderPool {
  private readonly workers: Worker[];
  private readonly pending = new Map<number, Pending>();
  private nextId = 0;

  constructor(size = Math.max(2, Math.min(8, (navigator.hardwareConcurrency || 4) - 1))) {
    const url = URL.createObjectURL(new Blob([WORKER_SOURCE], { type: "text/javascript" }));
    this.workers = Array.from({ length: size }, () => {
      const w = new Worker(url);
      w.onmessage = (e: MessageEvent<{ id: number; jpeg?: string; error?: string }>) => {
        const p = this.pending.get(e.data.id);
        if (!p) return;
        this.pending.delete(e.data.id);
        if (e.data.jpeg !== undefined) p.resolve(e.data.jpeg);
        else p.reject(new Error(e.data.error ?? "falha ao comprimir o quadro"));
      };
      return w;
    });
  }

  get size() {
    return this.workers.length;
  }

  /** Copia a tela agora e devolve a promessa do JPEG (a tela já pode ser redesenhada). */
  async encode(canvas: HTMLCanvasElement, quality: number): Promise<{ jpeg: Promise<string> }> {
    const bitmap = await createImageBitmap(canvas);
    const id = this.nextId++;
    const worker = this.workers[id % this.workers.length]!;
    // Embrulhado num objeto: um async que devolve Promise esperaria a compressão terminar
    const jpeg = new Promise<string>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      worker.postMessage({ id, bitmap, quality }, [bitmap]);
    });
    return { jpeg };
  }
}
