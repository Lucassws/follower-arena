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
import {
  createGlitter,
  drawClock,
  drawGoblet,
  drawNewYearWall,
  drawRocket,
  drawSparkler,
  firework,
  paintNewYearBackdrop,
  startBackgroundFireworks,
} from "./newyear";
import type { GameOptions } from "./options";
import { showPodium } from "./podium";
import type { Sfx } from "./sounds";
import { COLORS, FONT, hpColor, nf, PALETTES, type Palette } from "./theme";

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

/** No Natal o coração vira presente e a roda nova vira estrela. */
const CHRISTMAS_BANNERS: Partial<typeof BANNERS> = {
  bomb: { text: "BOLA-BOMBA!", color: "#fca5a5", size: 96, sound: "beep" },
  heart: { text: "PRESENTE: VIDA EXTRA!", color: "#86efac", size: 78, sound: "reveal" },
  spinner: { text: "NOVA RODA!", color: "#fde68a", size: 92, sound: "boing" },
};

const NEWYEAR_BANNERS: Partial<typeof BANNERS> = {
  bomb: { text: "ROJÃO!", color: "#fde047", size: 100, sound: "beep" },
  heart: { text: "TAÇA: VIDA EXTRA!", color: "#86efac", size: 84, sound: "reveal" },
  spinner: { text: "NOVA RODA!", color: "#fde68a", size: 92, sound: "boing" },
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
  private readonly pal: Palette;

  constructor(
    private readonly opts: GameOptions,
    private readonly photos: Map<number, HTMLImageElement>,
    private readonly sfx: Sfx,
    private readonly hooks: ArenaSceneEvents = {},
  ) {
    super("arena");
    this.pal = PALETTES[opts.theme] ?? PALETTES.default;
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
        blendMode: this.pal.light ? Phaser.BlendModes.NORMAL : Phaser.BlendModes.ADD,
        emitting: false,
      })
      .setDepth(30);
    this.sparks = this.add
      .particles(0, 0, "spark", {
        speed: { min: 40, max: 180 },
        lifespan: 220,
        scale: { start: 0.45, end: 0 },
        tint: this.pal.sparks,
        blendMode: this.pal.light ? Phaser.BlendModes.NORMAL : Phaser.BlendModes.ADD,
        emitting: false,
      })
      .setDepth(30);

    this.createHud();
    if (this.pal.christmas) this.createSnow();
    if (this.pal.newyear) {
      createGlitter(this);
      startBackgroundFireworks(this);
    }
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
    if (!this.textures.exists("snow")) {
      const g = this.make.graphics({}, false);
      for (let r = 8; r > 0; r -= 1) g.fillStyle(0xffffff, 0.08 + (8 - r) * 0.11).fillCircle(8, 8, r);
      g.generateTexture("snow", 16, 16);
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
    const p = this.pal;
    g.addColorStop(0, p.bgStops[0]);
    g.addColorStop(0.5, p.bgStops[1]);
    g.addColorStop(1, p.bgStops[2]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    for (const [x, y, rad, color] of p.glows) {
      const rg = ctx.createRadialGradient(x, y, 0, x, y, rad);
      rg.addColorStop(0, color);
      // No fundo claro, terminar em preto transparente deixaria o branco acinzentado
      rg.addColorStop(1, p.light ? color.replace(/[\d.]+\)$/, "0)") : "rgba(0,0,0,0)");
      ctx.fillStyle = rg;
      ctx.fillRect(0, 0, W, H);
    }
    // Piso da arena
    const floor = ctx.createRadialGradient(cx, cy, R * 0.1, cx, cy, R);
    floor.addColorStop(0, p.floor[0]);
    floor.addColorStop(1, p.floor[1]);
    ctx.fillStyle = floor;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = p.floorLines;
    ctx.lineWidth = 2;
    for (let k = 1; k <= 4; k++) {
      ctx.beginPath();
      ctx.arc(cx, cy, (R * k) / 5, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (p.christmas) this.paintChristmasBackdrop(ctx);
    if (p.newyear) paintNewYearBackdrop(ctx);
    bg.refresh();
    this.add.image(0, 0, "bg").setOrigin(0).setDepth(0);
    if (p.newyear) {
      // Cópia do piso por cima do papel picado e dos fogos: dentro da arena só ficam as fotos
      const top = this.textures.createCanvas("floor", R * 2, R * 2)!;
      const c = top.getContext();
      c.beginPath();
      c.arc(R, R, R, 0, Math.PI * 2);
      c.clip();
      c.drawImage(bg.getCanvas(), R - cx, R - cy);
      top.refresh();
      this.add.image(cx - R, cy - R, "floor").setOrigin(0).setDepth(4.5);
    }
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
        color: this.pal.title,
      })
      .setOrigin(0.5)
      .setLetterSpacing(6)
      .setDepth(50);
    this.aliveText = this.add
      .text(W / 2, 236, nf.format(this.sim.aliveCount), {
        fontFamily: FONT,
        fontSize: "168px",
        fontStyle: "900",
        color: this.pal.number,
        stroke: this.pal.numberStroke,
        strokeThickness: 12,
      })
      .setOrigin(0.5)
      .setDepth(50);
    this.aliveLabel = this.add
      .text(W / 2, 352, "NA ARENA", { fontFamily: FONT, fontSize: "40px", fontStyle: "800", color: this.pal.ink })
      .setOrigin(0.5)
      .setLetterSpacing(8)
      .setDepth(50);
    this.elimText = this.add
      .text(W / 2, 420, "0 eliminados", { fontFamily: FONT, fontSize: "34px", fontStyle: "700", color: this.pal.elim })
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
    const dim = this.add.rectangle(W / 2, WORLD.height / 2, W, WORLD.height, ...this.pal.introDim).setDepth(80);
    const title = this.add
      .text(W / 2, 760, text, {
        fontFamily: FONT,
        fontSize: "92px",
        fontStyle: "900",
        color: this.pal.ink,
        align: "center",
        stroke: this.pal.introStroke,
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
        color: this.pal.number,
        stroke: this.pal.numberStroke,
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
          this.sfx.startMusic();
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
    this.cameras.main.flash(250, ...this.pal.flash);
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
    this.sfx.stopMusic();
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
        this.pal,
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
      // Na faixa opaca (fundo claro), passa um pouco da volta completa para não sobrar emenda
      g.lineStyle(band, ...this.pal.shrink).beginPath().arc(cx, cy, R + band / 2, 0, Math.PI * 2, false, this.pal.light ? 0.03 : 0).strokePath();
      g.lineStyle(3, COLORS.danger, 0.35).strokeCircle(cx, cy, R0 + 4);
    }

    const half = this.sim.gapWidth / 2;
    const gap = lerpAngle(this.prevGap, this.sim.gapAngle, this.alpha);
    const start = gap + half;
    const end = gap - half + Math.PI * 2;
    const danger = Math.min(1, Math.max(0, this.sim.pressure));

    const p = this.pal;
    g.lineStyle(34, p.wallGlow, 0.12).beginPath().arc(cx, cy, R + 10, start, end).strokePath();
    if (p.christmas) {
      // Bengala de Natal: listras vermelhas e brancas que giram junto com a abertura
      g.lineStyle(14, 0xffffff, 1).beginPath().arc(cx, cy, R + 7, start, end).strokePath();
      const stripe = 0.07;
      for (let a = start; a < end; a += stripe * 2) {
        g.lineStyle(14, p.wall, 1).beginPath().arc(cx, cy, R + 7, a, Math.min(end, a + stripe)).strokePath();
      }
      g.lineStyle(3, 0xfde68a, 0.9).beginPath().arc(cx, cy, R - 1, start, end).strokePath();
    } else if (p.newyear) {
      drawNewYearWall(g, cx, cy, R, start, end, this.time.now);
    } else {
      g.lineStyle(14, p.wall, 0.9).beginPath().arc(cx, cy, R + 7, start, end).strokePath();
      g.lineStyle(4, p.wallInner, 1).beginPath().arc(cx, cy, R + 4, start, end).strokePath();
    }

    // Abertura (perigo)
    g.lineStyle(6, COLORS.danger, 0.25 + 0.35 * danger).beginPath().arc(cx, cy, R + 7, start - half * 2, start).strokePath();
    for (const a of [start, end]) {
      g.fillStyle(p.gapCap, 1).fillCircle(cx + Math.cos(a) * (R + 7), cy + Math.sin(a) * (R + 7), 13);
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
        if (this.pal.newyear) {
          drawClock(g, o.x, o.y, r, flash, now);
          return;
        }
        const b = this.pal.bumper;
        g.fillStyle(b.glow, 0.18 + 0.3 * flash).fillCircle(o.x, o.y, r + 16);
        g.fillStyle(b.fill, 1).fillCircle(o.x, o.y, r);
        g.lineStyle(6, b.line, 1).strokeCircle(o.x, o.y, r - 3);
        g.fillStyle(b.core, 0.9).fillCircle(o.x, o.y, r * 0.35);
        if (this.pal.christmas) {
          // Bola de árvore de Natal: brilho e o "gancho" dourado em cima
          g.fillStyle(0xffffff, 0.45).fillCircle(o.x - r * 0.35, o.y - r * 0.35, r * 0.18);
          g.fillStyle(0xfacc15, 1).fillRect(o.x - r * 0.22, o.y - r - 10, r * 0.44, 12);
        }
      } else if (o.kind === "spike" && this.pal.christmas) {
        this.drawStar(g, o.x, o.y, o.radius, now);
      } else if (o.kind === "spike" && this.pal.newyear) {
        drawSparkler(g, o.x, o.y, o.radius, now);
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
        const sp = this.pal.spinner;
        g.lineStyle(o.radius * 2 + 14, sp.glow, 0.18).lineBetween(o.x - dx, o.y - dy, o.x + dx, o.y + dy);
        g.lineStyle(o.radius * 2, sp.bar, 1).lineBetween(o.x - dx, o.y - dy, o.x + dx, o.y + dy);
        if (sp.stripe !== null) {
          // Listras de bengala ao longo da barra
          const n = Math.max(2, Math.round(o.halfLength / 14));
          for (let k = 0; k < n; k++) {
            const t0 = -1 + (2 * k) / n;
            const t1 = t0 + 1 / n;
            g.lineStyle(o.radius * 2, sp.stripe, 1).lineBetween(o.x + dx * t0, o.y + dy * t0, o.x + dx * t1, o.y + dy * t1);
          }
        }
        g.fillStyle(sp.bar, 1).fillCircle(o.x - dx, o.y - dy, o.radius).fillCircle(o.x + dx, o.y + dy, o.radius);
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
      if (ev.kind === "bomb" && this.pal.christmas) {
        this.drawOrnamentBomb(g, ev.x, ev.y, ev.radius, grow, left, now);
      } else if (ev.kind === "bomb" && this.pal.newyear) {
        drawRocket(g, ev.x, ev.y, ev.radius, grow, left, now);
      } else if (ev.kind === "bomb") {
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
      } else if (ev.kind === "heart" && this.pal.christmas) {
        this.drawGift(g, ev.x, ev.y, ev.radius * grow * Math.min(1, left * 8), now);
      } else if (ev.kind === "heart" && this.pal.newyear) {
        drawGoblet(g, ev.x, ev.y, ev.radius * grow * Math.min(1, left * 8), now);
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
        if (this.pal.christmas) {
          // Bola de vidro estourando: cacos vermelhos, dourados e brancos
          for (const [tint, n] of [[0xdc2626, 34], [0xfacc15, 22], [0xffffff, 18]] as const) {
            this.burst.particleTint = tint;
            this.burst.explode(n, ev.x, ev.y);
          }
        } else if (this.pal.newyear) {
          for (const [tint, n] of [[0xdc2626, 26], [0xd4a017, 30], [0x2563eb, 18]] as const) {
            this.burst.particleTint = tint;
            this.burst.explode(n, ev.x, ev.y);
          }
          firework(this, ev.x, ev.y, 190, 31);
        } else {
          this.burst.particleTint = 0xf97316;
          this.burst.explode(70, ev.x, ev.y);
        }
        this.cameras.main.shake(260, 0.012);
        if (this.pal.christmas || this.pal.newyear) this.cameras.main.flash(120, 255, 236, 200);
        else this.cameras.main.flash(120, 255, 140, 60);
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
    const b = (this.pal.christmas && CHRISTMAS_BANNERS[kind]) || (this.pal.newyear && NEWYEAR_BANNERS[kind]) || BANNERS[kind];
    this.tweens.killTweensOf(this.banner);
    this.banner.setText(b.text).setColor(b.color).setFontSize(b.size).setAlpha(1).setScale(0.5);
    this.tweens.add({ targets: this.banner, scale: 1, duration: 280, ease: "Back.easeOut" });
    this.tweens.add({ targets: this.banner, alpha: 0, duration: 400, delay: 1300 });
    this.sfx.play(b.sound, 1);
  }

  // ---------------------------------------------------------------------------
  // Natal (só visual)
  // ---------------------------------------------------------------------------

  /** Neve caindo na tela toda (por cima da arena, por baixo dos textos). */
  private createSnow() {
    const { width: W, height: H } = WORLD;
    this.add
      .particles(0, -20, "snow", {
        x: { min: -40, max: W + 40 },
        speedY: { min: 70, max: 190 },
        speedX: { min: -35, max: 35 },
        scale: { min: 0.35, max: 1.15 },
        alpha: { min: 0.35, max: 0.9 },
        lifespan: (H + 80) / 0.07,
        frequency: 40,
        quantity: 1,
        advance: 14000, // já começa com a tela cheia de neve
      })
      .setDepth(40);
  }

  /** Fundo: luzinhas de Natal no alto e montinhos de neve embaixo. */
  private paintChristmasBackdrop(ctx: CanvasRenderingContext2D) {
    const { width: W, height: H } = WORLD;
    // Fio de luzinhas
    ctx.strokeStyle = "rgba(20,83,45,0.9)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    for (let x = 0; x <= W; x += 10) {
      const y = 30 + Math.sin((x / W) * Math.PI * 3) * 18;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    const bulbs = ["#ef4444", "#facc15", "#22c55e", "#60a5fa", "#f472b6"];
    for (let k = 0; k < 18; k++) {
      const x = 30 + k * ((W - 60) / 17);
      const y = 30 + Math.sin((x / W) * Math.PI * 3) * 18 + 16;
      const c = bulbs[k % bulbs.length]!;
      const glow = ctx.createRadialGradient(x, y, 0, x, y, 34);
      glow.addColorStop(0, c + "aa");
      glow.addColorStop(1, c + "00");
      ctx.fillStyle = glow;
      ctx.fillRect(x - 34, y - 34, 68, 68);
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.ellipse(x, y, 8, 12, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // Neve acumulada no chão
    ctx.fillStyle = "rgba(255,255,255,0.92)";
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += 20) ctx.lineTo(x, H - 46 - Math.sin(x / 70) * 14 - Math.sin(x / 23) * 6);
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "rgba(186,230,253,0.35)";
    ctx.fillRect(0, H - 22, W, 22);
  }

  /** Estrela de Natal girando (no lugar da roda de espinhos; mesmo tamanho de colisão). */
  private drawStar(g: Phaser.GameObjects.Graphics, x: number, y: number, radius: number, now: number) {
    const spin = now * 0.0015;
    const outer = radius + 14;
    const inner = radius * 0.55;
    const pts: Phaser.Types.Math.Vector2Like[] = [];
    for (let k = 0; k < 10; k++) {
      const rad = k % 2 === 0 ? outer : inner;
      const a = -Math.PI / 2 + (k / 10) * Math.PI * 2 + spin;
      pts.push({ x: x + Math.cos(a) * rad, y: y + Math.sin(a) * rad });
    }
    const twinkle = 0.5 + 0.5 * Math.sin(now * 0.006 + x);
    g.fillStyle(0xfacc15, 0.14 + 0.1 * twinkle).fillCircle(x, y, outer + 10);
    g.fillStyle(0xb45309, 1).fillPoints(pts.map((p) => ({ x: p.x + 3, y: p.y + 4 })), true);
    g.fillStyle(0xfacc15, 1).fillPoints(pts, true);
    g.lineStyle(3, 0xfef3c7, 1).strokePoints(pts, true);
    g.fillStyle(0xfef9c3, 1).fillCircle(x, y, inner * 0.55);
  }

  /** Bomba de Natal: bola de árvore vermelha com pavio saindo do gancho; racha conforme o tempo acaba. */
  private drawOrnamentBomb(
    g: Phaser.GameObjects.Graphics,
    x: number,
    y: number,
    radius: number,
    grow: number,
    left: number,
    now: number,
  ) {
    const pulse = 0.5 + 0.5 * Math.sin(now * (0.012 + 0.03 * (1 - left)));
    g.fillStyle(0xef4444, (0.06 + 0.1 * pulse) * grow).fillCircle(x, y, radius);
    g.lineStyle(3, 0xfacc15, 0.5 * grow).strokeCircle(x, y, radius);
    const s = 32 * grow;
    // brilho em volta, mais forte perto de estourar
    g.fillStyle(0xfacc15, (0.12 + 0.25 * (1 - left)) * pulse).fillCircle(x, y, s * 1.5);
    // bola
    g.fillStyle(0x7f1d1d, 1).fillCircle(x + 3, y + 4, s);
    g.fillStyle(0xdc2626, 1).fillCircle(x, y, s);
    g.fillStyle(0xef4444, 1).fillCircle(x - s * 0.12, y - s * 0.12, s * 0.75);
    // faixa dourada com bolinhas
    g.lineStyle(5, 0xfacc15, 1).beginPath().arc(x, y + s * 0.05, s * 0.98, Math.PI * 0.08, Math.PI * 0.92).strokePath();
    for (let k = 0; k < 3; k++) g.fillStyle(0xfef3c7, 1).fillCircle(x - s * 0.45 + k * s * 0.45, y + s * 0.62 + (k === 1 ? s * 0.08 : 0), 3.5);
    g.fillStyle(0xffffff, 0.5).fillCircle(x - s * 0.4, y - s * 0.4, s * 0.22);
    // rachaduras aparecem no último terço
    if (left < 0.35) {
      const a = Math.min(1, (0.35 - left) / 0.2);
      g.lineStyle(2.5, 0xfff7ed, 0.85 * a)
        .lineBetween(x - s * 0.1, y - s * 0.2, x + s * 0.25, y + s * 0.15)
        .lineBetween(x + s * 0.25, y + s * 0.15, x + s * 0.15, y + s * 0.55)
        .lineBetween(x + s * 0.25, y + s * 0.15, x + s * 0.6, y + s * 0.1)
        .lineBetween(x - s * 0.1, y - s * 0.2, x - s * 0.45, y + s * 0.05);
    }
    // gancho dourado + pavio aceso
    g.fillStyle(0xfacc15, 1).fillRect(x - s * 0.28, y - s - 9, s * 0.56, 12);
    g.lineStyle(3, 0xfacc15, 1).strokeCircle(x, y - s - 14, 6);
    g.lineStyle(4, 0xd6d3d1, 1).lineBetween(x + 4, y - s - 18, x + s * 0.45, y - s * 1.55);
    g.fillStyle(0xfde68a, 0.6 + 0.4 * pulse).fillCircle(x + s * 0.48, y - s * 1.6, 6 + 4 * pulse);
    g.fillStyle(0xffffff, 0.9).fillCircle(x + s * 0.48, y - s * 1.6, 2.5 + 2 * pulse);
    // contagem: anel dourado
    g.lineStyle(6, 0xfacc15, 1).beginPath().arc(x, y, s + 11, -Math.PI / 2, -Math.PI / 2 + left * Math.PI * 2).strokePath();
  }

  /** Presente (no lugar do coração): caixa verde com fita dourada. */
  private drawGift(g: Phaser.GameObjects.Graphics, x: number, y: number, size: number, now: number) {
    if (size <= 1) return;
    const pulse = 0.5 + 0.5 * Math.sin(now * 0.01);
    const s = size * (1 + 0.1 * pulse);
    const half = s * 1.2;
    g.fillStyle(0xfacc15, 0.25).fillCircle(x, y, s * 2.3);
    // caixa e tampa
    g.fillStyle(0x15803d, 1).fillRect(x - half, y - half * 0.6, half * 2, half * 1.6);
    g.fillStyle(0x16a34a, 1).fillRect(x - half * 1.12, y - half * 0.95, half * 2.24, half * 0.45);
    // fita
    g.fillStyle(0xfacc15, 1)
      .fillRect(x - half * 0.16, y - half * 0.95, half * 0.32, half * 1.95)
      .fillRect(x - half, y + half * 0.15, half * 2, half * 0.28);
    // laço
    g.fillStyle(0xfacc15, 1)
      .fillEllipse(x - half * 0.38, y - half * 1.15, half * 0.75, half * 0.45)
      .fillEllipse(x + half * 0.38, y - half * 1.15, half * 0.75, half * 0.45);
    g.fillStyle(0xfde68a, 1).fillCircle(x, y - half * 1.1, half * 0.16);
    g.fillStyle(0xffffff, 0.35).fillRect(x - half * 0.9, y - half * 0.5, half * 0.25, half * 0.5);
  }
}
