import type { Theme } from "@follower-arena/shared";

/**
 * Efeitos sonoros sintetizados (sem arquivos de áudio, sem licenças).
 * Cada som é uma função (contexto, saída, instante): funciona no AudioContext ao vivo
 * e também num OfflineAudioContext — a Fase 3 usa isso para montar o áudio do vídeo
 * a partir da linha do tempo de eventos da partida.
 */
export type SoundName =
  | "pop" | "spike" | "click" | "boing" | "whoosh" | "beep" | "go" | "stinger" | "fanfare" | "reveal" | "boom" | "heal" | "warp" | "alarm"
  // Natal
  | "bell" | "sleigh" | "ornament" | "twinkle" | "jingle" | "xmasFanfare" | "chimes" | "shatter"
  // Ano Novo
  | "toll" | "crackle" | "tick" | "clink" | "firework" | "auldFanfare";

/** freq: só para "bell" (nota da música). */
type Synth = (ctx: BaseAudioContext, out: AudioNode, t: number, intensity: number, freq?: number) => void;

/** No tema de Natal, cada som do jogo é trocado pela versão natalina. */
const CHRISTMAS: Partial<Record<SoundName, SoundName>> = {
  stinger: "sleigh",
  spike: "twinkle",
  boing: "ornament",
  heal: "jingle",
  fanfare: "xmasFanfare",
  reveal: "chimes",
  boom: "shatter",
};

/** No Ano Novo: badalada, faísca, relógio, brinde e fogos. */
const NEWYEAR: Partial<Record<SoundName, SoundName>> = {
  stinger: "toll",
  spike: "crackle",
  boing: "tick",
  heal: "clink",
  fanfare: "auldFanfare",
  reveal: "chimes",
  boom: "firework",
};

const SOUND_MAPS: Partial<Record<Theme, Partial<Record<SoundName, SoundName>>>> = { christmas: CHRISTMAS, newyear: NEWYEAR };

// Notas (Hz)
const C5 = 523.25, D5 = 587.33, E5 = 659.25, F5 = 698.46, G5 = 783.99, C4 = 261.63, G3 = 196.0, F3 = 174.61, D4 = 293.66, G4 = 392.0, A4 = 440.0, A5 = 880.0;

/**
 * Refrão de "Jingle Bells" (James Lord Pierpont, 1857 — domínio público).
 * [nota, duração em tempos]
 */
const JINGLE: [number, number][] = [
  [E5, 1], [E5, 1], [E5, 2],
  [E5, 1], [E5, 1], [E5, 2],
  [E5, 1], [G5, 1], [C5, 1.5], [D5, 0.5],
  [E5, 4],
  [F5, 1], [F5, 1], [F5, 1.5], [F5, 0.5],
  [F5, 1], [E5, 1], [E5, 1], [E5, 0.5], [E5, 0.5],
  [E5, 1], [D5, 1], [D5, 1], [E5, 1],
  [D5, 2], [G5, 2],
  [E5, 1], [E5, 1], [E5, 2],
  [E5, 1], [E5, 1], [E5, 2],
  [E5, 1], [G5, 1], [C5, 1.5], [D5, 0.5],
  [E5, 4],
  [F5, 1], [F5, 1], [F5, 1.5], [F5, 0.5],
  [F5, 1], [E5, 1], [E5, 1], [E5, 0.5], [E5, 0.5],
  [G5, 1], [G5, 1], [F5, 1], [D5, 1],
  [C5, 4],
];
/** Baixo: uma nota por compasso (4 tempos), acompanhando o refrão. */
const JINGLE_BASS = [C4, C4, C4, C4, F3, C4, D4, G3, C4, C4, C4, C4, F3, C4, G3, C4];

/**
 * "Auld Lang Syne" (melodia tradicional escocesa, século XVIII — domínio público), a música da virada.
 * Começa com um tempo de "anacruse" antes do primeiro compasso.
 */
const AULD: [number, number][] = [
  [G4, 1],
  [C5, 1.5], [C5, 0.5], [C5, 1], [E5, 1],
  [D5, 1.5], [C5, 0.5], [D5, 1], [E5, 1],
  [C5, 1.5], [C5, 0.5], [E5, 1], [G5, 1],
  [A5, 3], [A5, 1],
  [G5, 1.5], [E5, 0.5], [E5, 1], [C5, 1],
  [D5, 1.5], [C5, 0.5], [D5, 1], [E5, 1],
  [C5, 1.5], [A4, 0.5], [A4, 1], [G4, 1],
  [C5, 3], [A5, 1],
  [G5, 1.5], [E5, 0.5], [E5, 1], [C5, 1],
  [D5, 1.5], [C5, 0.5], [D5, 1], [A5, 1],
  [G5, 1.5], [E5, 0.5], [E5, 1], [G5, 1],
  [A5, 3], [A5, 1],
  [G5, 1.5], [E5, 0.5], [E5, 1], [C5, 1],
  [D5, 1.5], [C5, 0.5], [D5, 1], [E5, 1],
  [C5, 1.5], [A4, 0.5], [A4, 1], [G4, 1],
  [C5, 3],
];
const AULD_BASS = [C4, G3, C4, F3, C4, G3, F3, C4, C4, G3, C4, F3, C4, G3, F3, C4];

interface Song {
  melody: [number, number][];
  bass: number[];
  /** Segundos por tempo. */
  beat: number;
  /** Tempos antes do primeiro compasso. */
  pickup: number;
}
const SONGS: Partial<Record<Theme, Song>> = {
  christmas: { melody: JINGLE, bass: JINGLE_BASS, beat: 0.36, pickup: 0 },
  newyear: { melody: AULD, bass: AULD_BASS, beat: 0.4, pickup: 1 },
};

/** Notas da música de fundo entre start e end (segundos), em loop. */
function musicNotes(song: Song, start: number, end: number): { t: number; freq: number; k: number }[] {
  const out: { t: number; freq: number; k: number }[] = [];
  const BEAT = song.beat;
  const beats = song.melody.reduce((s, [, d]) => s + d, 0);
  for (let loop = start; loop < end; loop += beats * BEAT) {
    let beat = 0;
    for (const [f, d] of song.melody) {
      const t = loop + beat * BEAT;
      if (t >= end) return out;
      out.push({ t, freq: f, k: 1 });
      beat += d;
    }
    song.bass.forEach((f, bar) => {
      const t = loop + (song.pickup + bar * 4) * BEAT;
      if (t < end) out.push({ t, freq: f, k: 0.8 });
    });
  }
  return out;
}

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

/** Sino: tom puro + parcial inarmônico (som de sino/celesta), decaimento longo. */
function bellTone(ctx: BaseAudioContext, out: AudioNode, t: number, f: number, peak: number, dur = 0.9) {
  tone(ctx, out, t, "sine", f, f, dur, peak);
  tone(ctx, out, t, "sine", f * 2.76, f * 2.76, dur * 0.4, peak * 0.35);
  tone(ctx, out, t, "sine", f * 5.4, f * 5.4, dur * 0.15, peak * 0.15);
}

/** Guizos de trenó: chiados agudos bem curtinhos. */
function sleighBells(ctx: BaseAudioContext, out: AudioNode, t: number, count: number, gap: number, peak: number) {
  for (let i = 0; i < count; i++) {
    burst(ctx, out, t + i * gap, 7500, 3, 0.07, peak * (1 - (0.5 * i) / count));
    burst(ctx, out, t + i * gap + 0.012, 10500, 4, 0.05, peak * 0.6);
  }
}

export const SYNTHS: Record<SoundName, Synth> = {
  bell: (ctx, out, t, k, freq = 660) => bellTone(ctx, out, t, freq, 0.07 * k, freq < 400 ? 1.2 : 0.7),
  sleigh: (ctx, out, t, k) => {
    sleighBells(ctx, out, t, 8, 0.06, 0.3 * k);
    [C5, E5, G5].forEach((f, i) => bellTone(ctx, out, t + 0.1 + i * 0.08, f, 0.12 * k));
  },
  ornament: (ctx, out, t, k) => bellTone(ctx, out, t, 1568 + 400 * k, 0.1 * k, 0.35),
  twinkle: (ctx, out, t, k) => {
    [2093, 2637, 3136].forEach((f, i) => tone(ctx, out, t + i * 0.035, "sine", f, f, 0.18, 0.09 * k));
    burst(ctx, out, t, 9000, 2, 0.12, 0.12 * k);
  },
  jingle: (ctx, out, t, k) => {
    sleighBells(ctx, out, t, 5, 0.05, 0.28 * k);
    [G5, C5 * 2].forEach((f, i) => bellTone(ctx, out, t + i * 0.09, f, 0.14 * k, 0.6));
  },
  shatter: (ctx, out, t, k) => {
    // estouro + vidro quebrando (vários "tlins" agudos espalhados)
    tone(ctx, out, t, "sine", 150, 40, 0.5, 0.5 * k);
    burst(ctx, out, t, 900, 0.6, 0.35, 0.35 * k, 150);
    burst(ctx, out, t, 6000, 1.5, 0.25, 0.3 * k);
    [3520, 4186, 2794, 4699, 3136, 5274, 3951].forEach((f, i) =>
      tone(ctx, out, t + 0.02 + i * 0.028, "sine", f, f * 0.98, 0.25, 0.07 * k),
    );
  },
  chimes: (ctx, out, t, k) => {
    bellTone(ctx, out, t, G5, 0.16 * k);
    bellTone(ctx, out, t + 0.14, C5 * 2, 0.16 * k, 1.1);
  },
  xmasFanfare: (ctx, out, t, k) => {
    // "Jingle bells, jingle bells, jingle all the way!" mais rápido, com sinos e guizos
    const beat = 0.2;
    let b = 0;
    for (const [f, d] of JINGLE.slice(0, 11)) {
      bellTone(ctx, out, t + b * beat, f, 0.16 * k, d >= 4 ? 1.4 : 0.6);
      tone(ctx, out, t + b * beat, "triangle", f, f, Math.min(0.5, d * beat), 0.06 * k);
      b += d;
    }
    for (let i = 0; i < b; i += 1) sleighBells(ctx, out, t + i * beat, 2, 0.05, 0.14 * k);
  },
  toll: (ctx, out, t, k) => {
    // badalada do sino da meia-noite
    bellTone(ctx, out, t, G3, 0.34 * k, 2.2);
    bellTone(ctx, out, t, G4, 0.12 * k, 1.4);
  },
  crackle: (ctx, out, t, k) => {
    [0, 0.03, 0.05, 0.09, 0.12].forEach((d, i) => burst(ctx, out, t + d, 5200 + i * 900, 2.5, 0.03, 0.26 * k));
  },
  tick: (ctx, out, t, k) => {
    tone(ctx, out, t, "triangle", 2100, 1500, 0.03, 0.2 * k);
    tone(ctx, out, t + 0.09, "triangle", 1500, 1100, 0.03, 0.14 * k);
  },
  clink: (ctx, out, t, k) => {
    bellTone(ctx, out, t, 2349, 0.13 * k, 0.6);
    bellTone(ctx, out, t + 0.06, 3136, 0.11 * k, 0.8);
  },
  firework: (ctx, out, t, k) => {
    tone(ctx, out, t, "sine", 130, 36, 0.7, 0.6 * k);
    burst(ctx, out, t, 1100, 0.6, 0.5, 0.4 * k, 140);
    // chuva de faíscas depois do estouro
    for (let i = 0; i < 14; i++) burst(ctx, out, t + 0.22 + i * 0.045, 4200 + ((i * 1700) % 4000), 3, 0.035, 0.16 * k * (1 - i / 18));
  },
  auldFanfare: (ctx, out, t, k) => {
    const beat = 0.26;
    let b = 0;
    for (const [f, d] of AULD.slice(0, 14)) {
      bellTone(ctx, out, t + b * beat, f, 0.16 * k, d >= 3 ? 1.6 : 0.6);
      tone(ctx, out, t + b * beat, "triangle", f / 2, f / 2, Math.min(0.8, d * beat), 0.12 * k);
      b += d;
    }
    for (const d of [0.1, 1.3, 2.5, 3.6]) SYNTHS.firework(ctx, out, t + d, 0.35 * k);
  },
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
  freq?: number;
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
  private readonly song: Song | undefined;
  private musicStart: number | null = null;
  private musicTimer: ReturnType<typeof setInterval> | null = null;
  private musicGain: GainNode | null = null;

  constructor(
    private readonly enabled: boolean,
    private readonly volume: number,
    /** Tema: troca os sons e escolhe a música de fundo. */
    private readonly theme: Theme = "default",
  ) {
    this.song = SONGS[theme];
  }

  private now(): number | null {
    if (this.clock) return this.clock();
    if (!this.ctx || !this.master || this.ctx.state !== "running") return null;
    return this.ctx.currentTime;
  }

  /** Música de fundo (só nos temas): começa agora e vai em loop até stopMusic(). */
  startMusic() {
    const song = this.song;
    if (!song || !this.enabled || this.volume <= 0 || this.musicStart !== null) return;
    const now = this.now();
    if (now === null) return;
    this.musicStart = now + 0.3;
    if (this.clock) return; // gravação: as notas entram de uma vez no stopMusic()
    // Ao vivo: agenda as notas um pouco à frente, aos poucos
    const ctx = this.ctx!;
    this.musicGain = ctx.createGain();
    this.musicGain.connect(this.master!);
    let scheduled = this.musicStart;
    const tick = () => {
      const until = ctx.currentTime + 1.5;
      for (const n of musicNotes(song, this.musicStart!, until)) {
        if (n.t >= scheduled) SYNTHS.bell(ctx, this.musicGain!, n.t, n.k, n.freq);
      }
      scheduled = until;
    };
    tick();
    this.musicTimer = setInterval(tick, 500);
  }

  /** Para a música com um fade curto. */
  stopMusic() {
    if (this.musicStart === null) return;
    const now = this.now() ?? this.musicStart;
    if (this.clock) {
      for (const n of musicNotes(this.song!, this.musicStart, now)) this.events.push({ name: "bell", t: n.t, intensity: n.k, freq: n.freq });
    } else {
      if (this.musicTimer) clearInterval(this.musicTimer);
      this.musicGain?.gain.setTargetAtTime(0, now, 0.15);
    }
    this.musicStart = null;
    this.musicTimer = null;
  }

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
          SYNTHS[e.name](ctx, master, e.t + 0.005, e.intensity, e.freq);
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
    name = SOUND_MAPS[this.theme]?.[name] ?? name;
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
