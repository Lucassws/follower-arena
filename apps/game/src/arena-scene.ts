import {
  ArenaSimulation,
  PHOTO_LIMIT,
  TICK_RATE,
  WORLD,
  type ArenaEventKind,
  type Elimination,
  type EventNotice,
  type Impact,
  type MatchOutcome,
} from "@follower-arena/game-engine";
import { renderTemplate } from "@follower-arena/shared";
import Phaser from "phaser";
import { ATLAS_KEY, avatarColor, buildAvatarAtlas, hiResAvatar } from "./avatars";
import type { GameOptions } from "./options";
import { showPodium } from "./podium";
import type { Sfx } from "./sounds";
import { COLORS, FONT, hpColor, nf } from "./theme";

type Phase = "intro" | "battle" | "finale" | "podium" | "done";

const STEP_MS = 1000 / TICK_RATE;
const MAX_STEPS_PER_FRAME = 4;
const HIRES_THRESHOLD = 12; // troca para avatares em alta quando restam até 12
const MAX_FX_PER_FRAME = 24;
const MAX_FLYING = 80;
/** O anel de vida aparece quando as bolinhas já são grandes o bastante para ver. */
const RING_MAX_ALIVE = 600;
const RING_MIN_RADIUS = 5;
/** Área da "poeira" (multidão): um quadrado em volta da arena. */
const DUST_SIZE = 1080;
const DUST_X = WORLD.centerX - DUST_SIZE / 2;
const DUST_Y = WORLD.centerY - DUST_SIZE / 2;

const BANNERS: Record<ArenaEventKind, { text: string; color: string; size: number; sound: Parameters<Sfx["play"]>[0] }> = {
  bomb: { text: "BOMBA!", color: "#f87171", size: 96, sound: "beep" },
  blackhole: { text: "BURACO NEGRO!", color: "#c4b5fd", size: 88, sound: "warp" },
  heart: { text: "VIDA EXTRA!", color: "#f9a8d4", size: 92, sound: "reveal" },
  spinner: { text: "NOVA RODA!", color: "#a78bfa", size: 92, sound: "boing" },
  shrink: { text: "A ARENA ESTÁ FECHANDO!", color: "#fca5a5", size: 68, sound: "alarm" },
};

/** Ângulo entre a e b (fração t), pelo caminho mais curto. */
const lerpAngle = (a: number, b: number, t: number) => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  else if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
};

export interface ArenaSceneEvents {
  onFinished?: (outcome: MatchOutcome) => void;
}

export class ArenaScene extends Phaser.Scene {
  private sim!: ArenaSimulation;
  /** Bolinhas com foto (por slot). Com multidão, só existem depois que a arena esvazia. */
  private sprites: (Phaser.GameObjects.Sprite | undefined)[] = [];
  private spritesReady = false;
  private hiRes = new Set<number>();
  private colors: number[] = [];

  // Poeira: cada bolinha vira 1 a 3 pixels desenhados direto numa textura
  private dustTex?: Phaser.Textures.CanvasTexture;
  private dustImage?: Phaser.GameObjects.Image;
  private dustData?: ImageData;
  private dustU32?: Uint32Array;
  private dustColors?: Uint32Array;

  private wall!: Phaser.GameObjects.Graphics;
  private obstaclesGfx!: Phaser.GameObjects.Graphics;
  private eventsGfx!: Phaser.GameObjects.Graphics;
  private ringsGfx!: Phaser.GameObjects.Graphics;
  private finalistsGfx!: Phaser.GameObjects.Graphics;
  private burst!: Phaser.GameObjects.Particles.ParticleEmitter;
  private sparks!: Phaser.GameObjects.Particles.ParticleEmitter;

  private aliveText!: Phaser.GameObjects.Text;
  private aliveLabel!: Phaser.GameObjects.Text;
  private elimText!: Phaser.GameObjects.Text;
  private banner!: Phaser.GameObjects.Text;

  private phase: Phase = "intro";
  private acc = 0;
  private timeScale = 1;
  // Interpolação: a física anda em passos de 1/60 s; o desenho fica entre o passo anterior e o atual.
  // Sem isso, em câmera lenta (e em vídeo a 30 q/s) as bolinhas andavam aos trancos (1, 2, 1, 0 passos).
  private px!: Float64Array;
  private py!: Float64Array;
  private prevGap = 0;
  private prevAngles: number[] = [];
  private prevArena: number = WORLD.arenaRadius;
  private alpha = 1;
  private flying = 0;
  private bumperFlash = new Map<number, number>();

  constructor(
    private readonly opts: GameOptions,
    private readonly photos: Map<number, HTMLImageElement>,
    private readonly sfx: Sfx,
    private readonly hooks: ArenaSceneEvents = {},
  ) {
    super("arena");
  }

  // ---------------------------------------------------------------------------
  // Montagem
  // ---------------------------------------------------------------------------

  create() {
    const o = this.opts;
    this.sim = new ArenaSimulation(o.participants, {
      seed: o.seed,
      speed: o.speed,
      obstacleCount: o.obstacleCount,
      battleSeconds: o.battleSeconds,
    });

    this.px = Float64Array.from(this.sim.x);
    this.py = Float64Array.from(this.sim.y);
    this.savePrevious();

    this.makeTextures();
    this.drawBackground();

    // Anônimos (multidão que não chega à fase com fotos): cor pelo slot
    this.colors = o.participants.map((p, i) =>
      p.username ? avatarColor(p) : Phaser.Display.Color.HSLToColor(((i * 137.508) % 360) / 360, 0.75, 0.6).color,
    );
    this.sprites = new Array(this.sim.n);
    if (this.sim.n <= PHOTO_LIMIT) this.makeSprites(this.sim.aliveSlots());
    else this.createDust();

    this.obstaclesGfx = this.add.graphics().setDepth(5);
    this.eventsGfx = this.add.graphics().setDepth(6);
    this.finalistsGfx = this.add.graphics().setDepth(9);
    this.ringsGfx = this.add.graphics().setDepth(11);
    this.wall = this.add.graphics().setDepth(20);

    this.burst = this.add
      .particles(0, 0, "spark", {
        speed: { min: 80, max: 420 },
        lifespan: { min: 250, max: 650 },
        scale: { start: 0.9, end: 0 },
        alpha: { start: 1, end: 0 },
        blendMode: Phaser.BlendModes.ADD,
        emitting: false,
      })
      .setDepth(30);
    this.sparks = this.add
      .particles(0, 0, "spark", {
        speed: { min: 40, max: 180 },
        lifespan: 220,
        scale: { start: 0.45, end: 0 },
        tint: 0xc4b5fd,
        blendMode: Phaser.BlendModes.ADD,
        emitting: false,
      })
      .setDepth(30);

    this.createHud();
    this.drawWall();
    this.drawObstacles();
    this.startIntro();
  }

  private makeTextures() {
    if (!this.textures.exists("spark")) {
      const g = this.make.graphics({}, false);
      for (let r = 12; r > 0; r -= 2) g.fillStyle(0xffffff, 0.12 + (12 - r) * 0.07).fillCircle(12, 12, r);
      g.generateTexture("spark", 24, 24);
      g.destroy();
    }
    if (!this.textures.exists("confetti")) {
      const g = this.make.graphics({}, false);
      g.fillStyle(0xffffff, 1).fillRect(0, 0, 14, 22);
      g.generateTexture("confetti", 14, 22);
      g.destroy();
    }
  }

  private drawBackground() {
    const { width: W, height: H, centerX: cx, centerY: cy, arenaRadius: R } = WORLD;
    const bg = this.textures.createCanvas("bg", W, H)!;
    const ctx = bg.getContext();
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#120a2e");
    g.addColorStop(0.5, "#07071a");
    g.addColorStop(1, "#0a1330");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    for (const [x, y, rad, color] of [
      [100, 150, 700, "rgba(139,92,246,0.22)"],
      [1000, 1900, 800, "rgba(236,72,153,0.16)"],
    ] as const) {
      const rg = ctx.createRadialGradient(x, y, 0, x, y, rad);
      rg.addColorStop(0, color);
      rg.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = rg;
      ctx.fillRect(0, 0, W, H);
    }
    // Piso da arena
    const floor = ctx.createRadialGradient(cx, cy, R * 0.1, cx, cy, R);
    floor.addColorStop(0, "#1b1640");
    floor.addColorStop(1, "#0d0b24");
    ctx.fillStyle = floor;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(196,181,253,0.07)";
    ctx.lineWidth = 2;
    for (let k = 1; k <= 4; k++) {
      ctx.beginPath();
      ctx.arc(cx, cy, (R * k) / 5, 0, Math.PI * 2);
      ctx.stroke();
    }
    bg.refresh();
    this.add.image(0, 0, "bg").setOrigin(0).setDepth(0);
  }

  /** Multidão: textura onde cada bolinha é um pontinho colorido. */
  private createDust() {
    const tex = this.textures.createCanvas("dust", DUST_SIZE, DUST_SIZE)!;
    this.dustTex = tex;
    this.dustData = tex.getContext().createImageData(DUST_SIZE, DUST_SIZE);
    this.dustU32 = new Uint32Array(this.dustData.data.buffer);
    this.dustColors = new Uint32Array(this.sim.n);
    for (let i = 0; i < this.sim.n; i++) {
      const c = this.colors[i]!;
      // ImageData é RGBA na memória = ABGR num Uint32 (little-endian)
      this.dustColors[i] = (0xff << 24) | ((c & 0xff) << 16) | (c & 0xff00) | ((c >> 16) & 0xff);
    }
    this.dustImage = this.add.image(DUST_X, DUST_Y, "dust").setOrigin(0).setDepth(10);
  }

  /** Cria as bolinhas com foto (todas no início, ou as sobreviventes quando a multidão diminui). */
  private makeSprites(slots: readonly number[]) {
    const atlas = buildAvatarAtlas(this, this.opts.participants, this.photos, slots);
    for (const i of slots) {
      const s = this.add.sprite(this.drawX(i), this.drawY(i), ATLAS_KEY, atlas.frame(i)).setDepth(10);
      s.setDisplaySize(this.sim.r[i]! * 2, this.sim.r[i]! * 2);
      this.sprites[i] = s;
    }
    this.spritesReady = true;
    if (this.dustImage) {
      // Transição suave: a poeira some enquanto as fotos aparecem
      const dust = this.dustImage;
      this.tweens.add({ targets: dust, alpha: 0, duration: 400, onComplete: () => dust.destroy() });
      for (const i of slots) this.sprites[i]!.setAlpha(0);
      this.tweens.add({ targets: slots.map((i) => this.sprites[i]!), alpha: 1, duration: 400 });
      this.dustImage = undefined;
    }
  }

  private createHud() {
    const W = WORLD.width;
    const o = this.opts;
    this.add
      .text(W / 2, 96, `FOLLOWER ARENA · ${o.platformLabel.toUpperCase()}`, {
        fontFamily: FONT,
        fontSize: "34px",
        fontStyle: "800",
        color: "#c4b5fd",
      })
      .setOrigin(0.5)
      .setLetterSpacing(6)
      .setDepth(50);
    this.aliveText = this.add
      .text(W / 2, 236, nf.format(this.sim.aliveCount), {
        fontFamily: FONT,
        fontSize: "168px",
        fontStyle: "900",
        color: "#ffffff",
        stroke: "#6d28d9",
        strokeThickness: 12,
      })
      .setOrigin(0.5)
      .setDepth(50);
    this.aliveLabel = this.add
      .text(W / 2, 352, "NA ARENA", { fontFamily: FONT, fontSize: "40px", fontStyle: "800", color: "#ffffff" })
      .setOrigin(0.5)
      .setLetterSpacing(8)
      .setDepth(50);
    this.elimText = this.add
      .text(W / 2, 420, "0 eliminados", { fontFamily: FONT, fontSize: "34px", fontStyle: "700", color: "#fca5a5" })
      .setOrigin(0.5)
      .setDepth(50);
    this.banner = this.add
      .text(W / 2, 1680, "", {
        fontFamily: FONT,
        fontSize: "92px",
        fontStyle: "900",
        color: "#ffffff",
        stroke: "#0b0820",
        strokeThickness: 14,
        align: "center",
      })
      .setOrigin(0.5)
      .setDepth(55)
      .setAlpha(0);
  }

  // ---------------------------------------------------------------------------
  // Fases
  // ---------------------------------------------------------------------------

  private startIntro() {
    const W = WORLD.width;
    const text = renderTemplate(this.opts.introText, {
      participantes: nf.format(this.sim.n),
      palavra: this.opts.keyword,
    });
    const dim = this.add.rectangle(W / 2, WORLD.height / 2, W, WORLD.height, 0x05050d, 0.55).setDepth(80);
    const title = this.add
      .text(W / 2, 760, text, {
        fontFamily: FONT,
        fontSize: "92px",
        fontStyle: "900",
        color: "#ffffff",
        align: "center",
        stroke: "#4c1d95",
        strokeThickness: 16,
        wordWrap: { width: W - 120 },
        lineSpacing: 6,
      })
      .setOrigin(0.5)
      .setDepth(81)
      .setScale(0.4)
      .setAlpha(0);
    this.tweens.add({ targets: title, scale: 1, alpha: 1, duration: 600, ease: "Back.easeOut" });
    this.sfx.play("stinger");

    const count = this.add
      .text(WORLD.centerX, WORLD.centerY + 80, "", {
        fontFamily: FONT,
        fontSize: "260px",
        fontStyle: "900",
        color: "#ffffff",
        stroke: "#6d28d9",
        strokeThickness: 18,
      })
      .setOrigin(0.5)
      .setDepth(82);

    const steps = ["3", "2", "1", "VALENDO!"];
    steps.forEach((label, k) => {
      this.time.delayedCall(1800 + k * 650, () => {
        count.setText(label).setFontSize(k === 3 ? 150 : 260).setScale(1.6).setAlpha(1);
        this.tweens.add({ targets: count, scale: 1, duration: 300, ease: "Back.easeOut" });
        this.sfx.play(k === 3 ? "go" : "beep");
        if (k === 3) {
          this.tweens.add({ targets: [title, dim], alpha: 0, duration: 400 });
          this.tweens.add({ targets: count, alpha: 0, scale: 1.4, duration: 500, delay: 250 });
          this.phase = this.sim.aliveCount <= 3 ? "finale" : "battle";
        }
      });
    });
  }

  private enterFinale() {
    this.phase = "finale";
    const W = WORLD.width;
    this.sfx.play("stinger", 1.2);
    this.cameras.main.flash(250, 139, 92, 246);
    const banner = this.add
      .text(W / 2, WORLD.centerY - 40, "TOP 3!", {
        fontFamily: FONT,
        fontSize: "200px",
        fontStyle: "900",
        color: "#facc15",
        stroke: "#000000",
        strokeThickness: 20,
      })
      .setOrigin(0.5)
      .setDepth(60)
      .setScale(0.3);
    this.tweens.add({ targets: banner, scale: 1, duration: 450, ease: "Back.easeOut" });
    this.tweens.add({ targets: banner, alpha: 0, duration: 500, delay: 1300, onComplete: () => banner.destroy() });
    // câmera lenta por um instante
    this.timeScale = 0.35;
    this.time.delayedCall(1600, () => (this.timeScale = 0.8));
    this.aliveLabel.setText("FINALISTAS");
  }

  private finish() {
    this.phase = "podium";
    const outcome = this.sim.outcome();
    const winnerSlot = outcome.standings[0]!.slot;
    const sprite = this.sprites[winnerSlot];
    this.sfx.play("pop", 1.3);
    this.cameras.main.flash(300, 250, 204, 21);
    this.aliveText.setText("1");
    this.aliveLabel.setText("CAMPEÃO");
    if (sprite) this.tweens.add({ targets: sprite, scale: sprite.scale * 1.4, duration: 600, yoyo: true, ease: "Sine.easeInOut" });

    this.time.delayedCall(1500, () => {
      // Limpa a arena por trás do pódio
      this.tweens.add({ targets: [this.elimText, this.banner], alpha: 0, duration: 400 });
      const entries = outcome.standings.slice(0, 3).map((s) => ({
        participant: this.opts.participants[s.slot]!,
        texture: hiResAvatar(this, this.opts.participants[s.slot]!, s.slot, this.photos.get(s.slot)),
      }));
      showPodium(
        this,
        entries,
        {
          champion: this.opts.championText,
          outro: renderTemplate(this.opts.outroText, { palavra: this.opts.keyword, participantes: nf.format(this.sim.n) }),
          handle: this.opts.handle,
        },
        this.sfx,
        () => {
          this.phase = "done";
          this.hooks.onFinished?.(outcome);
        },
      );
    });
  }

  // ---------------------------------------------------------------------------
  // Loop
  // ---------------------------------------------------------------------------

  override update(_time: number, delta: number) {
    if (this.phase === "battle" || this.phase === "finale") {
      this.acc += Math.min(delta, 100) * this.timeScale;
      let steps = 0;
      while (this.acc >= STEP_MS && steps < MAX_STEPS_PER_FRAME && !this.sim.finished) {
        this.acc -= STEP_MS;
        steps++;
        this.savePrevious();
        const res = this.sim.step();
        this.handleEliminations(res.eliminations);
        this.handleImpacts(res.impacts);
        this.handleEvents(res.events);
        if (res.reachedFinalThree && this.sim.aliveCount > 1) this.enterFinale();
      }
      if (steps === MAX_STEPS_PER_FRAME) this.acc = 0; // não acumula atraso se a máquina engasgar
      if (!this.spritesReady && this.sim.aliveCount <= PHOTO_LIMIT) this.makeSprites(this.sim.aliveSlots());
      if (this.sim.finished && (this.phase === "battle" || this.phase === "finale")) this.finish();
    }
    this.alpha = (this.phase === "battle" || this.phase === "finale") && !this.sim.finished ? Math.min(1, this.acc / STEP_MS) : 1;
    if (this.spritesReady) this.syncSprites();
    else this.drawDust();
    this.drawWall();
    this.drawObstacles();
    this.drawEvents();
    this.drawRings();
    this.drawFinalists();
  }

  private savePrevious() {
    this.px.set(this.sim.x);
    this.py.set(this.sim.y);
    this.prevGap = this.sim.gapAngle;
    this.prevAngles = this.sim.obstacles.map((o) => o.angle);
    this.prevArena = this.sim.arenaRadius;
  }

  /** Posição desenhada da bolinha i (entre o passo anterior e o atual). */
  private drawX(i: number) {
    return this.px[i]! + (this.sim.x[i]! - this.px[i]!) * this.alpha;
  }

  private drawY(i: number) {
    return this.py[i]! + (this.sim.y[i]! - this.py[i]!) * this.alpha;
  }

  private drawDust() {
    const u32 = this.dustU32!;
    const colors = this.dustColors!;
    u32.fill(0);
    const live = this.sim.liveView();
    for (let k = 0; k < live.length; k++) {
      const i = live[k]!;
      const x = Math.round(this.drawX(i)) - DUST_X;
      const y = Math.round(this.drawY(i)) - DUST_Y;
      const r = this.sim.r[i]!;
      const size = r >= 2.5 ? 3 : r >= 1.5 ? 2 : 1;
      if (x < 0 || y < 0 || x + size > DUST_SIZE || y + size > DUST_SIZE) continue;
      const c = colors[i]!;
      for (let dy = 0; dy < size; dy++) {
        const row = (y + dy) * DUST_SIZE + x;
        for (let dx = 0; dx < size; dx++) u32[row + dx] = c;
      }
    }
    this.dustTex!.getContext().putImageData(this.dustData!, 0, 0);
    this.dustTex!.refresh();
  }

  private syncSprites() {
    const sim = this.sim;
    const live = sim.liveView();
    for (let k = 0; k < live.length; k++) {
      const i = live[k]!;
      const s = this.sprites[i];
      if (!s) continue;
      s.setPosition(this.drawX(i), this.drawY(i));
      const d = sim.r[i]! * 2;
      if (Math.abs(s.displayWidth - d) > 0.25) s.setDisplaySize(d, d);
    }

    if (sim.aliveCount <= HIRES_THRESHOLD) {
      for (const i of sim.aliveSlots()) {
        const s = this.sprites[i];
        if (!s || this.hiRes.has(i)) continue;
        this.hiRes.add(i);
        const d = s.displayWidth;
        s.setTexture(hiResAvatar(this, this.opts.participants[i]!, i, this.photos.get(i)));
        s.setDisplaySize(d, d);
      }
    }
  }

  /** Espessura do anel de vida para uma bolinha de raio r. */
  private ringWidth(r: number) {
    return Math.max(2.5, Math.min(12, r * 0.16));
  }

  /** Anel de vida em volta da foto: esvazia (e fica amarelo, depois vermelho) a cada golpe. */
  private drawRings() {
    const g = this.ringsGfx.clear();
    if (!this.spritesReady || this.phase === "podium" || this.phase === "done" || this.sim.aliveCount > RING_MAX_ALIVE) return;
    const live = this.sim.liveView();
    const start = -Math.PI / 2;
    for (let k = 0; k < live.length; k++) {
      const i = live[k]!;
      const r = this.sim.r[i]!;
      if (r < RING_MIN_RADIUS) continue;
      const w = this.ringWidth(r);
      const rr = r + w / 2;
      const x = this.drawX(i);
      const y = this.drawY(i);
      const hp = Math.max(0, Math.min(100, this.sim.hp[i]!));
      g.lineStyle(w, 0x000000, 0.55).strokeCircle(x, y, rr);
      if (hp > 0) g.lineStyle(w, hpColor(hp), 1).beginPath().arc(x, y, rr, start, start + (hp / 100) * Math.PI * 2).strokePath();
    }
  }

  private drawWall() {
    const { centerX: cx, centerY: cy, arenaRadius: R0 } = WORLD;
    const R = this.prevArena + (this.sim.arenaRadius - this.prevArena) * this.alpha;
    const g = this.wall.clear();

    // Arena fechando: a parte de fora escurece
    if (R < R0 - 0.5) {
      const band = R0 - R + 14;
      g.lineStyle(band, 0x05050d, 0.78).strokeCircle(cx, cy, R + band / 2);
      g.lineStyle(3, COLORS.danger, 0.35).strokeCircle(cx, cy, R0 + 4);
    }

    const half = this.sim.gapWidth / 2;
    const gap = lerpAngle(this.prevGap, this.sim.gapAngle, this.alpha);
    const start = gap + half;
    const end = gap - half + Math.PI * 2;
    const danger = Math.min(1, Math.max(0, this.sim.pressure));

    g.lineStyle(34, COLORS.violet, 0.12).beginPath().arc(cx, cy, R + 10, start, end).strokePath();
    g.lineStyle(14, COLORS.violet, 0.9).beginPath().arc(cx, cy, R + 7, start, end).strokePath();
    g.lineStyle(4, 0xe9d5ff, 1).beginPath().arc(cx, cy, R + 4, start, end).strokePath();

    // Abertura (perigo)
    g.lineStyle(6, COLORS.danger, 0.25 + 0.35 * danger).beginPath().arc(cx, cy, R + 7, start - half * 2, start).strokePath();
    for (const a of [start, end]) {
      g.fillStyle(COLORS.danger, 1).fillCircle(cx + Math.cos(a) * (R + 7), cy + Math.sin(a) * (R + 7), 13);
      g.fillStyle(0xffffff, 0.9).fillCircle(cx + Math.cos(a) * (R + 7), cy + Math.sin(a) * (R + 7), 5);
    }
  }

  private drawObstacles() {
    const g = this.obstaclesGfx.clear();
    const now = this.time.now;
    this.sim.obstacles.forEach((o, idx) => {
      if (o.kind === "bumper") {
        const flash = Math.max(0, 1 - (now - (this.bumperFlash.get(idx) ?? -1e9)) / 220);
        const r = o.radius * (1 + 0.18 * flash);
        g.fillStyle(COLORS.blue, 0.18 + 0.3 * flash).fillCircle(o.x, o.y, r + 16);
        g.fillStyle(0x1e3a8a, 1).fillCircle(o.x, o.y, r);
        g.lineStyle(6, 0x60a5fa, 1).strokeCircle(o.x, o.y, r - 3);
        g.fillStyle(0xbfdbfe, 0.9).fillCircle(o.x, o.y, r * 0.35);
      } else if (o.kind === "spike") {
        const pts: Phaser.Types.Math.Vector2Like[] = [];
        for (let k = 0; k < 16; k++) {
          const rad = k % 2 === 0 ? o.radius + 14 : o.radius * 0.6;
          const a = (k / 16) * Math.PI * 2 + now * 0.002;
          pts.push({ x: o.x + Math.cos(a) * rad, y: o.y + Math.sin(a) * rad });
        }
        g.fillStyle(0xdc2626, 1).fillPoints(pts, true);
        g.fillStyle(0xfecaca, 1).fillCircle(o.x, o.y, o.radius * 0.35);
      } else {
        if (o.halfLength < 1) return;
        const angle = lerpAngle(this.prevAngles[idx] ?? o.angle, o.angle, this.alpha);
        const dx = Math.cos(angle) * o.halfLength;
        const dy = Math.sin(angle) * o.halfLength;
        g.lineStyle(o.radius * 2 + 14, COLORS.violet, 0.18).lineBetween(o.x - dx, o.y - dy, o.x + dx, o.y + dy);
        g.lineStyle(o.radius * 2, 0xa78bfa, 1).lineBetween(o.x - dx, o.y - dy, o.x + dx, o.y + dy);
        g.fillStyle(0xa78bfa, 1).fillCircle(o.x - dx, o.y - dy, o.radius).fillCircle(o.x + dx, o.y + dy, o.radius);
        g.fillStyle(0xffffff, 1).fillCircle(o.x, o.y, o.radius * 0.9);
      }
    });
  }

  /** Bombas (com contagem), buracos negros e corações. */
  private drawEvents() {
    const g = this.eventsGfx.clear();
    if (this.phase === "podium" || this.phase === "done") return;
    const now = this.time.now;
    const tick = this.sim.tick;
    for (const ev of this.sim.activeEvents) {
      const life = ev.endTick - ev.startTick;
      const left = Math.max(0, (ev.endTick - tick) / life);
      const grow = Math.min(1, (tick - ev.startTick) / 20);
      if (ev.kind === "bomb") {
        // Quanto menos tempo, mais rápido pisca
        const pulse = 0.5 + 0.5 * Math.sin(now * (0.012 + 0.03 * (1 - left)));
        g.fillStyle(COLORS.danger, (0.06 + 0.1 * pulse) * grow).fillCircle(ev.x, ev.y, ev.radius);
        g.lineStyle(3, COLORS.danger, 0.55 * grow).strokeCircle(ev.x, ev.y, ev.radius);
        const s = 30 * grow;
        g.fillStyle(0x111827, 1).fillCircle(ev.x, ev.y, s);
        g.lineStyle(4, 0x6b7280, 1).strokeCircle(ev.x, ev.y, s);
        g.fillStyle(0xffffff, 0.35).fillCircle(ev.x - s * 0.35, ev.y - s * 0.35, s * 0.25);
        g.lineStyle(5, 0xd6d3d1, 1).lineBetween(ev.x + s * 0.5, ev.y - s * 0.7, ev.x + s * 0.85, ev.y - s * 1.15);
        g.fillStyle(0xfacc15, 0.6 + 0.4 * pulse).fillCircle(ev.x + s * 0.88, ev.y - s * 1.2, 6 + 4 * pulse);
        g.lineStyle(6, COLORS.danger, 1).beginPath().arc(ev.x, ev.y, s + 9, -Math.PI / 2, -Math.PI / 2 + left * Math.PI * 2).strokePath();
      } else if (ev.kind === "blackhole") {
        const fade = Math.min(grow, Math.min(1, left * 6));
        const spin = now * 0.006;
        g.lineStyle(2, COLORS.violet, 0.18 * fade).strokeCircle(ev.x, ev.y, ev.radius * 0.35);
        for (let k = 0; k < 4; k++) {
          const rad = (34 + k * 18) * fade;
          g.lineStyle(6 - k, k % 2 ? 0xec4899 : COLORS.violet, (0.75 - k * 0.15) * fade)
            .beginPath()
            .arc(ev.x, ev.y, rad, spin * (1 + k * 0.3) + k, spin * (1 + k * 0.3) + k + Math.PI * 1.3)
            .strokePath();
        }
        g.fillStyle(0x000000, 1).fillCircle(ev.x, ev.y, 26 * fade);
        g.lineStyle(3, COLORS.violetLight, fade).strokeCircle(ev.x, ev.y, 26 * fade);
      } else if (ev.kind === "heart") {
        const pulse = 0.5 + 0.5 * Math.sin(now * 0.01);
        const s = ev.radius * grow * (1 + 0.12 * pulse) * Math.min(1, left * 8);
        g.fillStyle(0xf472b6, 0.25).fillCircle(ev.x, ev.y, s * 1.9);
        g.fillStyle(0xf472b6, 1)
          .fillCircle(ev.x - s * 0.5, ev.y - s * 0.25, s * 0.56)
          .fillCircle(ev.x + s * 0.5, ev.y - s * 0.25, s * 0.56)
          .fillTriangle(ev.x - s * 1.03, ev.y - s * 0.08, ev.x + s * 1.03, ev.y - s * 0.08, ev.x, ev.y + s * 1.05);
        g.fillStyle(0xffffff, 0.55).fillCircle(ev.x - s * 0.55, ev.y - s * 0.4, s * 0.18);
      }
    }
  }

  /** Destaque das 3 últimas bolinhas. */
  private drawFinalists() {
    const g = this.finalistsGfx.clear();
    if (this.sim.aliveCount > 3 || this.phase === "podium" || this.phase === "done") return;
    const pulse = 0.5 + 0.5 * Math.sin(this.time.now * 0.008);
    // Mesma cor para os três: a ordem ainda não está decidida
    const color = COLORS.gold;
    this.sim.aliveSlots().forEach((i) => {
      const r = this.sim.r[i]!;
      const ring = r + this.ringWidth(r);
      const x = this.drawX(i);
      const y = this.drawY(i);
      g.fillStyle(color, 0.12 + 0.1 * pulse).fillCircle(x, y, ring + 22 + 8 * pulse);
      g.lineStyle(5, color, 0.9).strokeCircle(x, y, ring + 7);
    });
  }

  // ---------------------------------------------------------------------------
  // Eventos da simulação
  // ---------------------------------------------------------------------------

  private handleEliminations(list: Elimination[]) {
    if (!list.length) return;
    let fx = 0;
    const late = this.sim.aliveCount < 20;
    for (const e of list) {
      const sprite = this.sprites[e.slot];
      if (fx++ < MAX_FX_PER_FRAME) {
        this.burst.particleTint = this.colors[e.slot]!;
        this.burst.explode(late ? 40 : sprite ? 10 : 3, e.x, e.y);
      }
      if (!sprite) continue;
      if (e.cause === "fell" && this.flying < MAX_FLYING) {
        this.flying++;
        this.tweens.add({
          targets: sprite,
          x: e.x + e.vx * 0.35,
          y: e.y + e.vy * 0.35,
          alpha: 0,
          scale: sprite.scale * 0.3,
          angle: (e.vx > 0 ? 1 : -1) * 220,
          duration: 450,
          onComplete: () => {
            sprite.setVisible(false);
            this.flying--;
          },
        });
      } else {
        sprite.setVisible(false);
      }
      if (late) this.cameras.main.shake(180, 0.006);
    }
    const cause = list[0]!.cause;
    this.sfx.play(cause === "spike" ? "spike" : cause === "fell" ? "whoosh" : "pop", late ? 1.2 : 0.6);
    if (late) this.sfx.play("pop", 1);

    this.aliveText.setText(nf.format(this.sim.aliveCount));
    this.elimText.setText(`${nf.format(this.sim.n - this.sim.aliveCount)} eliminados`);
    this.tweens.add({ targets: this.aliveText, scale: { from: 1.08, to: 1 }, duration: 120 });
  }

  private handleImpacts(list: Impact[]) {
    if (!list.length) return;
    let strongest: Impact | null = null;
    let shown = 0;
    for (const imp of list) {
      if (imp.kind === "bomb") continue;
      if (imp.kind === "bumper") {
        const idx = this.sim.obstacles.findIndex((o) => o.kind === "bumper" && Math.hypot(o.x - imp.x, o.y - imp.y) < o.radius + 4);
        if (idx >= 0) this.bumperFlash.set(idx, this.time.now);
      }
      if (shown < 4 && imp.strength > 260) {
        this.sparks.explode(imp.kind === "spike" ? 10 : 4, imp.x, imp.y);
        shown++;
      }
      if (!strongest || imp.strength > strongest.strength) strongest = imp;
    }
    if (strongest) {
      const k = Math.min(1, strongest.strength / 700);
      if (strongest.kind === "bumper") this.sfx.play("boing", k);
      else this.sfx.play("click", k);
    }
  }

  private handleEvents(list: EventNotice[]) {
    for (const ev of list) {
      if (ev.phase === "spawn") {
        this.showBanner(ev.kind);
        this.sparks.explode(16, ev.x, ev.y);
      } else if (ev.phase === "explode") {
        this.burst.particleTint = 0xf97316;
        this.burst.explode(70, ev.x, ev.y);
        this.cameras.main.shake(260, 0.012);
        this.cameras.main.flash(120, 255, 140, 60);
        this.sfx.play("boom", 1);
      } else if (ev.phase === "pickup" && ev.slot !== undefined) {
        const x = this.drawX(ev.slot);
        const y = this.drawY(ev.slot);
        this.burst.particleTint = 0x22c55e;
        this.burst.explode(24, x, y);
        const plus = this.add
          .text(x, y - this.sim.r[ev.slot]! - 10, "+VIDA", {
            fontFamily: FONT,
            fontSize: "40px",
            fontStyle: "900",
            color: "#4ade80",
            stroke: "#052e16",
            strokeThickness: 8,
          })
          .setOrigin(0.5)
          .setDepth(45);
        this.tweens.add({ targets: plus, y: plus.y - 70, alpha: 0, duration: 900, onComplete: () => plus.destroy() });
        this.sfx.play("heal", 1);
      }
    }
  }

  private showBanner(kind: ArenaEventKind) {
    const b = BANNERS[kind];
    this.tweens.killTweensOf(this.banner);
    this.banner.setText(b.text).setColor(b.color).setFontSize(b.size).setAlpha(1).setScale(0.5);
    this.tweens.add({ targets: this.banner, scale: 1, duration: 280, ease: "Back.easeOut" });
    this.tweens.add({ targets: this.banner, alpha: 0, duration: 400, delay: 1300 });
    this.sfx.play(b.sound, 1);
  }
}
