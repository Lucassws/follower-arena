/**
 * Efeitos sonoros sintetizados (sem arquivos de áudio, sem licenças).
 * Cada som é uma função (contexto, saída, instante): funciona no AudioContext ao vivo
 * e também num OfflineAudioContext — a Fase 3 usa isso para montar o áudio do vídeo
 * a partir da linha do tempo de eventos da partida.
 */
export type SoundName = "pop" | "spike" | "click" | "boing" | "whoosh" | "beep" | "go" | "stinger" | "fanfare" | "reveal" | "boom" | "heal" | "warp" | "alarm";

type Synth = (ctx: BaseAudioContext, out: AudioNode, t: number, intensity: number) => void;

let noise: AudioBuffer | null = null;
function noiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  if (noise && noise.sampleRate === ctx.sampleRate) return noise;
  const len = Math.floor(ctx.sampleRate * 0.5);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  let seed = 12345;
  for (let i = 0; i < len; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0; // determinístico
    data[i] = (seed / 4294967296) * 2 - 1;
  }
  noise = buf;
  return buf;
}

function env(ctx: BaseAudioContext, out: AudioNode, t: number, peak: number, attack: number, decay: number): GainNode {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  g.connect(out);
  return g;
}

function tone(ctx: BaseAudioContext, out: AudioNode, t: number, type: OscillatorType, f0: number, f1: number, dur: number, peak: number) {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  o.connect(env(ctx, out, t, peak, 0.005, dur));
  o.start(t);
  o.stop(t + dur + 0.05);
}

function burst(ctx: BaseAudioContext, out: AudioNode, t: number, freq: number, q: number, dur: number, peak: number, sweepTo?: number) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx);
  const f = ctx.createBiquadFilter();
  f.type = "bandpass";
  f.Q.value = q;
  f.frequency.setValueAtTime(freq, t);
  if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
  src.connect(f);
  f.connect(env(ctx, out, t, peak, 0.004, dur));
  src.start(t);
  src.stop(t + dur + 0.05);
}

export const SYNTHS: Record<SoundName, Synth> = {
  pop: (ctx, out, t, k) => {
    tone(ctx, out, t, "sine", 700 + 300 * k, 140, 0.12, 0.35 * k);
    burst(ctx, out, t, 2400, 1.2, 0.05, 0.18 * k);
  },
  spike: (ctx, out, t, k) => {
    tone(ctx, out, t, "square", 1200, 300, 0.08, 0.12 * k);
    burst(ctx, out, t, 3500, 2, 0.09, 0.25 * k);
  },
  click: (ctx, out, t, k) => tone(ctx, out, t, "triangle", 1600 + 900 * k, 900, 0.035, 0.08 * k),
  boing: (ctx, out, t, k) => tone(ctx, out, t, "sine", 180, 520, 0.18, 0.25 * k),
  whoosh: (ctx, out, t, k) => burst(ctx, out, t, 1800, 0.8, 0.35, 0.22 * k, 250),
  beep: (ctx, out, t, k) => tone(ctx, out, t, "square", 660, 660, 0.14, 0.15 * k),
  go: (ctx, out, t, k) => {
    tone(ctx, out, t, "sawtooth", 440, 880, 0.35, 0.18 * k);
    tone(ctx, out, t, "square", 880, 1320, 0.35, 0.1 * k);
  },
  stinger: (ctx, out, t, k) => {
    [392, 494, 587].forEach((f, i) => tone(ctx, out, t + i * 0.09, "sawtooth", f, f, 0.5, 0.12 * k));
  },
  reveal: (ctx, out, t, k) => {
    tone(ctx, out, t, "triangle", 523, 523, 0.25, 0.25 * k);
    tone(ctx, out, t + 0.12, "triangle", 784, 784, 0.4, 0.25 * k);
  },
  boom: (ctx, out, t, k) => {
    tone(ctx, out, t, "sine", 160, 38, 0.6, 0.6 * k);
    burst(ctx, out, t, 900, 0.6, 0.5, 0.45 * k, 120);
  },
  heal: (ctx, out, t, k) => {
    [660, 880, 1175].forEach((f, i) => tone(ctx, out, t + i * 0.07, "sine", f, f * 1.02, 0.22, 0.18 * k));
  },
  warp: (ctx, out, t, k) => {
    tone(ctx, out, t, "sawtooth", 420, 60, 1.1, 0.12 * k);
    burst(ctx, out, t, 600, 1.5, 1.0, 0.12 * k, 90);
  },
  alarm: (ctx, out, t, k) => {
    [0, 0.28].forEach((d) => tone(ctx, out, t + d, "square", 880, 620, 0.22, 0.12 * k));
  },
  fanfare: (ctx, out, t, k) => {
    const notes = [523, 659, 784, 1047, 784, 1047];
    notes.forEach((f, i) => tone(ctx, out, t + i * 0.13, "square", f, f, i === notes.length - 1 ? 0.9 : 0.16, 0.13 * k));
    notes.forEach((f, i) => tone(ctx, out, t + i * 0.13, "triangle", f / 2, f / 2, 0.2, 0.15 * k));
  },
};

interface SoundEvent {
  name: SoundName;
  t: number;
  intensity: number;
}

/**
 * Tocador com volume configurável e limite de sons simultâneos.
 * Ao vivo toca no AudioContext. No modo gravação (vídeo) só anota os eventos com o tempo
 * do quadro e, no fim, renderiza tudo de uma vez num OfflineAudioContext.
 */
export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private windowStart = 0;
  private windowCount = 0;
  private clock: (() => number) | null = null;
  private readonly events: SoundEvent[] = [];

  constructor(
    private readonly enabled: boolean,
    private readonly volume: number,
  ) {}

  /** Ativa o modo gravação: `clock` devolve o tempo do vídeo em segundos. */
  record(clock: () => number) {
    this.clock = clock;
  }

  /** Renderiza a trilha gravada e devolve um WAV estéreo 16 bits. */
  async renderRecording(seconds: number, sampleRate = 48000): Promise<ArrayBuffer> {
    const length = Math.max(1, Math.ceil(seconds * sampleRate));
    const ctx = new OfflineAudioContext(2, length, sampleRate);
    if (this.enabled && this.volume > 0) {
      const comp = ctx.createDynamicsCompressor();
      comp.connect(ctx.destination);
      const master = ctx.createGain();
      master.gain.value = this.volume;
      master.connect(comp);
      // Cria os sons aos poucos (1 s à frente do ponto renderizado). Criar milhares de nós de uma
      // vez deixa a renderização lenta: todos entram no grafo desde o início.
      const events = this.events.filter((e) => e.t < seconds).sort((a, b) => a.t - b.t);
      let next = 0;
      const scheduleUntil = (end: number) => {
        while (next < events.length && events[next]!.t < end) {
          const e = events[next++]!;
          SYNTHS[e.name](ctx, master, e.t + 0.005, e.intensity);
        }
      };
      scheduleUntil(2);
      for (let s = 1; s + 1 < seconds + 1; s++) {
        void ctx.suspend(s).then(() => {
          scheduleUntil(s + 2);
          void ctx.resume();
        });
      }
    }
    return encodeWav(await ctx.startRendering());
  }

  /** Navegadores só liberam áudio após um toque/clique. */
  async unlock(): Promise<boolean> {
    if (!this.enabled || this.volume <= 0) return false;
    this.ctx ??= new AudioContext();
    if (this.ctx.state !== "running") await this.ctx.resume().catch(() => {});
    if (!this.master) {
      const comp = this.ctx.createDynamicsCompressor();
      comp.connect(this.ctx.destination);
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(comp);
    }
    return this.ctx.state === "running";
  }

  get needsGesture(): boolean {
    return !this.clock && this.enabled && this.volume > 0 && (!this.ctx || this.ctx.state !== "running");
  }

  play(name: SoundName, intensity = 1) {
    if (!this.enabled || this.volume <= 0) return;
    const ctx = this.ctx;
    if (!this.clock && (!ctx || !this.master || ctx.state !== "running")) return;
    const now = this.clock ? this.clock() : ctx!.currentTime;
    if (now - this.windowStart > 0.06) {
      this.windowStart = now;
      this.windowCount = 0;
    }
    const important = name !== "click" && name !== "pop" && name !== "whoosh";
    if (!important && ++this.windowCount > 4) return; // evita "barulho branco" com milhares de eventos
    const k = Math.min(1.5, Math.max(0.1, intensity));
    if (this.clock) this.events.push({ name, t: now, intensity: k });
    else SYNTHS[name](ctx!, this.master!, now + 0.005, k);
  }
}

function encodeWav(buffer: AudioBuffer): ArrayBuffer {
  const channels = buffer.numberOfChannels;
  const frames = buffer.length;
  const bytes = frames * channels * 2;
  const out = new DataView(new ArrayBuffer(44 + bytes));
  const ascii = (offset: number, s: string) => [...s].forEach((c, i) => out.setUint8(offset + i, c.charCodeAt(0)));
  ascii(0, "RIFF");
  out.setUint32(4, 36 + bytes, true);
  ascii(8, "WAVE");
  ascii(12, "fmt ");
  out.setUint32(16, 16, true);
  out.setUint16(20, 1, true); // PCM
  out.setUint16(22, channels, true);
  out.setUint32(24, buffer.sampleRate, true);
  out.setUint32(28, buffer.sampleRate * channels * 2, true);
  out.setUint16(32, channels * 2, true);
  out.setUint16(34, 16, true);
  ascii(36, "data");
  out.setUint32(40, bytes, true);
  const data = Array.from({ length: channels }, (_, c) => buffer.getChannelData(c));
  let offset = 44;
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < channels; c++) {
      const s = Math.max(-1, Math.min(1, data[c]![i]!));
      out.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      offset += 2;
    }
  }
  return out.buffer;
}
