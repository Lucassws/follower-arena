import { prepareRoster, type EngineParticipant } from "@follower-arena/game-engine";
import { fakePeople, generateSeed, parseTheme, type Theme } from "@follower-arena/shared";

/** Tudo que o jogo precisa para rodar uma partida. */
export interface GameOptions {
  /** Já na ordem dos slots (prepareRoster). */
  participants: EngineParticipant[];
  seed: number;
  speed: number;
  obstacleCount: number;
  battleSeconds: number;
  /** Usernames aparecem quando restam até esta quantidade. */
  labelThreshold: number;
  sound: boolean;
  volume: number; // 0..1
  platformLabel: string;
  handle: string;
  keyword: string;
  introText: string;
  championText: string;
  outroText: string;
  /** Tema visual (só o desenho e o som: a física é a mesma). */
  theme: Theme;
}

declare global {
  interface Window {
    /** Partida injetada pelo servidor (renderização de vídeo, Fase 3). */
    __ARENA_MATCH__?: Partial<GameOptions> & {
      participants: (EngineParticipant & { slot?: number })[];
      /** Multidão: total de participantes; `participants` traz só quem chega à fase com fotos. */
      participantCount?: number;
    };
  }
}

/** Quem não chega à fase com fotos vira só um pontinho: não precisa de nome. */
const ANONYMOUS: EngineParticipant = { id: "", username: "" };

function expandParticipants(m: NonNullable<Window["__ARENA_MATCH__"]>): EngineParticipant[] {
  if (m.participantCount === undefined) return m.participants;
  const list = new Array<EngineParticipant>(m.participantCount).fill(ANONYMOUS);
  for (const p of m.participants) list[p.slot!] = p;
  return list;
}

const num = (v: string | null, fallback: number) => (v !== null && v !== "" && Number.isFinite(Number(v)) ? Number(v) : fallback);

/**
 * Lê as opções: partida injetada pelo servidor ou parâmetros da URL com participantes fictícios.
 *   /?n=2000&seed=123&speed=1&obstacles=6&battle=45&sound=1&volume=70&theme=natal (ou anonovo)
 */
export function readOptions(): GameOptions {
  const q = new URLSearchParams(location.search);
  const injected = window.__ARENA_MATCH__;
  const seed = injected?.seed ?? num(q.get("seed"), generateSeed());

  const participants =
    (injected && expandParticipants(injected)) ??
    prepareRoster(
      fakePeople(Math.max(1, Math.min(1_000_000, num(q.get("n"), 1500))), seed).map((p) => ({
        id: p.platform_user_id,
        username: p.username,
      })),
      seed,
    );

  return {
    participants,
    seed,
    speed: injected?.speed ?? num(q.get("speed"), 1),
    obstacleCount: injected?.obstacleCount ?? num(q.get("obstacles"), 6),
    battleSeconds: injected?.battleSeconds ?? num(q.get("battle"), 45),
    labelThreshold: injected?.labelThreshold ?? Math.max(0, Math.min(5000, num(q.get("labels"), 250))),
    sound: injected?.sound ?? q.get("sound") !== "0",
    volume: injected?.volume ?? num(q.get("volume"), 70) / 100,
    platformLabel: injected?.platformLabel ?? "Instagram",
    handle: injected?.handle ?? q.get("handle") ?? "seu_perfil",
    keyword: injected?.keyword ?? q.get("keyword") ?? "ARENA",
    introText: injected?.introText ?? "HOJE: {participantes} SEGUIDORES NA ARENA!",
    championText: injected?.championText ?? "PARABÉNS AO CAMPEÃO!",
    outroText: injected?.outroText ?? "Quer participar da próxima batalha? Comente {palavra} no nosso último post!",
    theme: parseTheme(injected?.theme ?? { natal: "christmas", anonovo: "newyear" }[q.get("theme") ?? ""] ?? q.get("theme")),
  };
}
