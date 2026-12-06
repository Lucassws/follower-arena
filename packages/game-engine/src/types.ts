/**
 * Versão do motor. Mude sempre que a física mudar: partidas antigas guardam a versão
 * (matches.engine_version) e só são reproduzíveis com o motor da mesma versão.
 */
export const ENGINE_VERSION = "1.2.0";

/** Passos de simulação por segundo (fixo: é o que torna a partida reproduzível). */
export const TICK_RATE = 60;

/** Mundo em pixels do vídeo vertical 1080×1920. */
export const WORLD = {
  width: 1080,
  height: 1920,
  centerX: 540,
  centerY: 1010,
  arenaRadius: 500,
} as const;

export interface EngineParticipant {
  id: string;
  username: string;
  avatarUrl?: string | null;
}

export interface MatchConfig {
  /** Seed salva em matches.seed (0 … 2^32-1). */
  seed: number;
  /** Multiplicador de velocidade do jogo (0,25 … 3). */
  speed?: number;
  /** Quantidade de obstáculos (0 … 30). */
  obstacleCount?: number;
  /** Duração-alvo da batalha em segundos (sem introdução/pódio). */
  battleSeconds?: number;
}

export type ResolvedConfig = Required<MatchConfig>;

export type EliminationCause = "fell" | "spike";

export interface Elimination {
  tick: number;
  slot: number;
  /** 1 = primeiro eliminado. */
  order: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  cause: EliminationCause;
}

export type ImpactKind = "ball" | "bumper" | "spinner" | "spike" | "wall";

export interface Impact {
  x: number;
  y: number;
  /** Velocidade relativa do choque (px/s). */
  strength: number;
  kind: ImpactKind;
}

export type ObstacleKind = "bumper" | "spike" | "spinner";

export interface Obstacle {
  kind: ObstacleKind;
  x: number;
  y: number;
  /** Raio (bumper/spike) ou espessura (spinner). */
  radius: number;
  /** Meio comprimento da barra (spinner). */
  halfLength: number;
  angle: number;
  /** rad/s (spinner). */
  angularSpeed: number;
}

export interface StepResult {
  eliminations: Elimination[];
  impacts: Impact[];
  /** true no passo em que restaram 3. */
  reachedFinalThree: boolean;
  finished: boolean;
}

export interface Standing {
  id: string;
  username: string;
  slot: number;
  /** 1 = campeão. */
  position: number;
  eliminatedOrder: number | null;
  eliminatedTick: number | null;
  cause: EliminationCause | null;
}

export interface MatchOutcome {
  engineVersion: string;
  seed: number;
  participantCount: number;
  ticks: number;
  durationSeconds: number;
  finalThreeTick: number | null;
  /** IDs do 1º, 2º e 3º colocados (menos se houver menos de 3 participantes). */
  podium: string[];
  standings: Standing[];
}
