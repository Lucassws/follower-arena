import type { EngineParticipant } from "@follower-arena/game-engine";
import { avatarGradient, avatarInitial } from "@follower-arena/shared";
import Phaser from "phaser";

import { ATLAS_SIZE, atlasCellSize } from "./atlas-layout";

export const ATLAS_KEY = "avatars";

/**
 * Desenha uma bolinha de avatar: foto (se houver) recortada em círculo, ou gradiente + inicial.
 * Mesma função para o atlas (miniaturas) e para as versões em alta do top 3.
 */
export function drawAvatar(
  ctx: CanvasRenderingContext2D,
  p: EngineParticipant,
  x: number,
  y: number,
  size: number,
  image?: CanvasImageSource | null,
) {
  const r = size / 2;
  const cx = x + r;
  const cy = y + r;
  const border = Math.max(1.5, size * 0.045);

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r - border / 2, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();
  if (image) {
    ctx.drawImage(image, x, y, size, size);
  } else {
    const { from, to } = avatarGradient(p.username);
    const g = ctx.createLinearGradient(x, y, x + size, y + size);
    g.addColorStop(0, from);
    g.addColorStop(1, to);
    ctx.fillStyle = g;
    ctx.fillRect(x, y, size, size);
    ctx.fillStyle = "rgba(255,255,255,0.95)";
    ctx.font = `800 ${Math.round(size * 0.48)}px system-ui, "Segoe UI", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(avatarInitial(p.username), cx, cy + size * 0.03);
  }
  ctx.restore();

  ctx.beginPath();
  ctx.arc(cx, cy, r - border / 2, 0, Math.PI * 2);
  ctx.lineWidth = border;
  ctx.strokeStyle = "rgba(255,255,255,0.9)";
  ctx.stroke();
}

/** Cor dominante (para partículas) a partir do avatar gerado. */
export function avatarColor(p: EngineParticipant): number {
  const hue = Number(/hsl\((\d+)/.exec(avatarGradient(p.username).from)?.[1] ?? 270);
  return Phaser.Display.Color.HSLToColor(hue / 360, 0.75, 0.6).color;
}

/** Carrega fotos com limite de concorrência e tempo; falhas viram avatar gerado. */
export async function loadPhotos(
  participants: EngineParticipant[],
  onProgress?: (done: number, total: number) => void,
): Promise<Map<number, HTMLImageElement>> {
  const photos = new Map<number, HTMLImageElement>();
  const jobs = participants.map((p, slot) => ({ slot, url: p.avatarUrl })).filter((j) => j.url);
  let done = 0;
  let cursor = 0;
  const worker = async () => {
    while (cursor < jobs.length) {
      const job = jobs[cursor++]!;
      const img = await new Promise<HTMLImageElement | null>((resolve) => {
        const el = new Image();
        el.crossOrigin = "anonymous";
        el.decoding = "async";
        const timer = setTimeout(() => resolve(null), 6000);
        el.onload = () => (clearTimeout(timer), resolve(el));
        el.onerror = () => (clearTimeout(timer), resolve(null));
        el.src = job.url!;
      });
      if (img) photos.set(job.slot, img);
      onProgress?.(++done, jobs.length);
    }
  };
  await Promise.all(Array.from({ length: Math.min(16, jobs.length) }, worker));
  return photos;
}

/**
 * Atlas único de miniaturas: milhares de bolinhas desenhadas a partir de UMA textura
 * (a GPU desenha tudo em poucos lotes). O tamanho da célula se adapta à quantidade.
 */
export function buildAvatarAtlas(
  scene: Phaser.Scene,
  participants: EngineParticipant[],
  photos: Map<number, HTMLImageElement>,
  /** Quem entra no atlas (padrão: todos). Com multidão, só quem chega até a fase com fotos. */
  slots: readonly number[] = participants.map((_, slot) => slot),
): { cell: number; frame: (slot: number) => string } {
  const n = slots.length;
  const cell = atlasCellSize(n);
  const perRow = Math.floor(ATLAS_SIZE / cell);
  const rows = Math.ceil(n / perRow);
  const height = Math.min(ATLAS_SIZE, Math.max(cell, rows * cell));

  if (scene.textures.exists(ATLAS_KEY)) scene.textures.remove(ATLAS_KEY);
  const tex = scene.textures.createCanvas(ATLAS_KEY, ATLAS_SIZE, height)!;
  const ctx = tex.getContext();
  for (let k = 0; k < n; k++) {
    const slot = slots[k]!;
    const x = (k % perRow) * cell;
    const y = Math.floor(k / perRow) * cell;
    drawAvatar(ctx, participants[slot]!, x, y, cell, photos.get(slot));
    tex.add(String(slot), 0, x, y, cell, cell);
  }
  tex.refresh();
  return { cell, frame: (slot) => String(slot) };
}

/** Versão em alta (para as últimas bolinhas e o pódio). */
export function hiResAvatar(
  scene: Phaser.Scene,
  p: EngineParticipant,
  slot: number,
  photo?: HTMLImageElement,
  size = 320,
): string {
  const key = `hi-${slot}`;
  if (scene.textures.exists(key)) return key;
  const tex = scene.textures.createCanvas(key, size, size)!;
  drawAvatar(tex.getContext(), p, 0, 0, size, photo);
  tex.refresh();
  return key;
}
