/**
 * Regras puras do worker (sem banco, sem navegador): fáceis de testar.
 */
import { fileURLToPath } from "node:url";
import { existsSync } from "node:fs";
import type { ApplicationSettingsRow, Json } from "@follower-arena/database";
import type { MatchOutcome } from "@follower-arena/game-engine";
import { parseTheme, resolveTheme, type Theme } from "@follower-arena/shared";

export const ROOT_DIR = fileURLToPath(new URL("../../../", import.meta.url));
export const GAME_DIST_DIR = fileURLToPath(new URL("../../game/dist/", import.meta.url));

/** Carrega o .env da raiz do projeto (se existir). */
export function loadRootEnv(): void {
  const path = `${ROOT_DIR}.env`;
  if (existsSync(path)) process.loadEnvFile(path);
}

/**
 * Tempo do vídeo que não é batalha: introdução e contagem (~4,4 s), comemoração do campeão (1,5 s)
 * e pódio com chamada final (~10 s). Medido nos vídeos de teste.
 */
export const VIDEO_OVERHEAD_SECONDS = 16;

/** Tudo que define uma partida e o vídeo dela. Fica salvo em matches.settings_snapshot. */
export interface MatchSettings {
  speed: number;
  obstacleCount: number;
  battleSeconds: number;
  maxParticipants: number;
  labelThreshold: number;
  sound: boolean;
  volume: number; // 0..1
  keyword: string;
  introText: string;
  championText: string;
  outroText: string;
  /** Tema visual do vídeo (o tema ligado quando a partida foi criada). */
  theme: Theme;
}

/** `date` = dia da partida (AAAA-MM-DD): escolhe o tema da agenda. */
export function matchSettingsFrom(s: ApplicationSettingsRow, date?: string): MatchSettings {
  return {
    speed: Number(s.game_speed),
    obstacleCount: s.obstacle_count,
    battleSeconds: Math.max(15, s.video_duration_seconds - VIDEO_OVERHEAD_SECONDS),
    maxParticipants: s.max_participants,
    labelThreshold: s.label_threshold,
    sound: s.sound_enabled,
    volume: s.sound_volume / 100,
    keyword: s.entry_keyword,
    introText: s.intro_text,
    championText: s.champion_text,
    outroText: s.outro_text,
    theme: resolveTheme(s.visual_theme, date),
  };
}

/** Lê o snapshot salvo (aceita snapshots antigos sem algum campo). */
export function readMatchSettings(snapshot: Json): MatchSettings {
  const o = (snapshot && typeof snapshot === "object" && !Array.isArray(snapshot) ? snapshot : {}) as Record<string, unknown>;
  const num = (k: string, d: number) => (typeof o[k] === "number" ? (o[k] as number) : d);
  const str = (k: string, d: string) => (typeof o[k] === "string" ? (o[k] as string) : d);
  return {
    speed: num("speed", 1),
    obstacleCount: num("obstacleCount", 6),
    battleSeconds: num("battleSeconds", 45),
    maxParticipants: num("maxParticipants", 5000),
    labelThreshold: num("labelThreshold", 250),
    sound: typeof o.sound === "boolean" ? o.sound : true,
    volume: num("volume", 0.7),
    keyword: str("keyword", "ARENA"),
    introText: str("introText", "HOJE: {participantes} SEGUIDORES NA ARENA!"),
    championText: str("championText", "PARABÉNS AO CAMPEÃO!"),
    outroText: str("outroText", "Quer participar da próxima batalha? Comente {palavra} no nosso último post!"),
    // Partidas antigas (antes dos temas) ficam com o visual normal
    theme: parseTheme(o.theme),
  };
}

/** Classificação no formato de record_match_outcome(). */
export function standingsPayload(outcome: MatchOutcome) {
  return outcome.standings.map((s) => ({
    slot: s.slot,
    position: s.position,
    order: s.eliminatedOrder,
    tick: s.eliminatedTick,
    cause: s.cause,
  }));
}

/** Caminho do vídeo no bucket: instagram/2026-12-05/<id>.mp4 */
export function videoPath(platform: string, matchDate: string, matchId: string): string {
  return `${platform}/${matchDate}/${matchId}.mp4`;
}
