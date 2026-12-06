/**
 * Comparação de snapshots de seguidores.
 *
 * A aplicação definitiva no banco é feita por `apply_follower_snapshot` (atômica);
 * esta função espelha as mesmas regras para validar uma captura ANTES de enviá-la
 * e para exibir prévias no painel.
 */
export interface SnapshotEntry {
  /** Identificador único da conta na rede (chave principal, não o username). */
  platformUserId: string;
  username: string;
}

export interface SnapshotDiff<T extends SnapshotEntry = SnapshotEntry> {
  joined: T[];
  left: T[];
  stayed: T[];
  /** Usernames que mudaram para o mesmo ID. */
  renamed: Array<{ platformUserId: string; from: string; to: string }>;
  /** true quando as remoções foram suprimidas por captura incompleta. */
  removalsSuppressed: boolean;
}

export interface DiffOptions {
  /** Captura incompleta ou com falha: nunca remove ninguém. */
  isComplete: boolean;
}

export function diffSnapshots<T extends SnapshotEntry>(
  previous: readonly T[],
  current: readonly T[],
  { isComplete }: DiffOptions,
): SnapshotDiff<T> {
  const prevById = new Map(previous.map((e) => [e.platformUserId, e]));
  const currById = new Map<string, T>();
  for (const entry of current) {
    // Duplicatas dentro da mesma captura contam uma vez só.
    if (!currById.has(entry.platformUserId)) currById.set(entry.platformUserId, entry);
  }

  const joined: T[] = [];
  const stayed: T[] = [];
  const renamed: SnapshotDiff["renamed"] = [];

  for (const [id, entry] of currById) {
    const before = prevById.get(id);
    if (!before) {
      joined.push(entry);
      continue;
    }
    stayed.push(entry);
    if (before.username !== entry.username) {
      renamed.push({ platformUserId: id, from: before.username, to: entry.username });
    }
  }

  const left = isComplete ? [...prevById.values()].filter((e) => !currById.has(e.platformUserId)) : [];

  return { joined, left, stayed, renamed, removalsSuppressed: !isComplete };
}

export interface CaptureValidation {
  ok: boolean;
  reason?: string;
}

/**
 * Valida uma captura antes de ela poder remover participantes.
 * Uma captura que "perde" muita gente de uma vez quase sempre é uma captura quebrada.
 */
export function validateCapture(
  previousActiveCount: number,
  capturedCount: number,
  { maxRemovalRatio = 0.5, minItems = 1 }: { maxRemovalRatio?: number; minItems?: number } = {},
): CaptureValidation {
  if (capturedCount < minItems) {
    return { ok: false, reason: `captura com ${capturedCount} itens (mínimo ${minItems})` };
  }
  if (previousActiveCount > 0) {
    const dropRatio = (previousActiveCount - capturedCount) / previousActiveCount;
    if (dropRatio > maxRemovalRatio) {
      return {
        ok: false,
        reason: `queda de ${Math.round(dropRatio * 100)}% em relação aos ativos (limite ${Math.round(maxRemovalRatio * 100)}%)`,
      };
    }
  }
  return { ok: true };
}
