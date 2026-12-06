/** Lado da textura única com as miniaturas (seguro em praticamente todas as GPUs). */
export const ATLAS_SIZE = 4096;

/**
 * Maior célula (até 64 px) em que todos cabem numa textura de 4096×4096.
 * 4.096 → 64 px, 5.329 → 56 px, 16.384 → 32 px, 20.000 → 28 px.
 */
export function atlasCellSize(n: number): number {
  for (const cell of [64, 56, 48, 40, 32, 28, 24, 20, 16]) {
    const perRow = Math.floor(ATLAS_SIZE / cell);
    if (perRow * perRow >= n) return cell;
  }
  throw new Error(`Participantes demais para o atlas: ${n}`);
}