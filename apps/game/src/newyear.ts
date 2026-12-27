/**
 * Tema de Ano Novo (branco e dourado). Só desenho: tamanhos e posições vêm do motor, sem mudar nada.
 * Quando o tema sair do código, apague este arquivo, a paleta "newyear" e os usos de `pal.newyear`.
 */
import { WORLD } from "@follower-arena/game-engine";
import Phaser from "phaser";
import { FONT } from "./theme";

type G = Phaser.GameObjects.Graphics;

export const NEW_YEAR = "2027";
const GOLD = 0xd4a017;
const GOLD_DARK = 0x8a5a00;
const GOLD_LIGHT = 0xffe9a8;
/** Cores dos fogos: fortes o bastante para aparecer no fundo claro. */
const FIREWORKS = [0xd4a017, 0xe11d48, 0x2563eb, 0x7c3aed, 0x059669, 0xea580c];

/** Fundo: "2027" no piso, bandeirinhas no alto e balões embaixo. */
export function paintNewYearBackdrop(ctx: CanvasRenderingContext2D) {
  const { width: W, height: H, centerX: cx, centerY: cy } = WORLD;
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `900 330px ${FONT}`;
  const ink = ctx.createLinearGradient(0, cy - 150, 0, cy + 150);
  ink.addColorStop(0, "rgba(243,208,107,0.24)");
  ink.addColorStop(1, "rgba(212,160,23,0.13)");
  ctx.fillStyle = ink;
  ctx.fillText(NEW_YEAR, cx, cy + 10);
  ctx.restore();

  // Varal de bandeirinhas
  const sag = (x: number) => 14 + Math.sin((x / W) * Math.PI) * 30;
  ctx.strokeStyle = "#b8860b";
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let x = 0; x <= W; x += 10) ctx.lineTo(x, sag(x));
  ctx.stroke();
  const flags = ["#d4a017", "#ffffff", "#f3d06b"];
  for (let k = 0; k < 18; k++) {
    const x = k * 60 + 6;
    ctx.fillStyle = flags[k % 3]!;
    ctx.strokeStyle = "#c99a1c";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, sag(x));
    ctx.lineTo(x + 48, sag(x + 48));
    ctx.lineTo(x + 24, sag(x + 24) + 42);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Balões nos cantos de baixo
  const balloon = (x: number, y: number, r: number, light: string, dark: string) => {
    ctx.strokeStyle = "rgba(138,90,0,0.45)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, y + r * 1.2);
    ctx.quadraticCurveTo(x + r * 0.4, y + r * 2, x, H);
    ctx.stroke();
    const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.45, r * 0.1, x, y, r * 1.25);
    g.addColorStop(0, "#ffffff");
    g.addColorStop(0.35, light);
    g.addColorStop(1, dark);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 1.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x, y + r * 1.15);
    ctx.lineTo(x - 8, y + r * 1.15 + 14);
    ctx.lineTo(x + 8, y + r * 1.15 + 14);
    ctx.fill();
  };
  for (const s of [0, 1]) {
    const at = (x: number) => (s ? W - x : x);
    balloon(at(150), 1790, 46, "#fffaf0", "#e2c98a");
    balloon(at(48), 1740, 58, "#f6d365", "#b8860b");
    balloon(at(98), 1840, 44, "#ffe9a8", "#d4a017");
  }
}

/** Papel picado dourado caindo na tela toda (por baixo dos textos). */
export function createGlitter(scene: Phaser.Scene) {
  const { width: W, height: H } = WORLD;
  scene.add
    .particles(0, -20, "confetti", {
      x: { min: -40, max: W + 40 },
      speedY: { min: 90, max: 200 },
      speedX: { min: -40, max: 40 },
      rotate: { start: 0, end: 720 },
      scale: { min: 0.25, max: 0.65 },
      alpha: { min: 0.45, max: 0.9 },
      tint: [GOLD, 0xf3d06b, 0xb8860b],
      lifespan: (H + 80) / 0.09,
      frequency: 90,
      quantity: 1,
      advance: 14000,
    })
    .setDepth(4); // atrás das bolinhas: não atrapalha ver quem é quem
}

/** Um fogo de artifício: risco subindo e estouro redondo. */
export function firework(scene: Phaser.Scene, x: number, y: number, size: number, depth: number, layer?: Phaser.GameObjects.Container) {
  const color = Phaser.Utils.Array.GetRandom(FIREWORKS);
  const g = scene.add.graphics().setDepth(depth);
  layer?.add(g);
  const rays = 18;
  const state = { t: 0 };
  scene.tweens.add({
    targets: state,
    t: 1,
    duration: 1500,
    onUpdate: () => {
      g.clear();
      const rise = Math.min(1, state.t / 0.25);
      if (rise < 1) {
        const yy = y + (1 - rise) * 220;
        g.lineStyle(5, GOLD, 0.8).lineBetween(x, yy + 40, x, yy);
        return;
      }
      const k = (state.t - 0.25) / 0.75;
      const out = 1 - (1 - k) ** 3;
      const fade = 1 - k;
      for (let i = 0; i < rays; i++) {
        const a = (i / rays) * Math.PI * 2;
        const far = size * out * (i % 2 ? 1 : 0.68);
        const near = far * Math.min(0.92, 0.35 + k * 0.6);
        const drop = 40 * k * k;
        const c = i % 2 ? color : GOLD;
        const px = x + Math.cos(a) * far;
        const py = y + Math.sin(a) * far + drop;
        g.lineStyle(4, c, 0.85 * fade).lineBetween(x + Math.cos(a) * near, y + Math.sin(a) * near + drop, px, py);
        g.fillStyle(c, fade).fillCircle(px, py, 6);
      }
    },
    onComplete: () => g.destroy(),
  });
}

/** Fogos discretos nos cantos, fora da arena, durante a batalha. */
export function startBackgroundFireworks(scene: Phaser.Scene) {
  const spots = [
    [130, 470],
    [950, 470],
    [130, 1590],
    [950, 1590],
  ] as const;
  let k = 0;
  scene.time.addEvent({
    delay: 1300,
    loop: true,
    callback: () => {
      const [x, y] = spots[k++ % spots.length]!;
      firework(scene, x + Phaser.Math.Between(-40, 40), y + Phaser.Math.Between(-30, 30), Phaser.Math.Between(90, 130), 1);
    },
  });
}

/** Parede: cordão dourado com luzinhas que piscam em sequência. */
export function drawNewYearWall(g: G, cx: number, cy: number, R: number, start: number, end: number, now: number) {
  g.lineStyle(16, GOLD_DARK, 1).beginPath().arc(cx, cy, R + 8, start, end).strokePath();
  g.lineStyle(12, GOLD, 1).beginPath().arc(cx, cy, R + 7, start, end).strokePath();
  const n = 60;
  const lit = Math.floor(now / 180);
  for (let i = 0; i <= n; i++) {
    const a = start + ((end - start) * i) / n;
    const on = (i + lit) % 3 === 0;
    g.fillStyle(on ? 0xffffff : GOLD_LIGHT, 1).fillCircle(cx + Math.cos(a) * (R + 7), cy + Math.sin(a) * (R + 7), on ? 6 : 4);
  }
}

/** Relógio marcando quase meia-noite (no lugar do amortecedor). */
export function drawClock(g: G, x: number, y: number, r: number, flash: number, now: number) {
  g.fillStyle(GOLD, 0.22 + 0.3 * flash).fillCircle(x, y, r + 16);
  g.fillStyle(GOLD_DARK, 1).fillCircle(x + 2, y + 3, r);
  g.fillStyle(GOLD, 1).fillCircle(x, y, r);
  g.fillStyle(0xffffff, 1).fillCircle(x, y, r * 0.8);
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2;
    g.fillStyle(GOLD_DARK, 1).fillCircle(x + Math.cos(a) * r * 0.66, y + Math.sin(a) * r * 0.66, k % 3 === 0 ? r * 0.075 : r * 0.04);
  }
  const hand = (a: number, len: number, w: number, c: number) =>
    g.lineStyle(w, c, 1).lineBetween(x, y, x + Math.cos(a) * len, y + Math.sin(a) * len);
  hand(-Math.PI / 2 - 0.12, r * 0.4, r * 0.12, 0x3b2a0a);
  hand(-Math.PI / 2 - 0.3, r * 0.6, r * 0.08, 0x3b2a0a);
  hand((Math.floor(now / 250) / 24) * Math.PI * 2, r * 0.62, 3, 0xdc2626);
  g.fillStyle(0x3b2a0a, 1).fillCircle(x, y, r * 0.09);
}

/** Estrelinha de faíscas (no lugar do espinho). Vermelha no centro: quem encosta perde vida. */
export function drawSparkler(g: G, x: number, y: number, radius: number, now: number) {
  const step = Math.floor(now / 70);
  g.fillStyle(0xf97316, 0.2).fillCircle(x, y, radius + 20);
  for (let k = 0; k < 20; k++) {
    const a = (k / 20) * Math.PI * 2 + now * 0.002;
    // comprimento "tremido", mas sempre em torno do tamanho de colisão
    const wobble = ((k * 7 + step * 5) % 9) / 9;
    const len = radius * 0.95 + 16 * wobble;
    const px = x + Math.cos(a) * len;
    const py = y + Math.sin(a) * len;
    g.lineStyle(k % 2 ? 5 : 3, k % 2 ? 0xdc2626 : 0xf59e0b, 1).lineBetween(x, y, px, py);
    g.fillStyle(k % 2 ? 0xf59e0b : 0xdc2626, 1).fillCircle(px, py, 4);
  }
  g.fillStyle(0xdc2626, 1).fillCircle(x, y, radius * 0.5);
  g.fillStyle(0xfff3c4, 1).fillCircle(x, y, radius * 0.26);
}

/** Rojão com pavio e contagem (no lugar da bomba). */
export function drawRocket(g: G, x: number, y: number, radius: number, grow: number, left: number, now: number) {
  const pulse = 0.5 + 0.5 * Math.sin(now * (0.012 + 0.03 * (1 - left)));
  g.fillStyle(0xdc2626, (0.07 + 0.1 * pulse) * grow).fillCircle(x, y, radius);
  g.lineStyle(4, 0xdc2626, 0.6 * grow).strokeCircle(x, y, radius);
  const s = 34 * grow;
  const shake = left < 0.35 ? Math.sin(now * 0.08) * 3 : 0;
  const cx = x + shake;
  g.fillStyle(0xffffff, 0.9).fillCircle(x, y, s * 1.55);
  // vareta, corpo listrado e ponta
  g.lineStyle(5, 0x92400e, 1).lineBetween(cx + s * 0.32, y + s * 0.2, cx + s * 0.32, y + s * 1.45);
  g.fillStyle(0xdc2626, 1).fillRect(cx - s * 0.36, y - s * 0.55, s * 0.72, s * 1.25);
  g.fillStyle(0xfacc15, 1).fillRect(cx - s * 0.36, y - s * 0.3, s * 0.72, s * 0.2).fillRect(cx - s * 0.36, y + s * 0.2, s * 0.72, s * 0.2);
  g.fillStyle(GOLD_DARK, 1).fillTriangle(cx - s * 0.5, y - s * 0.55, cx + s * 0.5, y - s * 0.55, cx, y - s * 1.3);
  // pavio: a faísca sobe conforme o tempo acaba
  const fuse = s * (0.75 + 0.5 * left);
  g.lineStyle(4, 0x57534e, 1).lineBetween(cx - s * 0.1, y + s * 0.7, cx - s * 0.1, y + fuse);
  g.fillStyle(0xf97316, 1).fillCircle(cx - s * 0.1, y + fuse, 7 + 5 * pulse);
  g.fillStyle(0xfff3c4, 1).fillCircle(cx - s * 0.1, y + fuse, 3 + 2 * pulse);
  g.lineStyle(7, 0xdc2626, 1).beginPath().arc(x, y, s * 1.62, -Math.PI / 2, -Math.PI / 2 + left * Math.PI * 2).strokePath();
}

/** Taça dourada (no lugar do coração). */
export function drawGoblet(g: G, x: number, y: number, size: number, now: number) {
  if (size <= 1) return;
  const pulse = 0.5 + 0.5 * Math.sin(now * 0.01);
  const s = size * 1.25 * (1 + 0.08 * pulse);
  g.fillStyle(0x22c55e, 0.22).fillCircle(x, y, s * 1.75);
  g.lineStyle(4, 0x16a34a, 0.8).strokeCircle(x, y, s * 1.75);
  // alças
  g.lineStyle(s * 0.16, GOLD_DARK, 1).strokeCircle(x - s * 0.72, y - s * 0.5, s * 0.3).strokeCircle(x + s * 0.72, y - s * 0.5, s * 0.3);
  // bojo, haste e base
  g.fillStyle(GOLD, 1)
    .fillRect(x - s * 0.7, y - s * 0.95, s * 1.4, s * 0.55)
    .fillEllipse(x, y - s * 0.4, s * 1.4, s * 1.1)
    .fillRect(x - s * 0.12, y + s * 0.05, s * 0.24, s * 0.65);
  g.fillStyle(GOLD_DARK, 1).fillRect(x - s * 0.5, y + s * 0.65, s, s * 0.26);
  g.fillStyle(0xffe9a8, 1).fillEllipse(x, y - s * 0.95, s * 1.4, s * 0.3);
  g.fillStyle(0xffffff, 0.6).fillEllipse(x - s * 0.38, y - s * 0.45, s * 0.2, s * 0.6);
}

/** Chapéu de festa do campeão. Origem = meio da aba. */
export function partyHat(scene: Phaser.Scene, x: number, y: number, w: number): G {
  const g = scene.add.graphics({ x, y });
  const h = w * 1.15;
  const edge = (side: number, t: number) => ({ x: side * (w / 2) * (1 - t), y: -h * t });
  g.fillStyle(GOLD_DARK, 1).fillTriangle(-w / 2 + 6, 8, w / 2 + 6, 8, 6, -h + 8);
  g.fillStyle(0xffffff, 1).fillTriangle(-w / 2, 0, w / 2, 0, 0, -h);
  // faixas douradas na diagonal
  for (const t of [0.05, 0.35, 0.65]) {
    g.fillStyle(GOLD, 1).fillPoints([edge(-1, t), edge(-1, t + 0.15), edge(1, t + 0.28), edge(1, t + 0.13)], true);
  }
  g.lineStyle(4, GOLD_DARK, 1).strokeTriangle(-w / 2, 0, w / 2, 0, 0, -h);
  // babado da aba e pompom
  for (let k = 0; k < 9; k++) g.fillStyle(k % 2 ? 0xffffff : 0xf3d06b, 1).fillCircle(-w * 0.5 + k * w * 0.125, 4, w * 0.085);
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    g.fillStyle(k % 2 ? GOLD : 0xf3d06b, 1).fillCircle(Math.cos(a) * w * 0.09, -h + Math.sin(a) * w * 0.09, w * 0.07);
  }
  g.fillStyle(0xffffff, 1).fillCircle(0, -h, w * 0.06);
  return g;
}
