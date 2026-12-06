import { hashString } from "@follower-arena/shared";
import type { MatchOutcome } from "./types";

/**
 * "Impressão digital" da classificação completa (quem ficou em que posição e quando saiu).
 * Servidor e vídeo precisam chegar ao mesmo número; se não chegarem, o vídeo é descartado.
 */
export function outcomeFingerprint(outcome: Pick<MatchOutcome, "standings">): number {
  return hashString(outcome.standings.map((s) => `${s.id}:${s.position}:${s.eliminatedTick}`).join("|")) >>> 0;
}
