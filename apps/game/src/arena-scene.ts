import {
  ArenaSimulation,
  TICK_RATE,
  WORLD,
  type Elimination,
  type Impact,
  type MatchOutcome,
} from "@follower-arena/game-engine";
import { renderTemplate } from "@follower-arena/shared";
import Phaser from "phaser";
import { ATLAS_KEY, avatarColor, buildAvatarAtlas, hiResAvatar } from "./avatars";
import type { GameOptions } from "./options";
import { showPodium } from "./podium";
import type { Sfx } from "./sounds";
import { CAUSE_TEXT, COLORS, FONT, nf } from "./theme";

type Phase = "intro" | "battle" | "finale" | "podium" | "done";

const STEP_MS = 1000 / TICK_RATE;
const MAX_STEPS_PER_FRAME = 4;
const HIRES_THRESHOLD = 12; // troca para avatares em alta quando restam até 12
const MAX_FX_PER_FRAME = 24;
const MAX_FLYING = 80;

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
  private sprites: Phaser.GameObjects.Sprite[] = [];
  private labels = new Map<number, Phaser.GameObjects.Text>();
  private hiRes = new Set<number>();
  private colors: number[] = [];

  private wall!: Phaser.GameObjects.Graphics;
  private obstaclesGfx!: Phaser.GameObjects.Graphics;
  private finalistsGfx!: Phaser.GameObjects.Graphics;
  private burst!: Phaser.GameObjects.Particles.ParticleEmitter;
  private sparks!: Phaser.GameObjects.Particles.ParticleEmitter;

  private aliveText!: Phaser.GameObjects.Text;
  private aliveLabel!: Phaser.GameObjects.Text;
  private elimText!: Phaser.GameObjects.Text;
  private feed: Phaser.GameObjects.Text[] = [];
  private feedLines: string[] = [];

  private phase: Phase = "intro";
  private acc = 0;
  private timeScale = 1;
  // Interpolação: a física anda em passos de 1/60 s; o desenho fica entre o passo anterior e o atual.
  // Sem isso, em câmera lenta (e em vídeo a 30 q/s) as bolinhas andavam aos trancos (1, 2, 1, 0 passos).
  private px!: Float64Array;
  private py!: Float64Array;
  private prevGap = 0;
  private prevAngles: number[] = [];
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

    const atlas = buildAvatarAtlas(this, o.participants, this.photos);
    this.colors = o.participants.map((p) => avatarColor(p));
    for (let i = 0; i < this.sim.n; i++) {
      const s = this.add.sprite(this.sim.x[i]!, this.sim.y[i]!, ATLAS_KEY, atlas.frame(i)).setDepth(10);
      s.setDisplaySize(this.sim.r[i]! * 2, this.sim.r[i]! * 2);
      this.sprites.push(s);
    }

    this.obstaclesGfx = this.add.graphics().setDepth(5);
    this.wall = this.add.graphics().setDepth(20);
    this.finalistsGfx = this.add.graphics().setDepth(9);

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
      [1000, 1900, 800, "rgba(59,130,246,0.20)"],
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
    for (let k = 0; k < 4; k++) {
      this.feed.push(
        this.add
          .text(W / 2, 1600 + k * 62, "", {
            fontFamily: FONT,
            fontSize: "36px",
            fontStyle: "700",
            color: "#ffffff",
          })
          .setOrigin(0.5)
          .setAlpha(1 - k * 0.22)
          .setDepth(50),
      );
    }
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
        stroke: "#1d4ed8",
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
    const sprite = this.sprites[winnerSlot]!;
    this.sfx.play("pop", 1.3);
    this.cameras.main.flash(300, 250, 204, 21);
    this.aliveText.setText("1");
    this.aliveLabel.setText("CAMPEÃO");
    this.tweens.add({ targets: sprite, scale: sprite.scale * 1.4, duration: 600, yoyo: true, ease: "Sine.easeInOut" });

    this.time.delayedCall(1500, () => {
      // Limpa a arena por trás do pódio
      this.tweens.add({
        targets: [...this.feed, ...this.labels.values(), this.elimText],
        alpha: 0,
        duration: 400,
      });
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
        if (res.reachedFinalThree && this.sim.aliveCount > 1) this.enterFinale();
      }
      if (steps === MAX_STEPS_PER_FRAME) this.acc = 0; // não acumula atraso se a máquina engasgar
      if (this.sim.finished && (this.phase === "battle" || this.phase === "finale")) this.finish();
    }
    this.alpha = (this.phase === "battle" || this.phase === "finale") && !this.sim.finished ? Math.min(1, this.acc / STEP_MS) : 1;
    this.syncSprites();
    this.drawWall();
    this.drawObstacles();
    this.drawFinalists();
  }

  private savePrevious() {
    this.px.set(this.sim.x);
    this.py.set(this.sim.y);
    this.prevGap = this.sim.gapAngle;
    this.prevAngles = this.sim.obstacles.map((o) => o.angle);
  }

  /** Posição desenhada da bolinha i (entre o passo anterior e o atual). */
  private drawX(i: number) {
    return this.px[i]! + (this.sim.x[i]! - this.px[i]!) * this.alpha;
  }

  private drawY(i: number) {
    return this.py[i]! + (this.sim.y[i]! - this.py[i]!) * this.alpha;
  }

  private syncSprites() {
    const sim = this.sim;
    for (let i = 0; i < sim.n; i++) {
      if (!sim.alive[i]) continue;
      const s = this.sprites[i]!;
      s.setPosition(this.drawX(i), this.drawY(i));
      const d = sim.r[i]! * 2;
      if (Math.abs(s.displayWidth - d) > 0.25) s.setDisplaySize(d, d);
    }

    if (sim.aliveCount <= HIRES_THRESHOLD) {
      for (const i of sim.aliveSlots()) {
        if (this.hiRes.has(i)) continue;
        this.hiRes.add(i);
        const s = this.sprites[i]!;
        const d = s.displayWidth;
        s.setTexture(hiResAvatar(this, this.opts.participants[i]!, i, this.photos.get(i)));
        s.setDisplaySize(d, d);
      }
    }

    if (sim.aliveCount <= this.opts.labelThreshold && this.phase !== "podium") {
      for (const i of sim.aliveSlots()) {
        let label = this.labels.get(i);
        if (!label) {
          label = this.add
            .text(0, 0, `@${this.opts.participants[i]!.username}`, {
              fontFamily: FONT,
              fontSize: "24px",
              fontStyle: "800",
              color: "#ffffff",
              stroke: "#000000",
              strokeThickness: 5,
            })
            .setOrigin(0.5, 0)
            .setDepth(40)
            .setAlpha(0);
          this.tweens.add({ targets: label, alpha: 1, duration: 400 });
          this.labels.set(i, label);
        }
        const r = sim.r[i]!;
        // Tamanho em passos de 2 px: evita redesenhar o texto a cada quadro enquanto a bolinha cresce
        const size = 2 * Math.round(Math.min(40, Math.max(16, r * 0.6)) / 2);
        if (label.style.fontSize !== `${size}px`) label.setFontSize(size);
        label.setPosition(this.drawX(i), this.drawY(i) + r + 4);
      }
    }
  }

  private drawWall() {
    const { centerX: cx, centerY: cy, arenaRadius: R } = WORLD;
    const g = this.wall.clear();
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

  /** Destaque das 3 últimas bolinhas. */
  private drawFinalists() {
    const g = this.finalistsGfx.clear();
    if (this.sim.aliveCount > 3 || this.phase === "podium" || this.phase === "done") return;
    const pulse = 0.5 + 0.5 * Math.sin(this.time.now * 0.008);
    // Mesma cor para os três: a ordem ainda não está decidida
    const color = COLORS.gold;
    this.sim.aliveSlots().forEach((i) => {
      const r = this.sim.r[i]!;
      const x = this.drawX(i);
      const y = this.drawY(i);
      g.fillStyle(color, 0.12 + 0.1 * pulse).fillCircle(x, y, r + 26 + 8 * pulse);
      g.lineStyle(6, color, 0.9).strokeCircle(x, y, r + 8);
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
      const sprite = this.sprites[e.slot]!;
      this.labels.get(e.slot)?.destroy();
      this.labels.delete(e.slot);
      const p = this.opts.participants[e.slot]!;

      if (fx++ < MAX_FX_PER_FRAME) {
        this.burst.particleTint = this.colors[e.slot]!;
        this.burst.explode(late ? 40 : 10, e.x, e.y);
      }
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

      if (late) {
        this.cameras.main.shake(180, 0.006);
        this.pushFeed(`@${p.username} ${CAUSE_TEXT[e.cause]}`);
      } else if (fx <= 2) {
        this.pushFeed(`@${p.username} ${CAUSE_TEXT[e.cause]}`);
      }
    }
    this.sfx.play(list[0]!.cause === "spike" ? "spike" : list[0]!.cause === "fell" ? "whoosh" : "pop", late ? 1.2 : 0.6);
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

  private pushFeed(line: string) {
    this.feedLines.unshift(line);
    this.feedLines.length = Math.min(this.feedLines.length, this.feed.length);
    this.feed.forEach((t, k) => t.setText(this.feedLines[k] ?? ""));
  }
}
