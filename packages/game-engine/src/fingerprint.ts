import type { MatchOutcome } from "./types";

/**
 * "Impressão digital" da classificação completa (qual slot ficou em que posição e quando saiu).
 * Servidor e vídeo precisam chegar ao mesmo número; se não chegarem, o vídeo é descartado.
 * Usa o slot (não o ID): o navegador não precisa receber a lista inteira de participantes,
 * e o cálculo é em fluxo (sem montar um texto gigante com 1 milhão de linhas).
 */
export function outcomeFingerprint(outcome: Pick<MatchOutcome, "standings">): number {
  let h = 0x811c9dc5;
  const mix = (v: number) => {
    // FNV-1a sobre os 4 bytes do número
    for (let k = 0; k < 4; k++) {
      h ^= (v >>> (k * 8)) & 0xff;
      h = Math.imul(h, 0x01000193);
    }
  };
  for (const s of outcome.standings) {
    mix(s.slot);
    mix(s.position);
    mix(s.eliminatedTick ?? 0xffffffff);
  }
  return h >>> 0;
}
