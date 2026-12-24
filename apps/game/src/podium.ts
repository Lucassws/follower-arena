import { WORLD, type EngineParticipant } from "@follower-arena/game-engine";
import Phaser from "phaser";
import { firework, NEW_YEAR, partyHat } from "./newyear";
import type { Sfx } from "./sounds";
import { COLORS, FONT, MEDALS, PALETTES, type Palette } from "./theme";

export interface PodiumEntry {
  participant: EngineParticipant;
  texture: string;
}

function crown(scene: Phaser.Scene, x: number, y: number, w: number): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics({ x, y });
  const h = w * 0.62;
  const pts = [
    { x: -w / 2, y: h / 2 },
    { x: -w / 2, y: -h * 0.15 },
    { x: -w * 0.25, y: h * 0.12 },
    { x: 0, y: -h / 2 },
    { x: w * 0.25, y: h * 0.12 },
    { x: w / 2, y: -h * 0.15 },
    { x: w / 2, y: h / 2 },
  ];
  g.fillStyle(0xb45309, 1);
  g.fillPoints(pts.map((p) => ({ x: p.x + 4, y: p.y + 6 })), true);
  g.fillStyle(COLORS.gold, 1);
  g.fillPoints(pts, true);
  g.fillStyle(0xfde68a, 1);
  g.fillRect(-w / 2, h / 2 - h * 0.16, w, h * 0.16);
  g.fillStyle(0xef4444, 1).fillCircle(0, h * 0.18, w * 0.07);
  g.fillStyle(0x3b82f6, 1).fillCircle(-w * 0.3, h * 0.28, w * 0.05).fillCircle(w * 0.3, h * 0.28, w * 0.05);
  for (const p of [pts[1]!, pts[3]!, pts[5]!]) g.fillStyle(0xfef3c7, 1).fillCircle(p.x, p.y, w * 0.045);
  return g;
}

/** Gorro de Papai Noel (no lugar da coroa, no Natal). Origem = centro da faixa branca. */
function santaHat(scene: Phaser.Scene, x: number, y: number, w: number): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics({ x, y });
  const h = w * 0.95;
  const bez = (p0: number[], c: number[], p1: number[], n = 14) =>
    Array.from({ length: n + 1 }, (_, i) => {
      const t = i / n;
      const a = (1 - t) * (1 - t);
      const b = 2 * (1 - t) * t;
      const d = t * t;
      return { x: a * p0[0]! + b * c[0]! + d * p1[0]!, y: a * p0[1]! + b * c[1]! + d * p1[1]! };
    });
  const tip = [w * 0.66, -h * 0.38];
  const body = [
    ...bez([-w * 0.46, 0], [-w * 0.3, -h * 1.05], [w * 0.16, -h * 0.98]),
    ...bez([w * 0.16, -h * 0.98], [w * 0.58, -h * 0.98], tip),
    ...bez(tip, [w * 0.36, -h * 0.6], [w * 0.46, 0]),
  ];
  g.fillStyle(0x7f1d1d, 1).fillPoints(body.map((p) => ({ x: p.x + 5, y: p.y + 7 })), true);
  g.fillStyle(0xdc2626, 1).fillPoints(body, true);
  // dobra (sombra) no lado de dentro
  g.fillStyle(0xb91c1c, 1).fillPoints([...bez([w * 0.05, -h * 0.2], [w * 0.3, -h * 0.75], tip, 10), { x: w * 0.42, y: -h * 0.05 }], true);
  g.fillStyle(0xffffff, 0.18).fillEllipse(-w * 0.18, -h * 0.55, w * 0.16, h * 0.42);
  // faixa de pelúcia
  g.fillStyle(0xd1d5db, 1).fillRoundedRect(-w * 0.56, -h * 0.1, w * 1.12, h * 0.26, h * 0.13);
  g.fillStyle(0xffffff, 1).fillRoundedRect(-w * 0.56, -h * 0.14, w * 1.12, h * 0.25, h * 0.12);
  for (let k = 0; k < 9; k++) g.fillStyle(0xf3f4f6, 1).fillCircle(-w * 0.48 + k * w * 0.12, -h * 0.02 + (k % 2) * 3, h * 0.06);
  // pompom
  g.fillStyle(0xd1d5db, 1).fillCircle(tip[0]! + 3, tip[1]! + 4, w * 0.13);
  g.fillStyle(0xffffff, 1).fillCircle(tip[0]!, tip[1]!, w * 0.13);
  g.fillStyle(0xffffff, 1).fillCircle(tip[0]! - w * 0.04, tip[1]! - w * 0.04, w * 0.06);
  return g;
}

function medal(scene: Phaser.Scene, x: number, y: number, place: number, size: number, pal: Palette) {
  const m = MEDALS[place]!;
  const c = scene.add.container(x, y);
  const g = scene.add.graphics();
  g.fillStyle(pal.ribbons[0], 1).fillTriangle(-size * 0.45, -size * 1.1, -size * 0.05, -size * 1.1, -size * 0.25, -size * 0.2);
  g.fillStyle(pal.ribbons[1], 1).fillTriangle(size * 0.05, -size * 1.1, size * 0.45, -size * 1.1, size * 0.25, -size * 0.2);
  g.fillStyle(0x000000, 0.35).fillCircle(3, 5, size * 0.55);
  g.fillStyle(m.color, 1).fillCircle(0, 0, size * 0.55);
  g.lineStyle(size * 0.07, 0xffffff, 0.6).strokeCircle(0, 0, size * 0.42);
  const t = scene.add
    .text(0, 2, String(place + 1), { fontFamily: FONT, fontSize: `${Math.round(size * 0.55)}px`, fontStyle: "900", color: "#1f1300" })
    .setOrigin(0.5);
  c.add([g, t]);
  return c;
}

function avatarBlock(
  scene: Phaser.Scene,
  entry: PodiumEntry,
  place: number,
  x: number,
  y: number,
  size: number,
  pal: Palette,
): Phaser.GameObjects.Container {
  const m = MEDALS[place]!;
  const c = scene.add.container(x, y);
  const glow = scene.add.circle(0, 0, size * 0.62, m.color, 0.18).setBlendMode(pal.light ? Phaser.BlendModes.NORMAL : Phaser.BlendModes.ADD);
  const ring = scene.add.circle(0, 0, size / 2 + size * 0.05, m.color, 1);
  const img = scene.add.image(0, 0, entry.texture).setDisplaySize(size, size);
  const name = scene.add
    .text(0, size / 2 + size * 0.2, `@${entry.participant.username}`, {
      fontFamily: FONT,
      fontSize: `${Math.round(Math.max(34, size * 0.15))}px`,
      fontStyle: "800",
      color: pal.light ? pal.ink : m.css,
      stroke: pal.light ? "#ffffff" : "#000000",
      strokeThickness: 8,
    })
    .setOrigin(0.5);
  const label = scene.add
    .text(0, size / 2 + size * 0.2 + name.height * 0.85, m.label, {
      fontFamily: FONT,
      fontSize: `${Math.round(Math.max(24, size * 0.085))}px`,
      fontStyle: "700",
      color: pal.ink,
    })
    .setOrigin(0.5)
    .setAlpha(0.8);
  c.add([glow, ring, img, name, label]);
  c.add(medal(scene, size * 0.36, size * 0.34, place, size * 0.26, pal));
  scene.tweens.add({ targets: glow, scale: 1.12, alpha: 0.3, duration: 900, yoyo: true, repeat: -1, ease: "Sine.easeInOut" });
  return c;
}

/** Tela final: revela 3º → 2º → 1º, com coroa, medalhas, confete e chamada para participar. */
export function showPodium(
  scene: Phaser.Scene,
  entries: PodiumEntry[],
  texts: { champion: string; outro: string; handle: string },
  sfx: Sfx,
  pal: Palette = PALETTES.default,
  onDone?: () => void,
) {
  const W = WORLD.width;
  const layer = scene.add.container(0, 0).setDepth(100);
  const dim = scene.add.rectangle(W / 2, WORLD.height / 2, W, WORLD.height, pal.podiumDim[0], 0).setOrigin(0.5);
  layer.add(dim);
  scene.tweens.add({ targets: dim, fillAlpha: pal.podiumDim[1], duration: 600 });

  const spots = [
    { x: W / 2, y: 830, size: 400 },
    { x: 280, y: 1290, size: 250 },
    { x: 800, y: 1290, size: 250 },
  ];
  const order = [2, 1, 0].filter((place) => entries[place]);
  let delay = 700;

  for (const place of order) {
    const entry = entries[place]!;
    const s = spots[place]!;
    scene.time.delayedCall(delay, () => {
      const block = avatarBlock(scene, entry, place, s.x, s.y, s.size, pal).setScale(0.2).setAlpha(0);
      layer.add(block);
      scene.tweens.add({ targets: block, scale: 1, alpha: 1, duration: 650, ease: "Back.easeOut" });
      sfx.play(place === 0 ? "fanfare" : "reveal");
      if (place === 0) {
        scene.cameras.main.flash(300, 250, 204, 21);
        // Natal: gorro encaixado na cabeça do campeão (levemente inclinado); senão, a coroa flutuando
        const cr = pal.christmas
          ? santaHat(scene, s.x - 8, s.y - s.size / 2 + 26, 236).setScale(0).setAngle(-14)
          : pal.newyear
            ? partyHat(scene, s.x, s.y - s.size / 2 + 22, 170).setScale(0).setAngle(-14)
            : crown(scene, s.x, s.y - s.size / 2 - 70, 190).setScale(0).setAngle(-12);
        layer.add(cr);
        scene.tweens.add({ targets: cr, scale: 1, angle: pal.christmas || pal.newyear ? -8 : 0, duration: 700, delay: 250, ease: "Back.easeOut" });
        if (pal.christmas || pal.newyear) {
          scene.tweens.add({ targets: cr, angle: -3, duration: 1300, delay: 950, yoyo: true, repeat: -1, ease: "Sine.easeInOut" });
        } else {
          scene.tweens.add({ targets: cr, y: cr.y - 14, duration: 1100, delay: 950, yoyo: true, repeat: -1, ease: "Sine.easeInOut" });
        }
        confetti(scene, layer, pal);
        if (pal.newyear) newYearParty(scene, layer);
      }
    });
    delay += place === 0 ? 0 : 1100;
  }

  const title = scene.add
    .text(W / 2, 330, texts.champion, {
      fontFamily: FONT,
      fontSize: "82px",
      fontStyle: "900",
      color: pal.ink,
      align: "center",
      stroke: pal.strokeDark,
      strokeThickness: 14,
      wordWrap: { width: W - 120 },
    })
    .setOrigin(0.5)
    .setAlpha(0);
  layer.add(title);
  scene.tweens.add({ targets: title, alpha: 1, y: 300, duration: 600, delay: delay + 200 });

  const outro = scene.add
    .text(W / 2, 1640, texts.outro, {
      fontFamily: FONT,
      fontSize: "46px",
      fontStyle: "800",
      color: pal.ink,
      align: "center",
      wordWrap: { width: W - 140 },
      lineSpacing: 8,
    })
    .setOrigin(0.5, 0)
    .setAlpha(0);
  const handle = scene.add
    .text(W / 2, 1830, `@${texts.handle}`, {
      fontFamily: FONT,
      fontSize: "40px",
      fontStyle: "700",
      color: pal.accentCss,
    })
    .setOrigin(0.5)
    .setAlpha(0);
  layer.add([outro, handle]);
  scene.tweens.add({ targets: [outro, handle], alpha: 1, duration: 700, delay: delay + 1600 });
  scene.time.delayedCall(delay + 5500, () => onDone?.());
}

/** Ano Novo: "FELIZ 2027!" e fogos em volta do pódio. */
function newYearParty(scene: Phaser.Scene, layer: Phaser.GameObjects.Container) {
  const text = scene.add
    .text(WORLD.width / 2, 130, `FELIZ ${NEW_YEAR}!`, {
      fontFamily: FONT,
      fontSize: "120px",
      fontStyle: "900",
      color: "#d4a017",
      stroke: "#6b4500",
      strokeThickness: 10,
    })
    .setOrigin(0.5)
    .setScale(0);
  layer.add(text);
  scene.tweens.add({ targets: text, scale: 1, duration: 600, delay: 300, ease: "Back.easeOut" });
  const spots = [
    [150, 560],
    [930, 520],
    [140, 960],
    [940, 940],
    [540, 1500],
  ] as const;
  // Na camada logo acima do véu: os fogos ficam atrás das fotos e dos textos
  const back = scene.add.container(0, 0);
  layer.addAt(back, 1);
  for (let k = 0; k < 16; k++) {
    const [x, y] = spots[k % spots.length]!;
    scene.time.delayedCall(k * 420, () =>
      firework(scene, x + Phaser.Math.Between(-50, 50), y + Phaser.Math.Between(-50, 50), Phaser.Math.Between(130, 200), 0, back),
    );
  }
}

function confetti(scene: Phaser.Scene, layer: Phaser.GameObjects.Container, pal: Palette) {
  const emitter = scene.add.particles(0, -40, "confetti", {
    x: { min: 0, max: WORLD.width },
    speedY: { min: 250, max: 520 },
    speedX: { min: -120, max: 120 },
    rotate: { start: 0, end: 720 },
    scale: { min: 0.6, max: 1.2 },
    lifespan: 4500,
    quantity: 4,
    frequency: 30,
    tint: pal.confetti,
  });
  layer.add(emitter);
  scene.time.delayedCall(3200, () => emitter.stop());
}
