/**
 * Ritmo das partidas em vários tamanhos de arena: quanto dura (alvo = battleSeconds) e
 * quando sobram os 3 finalistas.
 *   npx tsx packages/game-engine/scripts/pacing.ts [battleSeconds] [seeds]
 */
import { fakePeople } from "@follower-arena/shared";
import { ArenaSimulation, prepareRoster, TICK_RATE } from "../src";

const battle = Number(process.argv[2] ?? 44);
const seeds = Number(process.argv[3] ?? 20);
const sizes = process.argv[4] ? process.argv[4].split(",").map(Number) : [2, 3, 4, 5, 8, 10, 15, 30, 60, 100, 300, 1000];

const q = (xs: number[], p: number) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(p * xs.length))]!;

console.log(`alvo ${battle}s, ${seeds} seeds por tamanho\n`);
console.log("     n |  duração mín / mediana / máx | 3 finalistas (mediana)");
for (const n of sizes) {
  const durations: number[] = [];
  const top3: number[] = [];
  const events: Record<string, number> = {};
  const causes: Record<string, number> = {};
  for (let seed = 1; seed <= seeds; seed++) {
    const roster = prepareRoster(
      fakePeople(n, seed).map((p) => ({ id: p.platform_user_id, username: p.username })),
      seed,
    );
    const sim = new ArenaSimulation(roster, { seed, battleSeconds: battle, obstacleCount: 6 });
    while (!sim.finished) { const r = sim.step(); for (const e of r.events) if (e.phase !== "end") events[`${e.kind}:${e.phase}`] = (events[`${e.kind}:${e.phase}`] ?? 0) + 1; }
    for (const e of sim.eliminations) causes[e.cause] = (causes[e.cause] ?? 0) + 1;
    const out = sim.outcome();
    durations.push(out.durationSeconds);
    top3.push((out.finalThreeTick ?? 0) / TICK_RATE);
  }
  console.log(
    `${String(n).padStart(6)} | ${q(durations, 0).toFixed(1).padStart(6)} / ${q(durations, 0.5).toFixed(1).padStart(6)} / ` +
      `${q(durations, 0.999).toFixed(1).padStart(6)}s      | ${q(top3, 0.5).toFixed(1)}s | ${JSON.stringify(causes)} ${JSON.stringify(events)}`,
  );
}
