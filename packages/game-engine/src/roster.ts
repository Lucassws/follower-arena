import { createRng } from "@follower-arena/shared";

/**
 * Define quem joga e em que ordem (slot), de forma reproduzível:
 * ordena por ID (independe da ordem em que o banco devolveu), embaralha com a seed
 * e corta no máximo configurado. O índice no array resultante é o slot.
 */
export function prepareRoster<T extends { id: string }>(participants: readonly T[], seed: number, max = Infinity): T[] {
  const list = [...participants].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const rng = createRng((seed ^ 0x5bd1e995) >>> 0);
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [list[i], list[j]] = [list[j]!, list[i]!];
  }
  return list.slice(0, Math.min(list.length, max));
}
