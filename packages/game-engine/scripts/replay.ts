/**
 * Reproduz uma partida com participantes fictícios e imprime o resultado.
 * Serve para conferir que navegador e servidor chegam ao mesmo pódio.
 *   npm run replay -w @follower-arena/game-engine -- <n> <seed> <battleSeconds> [speed] [obstacles]
 */
import { fakePeople } from "@follower-arena/shared";
import { outcomeFingerprint, prepareRoster, simulateMatch } from "../src";

const [n = 2000, seed = 42, battle = 45, speed = 1, obstacles = 6] = process.argv.slice(2).map(Number);
const roster = prepareRoster(
  fakePeople(n, seed).map((p) => ({ id: p.platform_user_id, username: p.username })),
  seed,
);
const o = simulateMatch(roster, { seed, speed, obstacleCount: obstacles, battleSeconds: battle });
console.log(
  JSON.stringify({
    podium: o.podium,
    ticks: o.ticks,
    duration: o.durationSeconds,
    last10: o.standings.slice(0, 10).map((s) => s.id),
    // Impressão digital da classificação completa (compare com o navegador)
    fingerprint: outcomeFingerprint(o),
  }),
);
