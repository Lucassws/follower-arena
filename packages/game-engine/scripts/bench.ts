/**
 * Mede desempenho e ritmo das partidas.
 *   npm run bench -w @follower-arena/game-engine -- 5000 45
 */
import { fakePeople } from "@follower-arena/shared";
import { ArenaSimulation, prepareRoster, TICK_RATE } from "../src";

const n = Number(process.argv[2] ?? 2000);
const battle = Number(process.argv[3] ?? 45);

for (const seed of [1, 2, 3]) {
  const roster = prepareRoster(
    fakePeople(n, seed).map((p) => ({ id: p.platform_user_id, username: p.username })),
    seed,
  );
  const sim = new ArenaSimulation(roster, { seed, battleSeconds: battle, obstacleCount: 6 });
  const t0 = performance.now();
  const checkpoints: string[] = [];
  let next = 0;
  while (!sim.finished) {
    if (sim.tick === next * TICK_RATE * 5) {
      checkpoints.push(`${next * 5}s:${sim.aliveCount}`);
      next++;
    }
    sim.step();
  }
  const ms = performance.now() - t0;
  const out = sim.outcome();
  const causes: Record<string, number> = {};
  for (const e of sim.eliminations) causes[e.cause] = (causes[e.cause] ?? 0) + 1;
  const final3 = out.finalThreeTick! / TICK_RATE;
  console.log(
    `seed ${seed}: ${n} bolinhas → ${out.durationSeconds.toFixed(1)}s de partida em ${(ms / 1000).toFixed(2)}s ` +
      `(${(ms / out.ticks).toFixed(2)} ms/passo) | top3 aos ${final3.toFixed(1)}s | causas ${JSON.stringify(causes)}`,
  );
  console.log(`  vivos: ${checkpoints.join("  ")}`);
}
