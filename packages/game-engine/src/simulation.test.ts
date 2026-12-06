import { fakePeople } from "@follower-arena/shared";
import { describe, expect, it } from "vitest";
import { prepareRoster } from "./roster";
import { ArenaSimulation, PHOTO_LIMIT, simulateMatch, survivorsAt } from "./simulation";
import { TICK_RATE, type EngineParticipant } from "./types";

const people = (n: number, seed = 1): EngineParticipant[] =>
  fakePeople(n, seed).map((p) => ({ id: p.platform_user_id, username: p.username }));

describe("prepareRoster", () => {
  it("é reproduzível e independe da ordem de entrada", () => {
    const list = people(50);
    const a = prepareRoster(list, 42).map((p) => p.id);
    const b = prepareRoster([...list].reverse(), 42).map((p) => p.id);
    expect(a).toEqual(b);
    expect(prepareRoster(list, 43).map((p) => p.id)).not.toEqual(a);
  });

  it("respeita o máximo de participantes", () => {
    expect(prepareRoster(people(100), 1, 30)).toHaveLength(30);
  });

  it("posição inicial é sorteada: veteranos e novatos não ficam agrupados", () => {
    // Lista na ordem de entrada (os primeiros são os mais antigos)
    const joined = people(2000);
    const oldest = new Set(joined.slice(0, 1000).map((p) => p.id));
    for (const seed of [1, 2, 3]) {
      const roster = prepareRoster(joined, seed);
      const sim = new ArenaSimulation(roster, { seed });
      let oldDist = 0;
      let newDist = 0;
      let oldNearCenter = 0;
      roster.forEach((p, slot) => {
        const d = Math.hypot(sim.x[slot]! - 540, sim.y[slot]! - 1010);
        if (oldest.has(p.id)) {
          oldDist += d;
          if (slot < 500) oldNearCenter++; // os 500 primeiros slots ficam no miolo da arena
        } else newDist += d;
      });
      // Distância média ao centro praticamente igual para os dois grupos
      expect(Math.abs(oldDist - newDist) / 1000).toBeLessThan(15);
      // No miolo, cerca de metade é veterana (sem sorteio seriam 500 de 500)
      expect(oldNearCenter).toBeGreaterThan(200);
      expect(oldNearCenter).toBeLessThan(300);
    }
  });
});

describe("simulação", () => {
  it("é determinística: mesma seed, mesmo resultado (posição por posição)", () => {
    const roster = prepareRoster(people(300), 7);
    const a = simulateMatch(roster, { seed: 7, obstacleCount: 6, battleSeconds: 20 });
    const b = simulateMatch(roster, { seed: 7, obstacleCount: 6, battleSeconds: 20 });
    expect(b).toEqual(a);
  });

  it("seeds diferentes geram partidas diferentes", () => {
    const roster = prepareRoster(people(300), 7);
    const a = simulateMatch(roster, { seed: 7, battleSeconds: 20 });
    const b = simulateMatch(roster, { seed: 8, battleSeconds: 20 });
    expect(b.standings.map((s) => s.id)).not.toEqual(a.standings.map((s) => s.id));
  });

  it("determina exatamente um campeão e um pódio de 3 pessoas diferentes", () => {
    const roster = prepareRoster(people(200), 3);
    const out = simulateMatch(roster, { seed: 3, battleSeconds: 15 });
    expect(out.podium).toHaveLength(3);
    expect(new Set(out.podium).size).toBe(3);
    const positions = out.standings.map((s) => s.position).sort((a, b) => a - b);
    expect(positions).toEqual(Array.from({ length: 200 }, (_, i) => i + 1));
    expect(out.standings.filter((s) => s.eliminatedOrder === null)).toHaveLength(1);
    expect(out.finalThreeTick).not.toBeNull();
  });

  it("termina perto da duração-alvo", () => {
    const roster = prepareRoster(people(1000), 11);
    const out = simulateMatch(roster, { seed: 11, battleSeconds: 30 });
    expect(out.durationSeconds).toBeGreaterThan(30 * 0.6);
    expect(out.durationSeconds).toBeLessThan(30 + 25);
  });

  it("funciona com poucos participantes", () => {
    expect(simulateMatch(people(1), { seed: 1 }).podium).toHaveLength(1);
    const two = simulateMatch(people(2), { seed: 1, battleSeconds: 10 });
    expect(two.podium).toHaveLength(2);
    const three = simulateMatch(people(3), { seed: 1, battleSeconds: 10 });
    expect(three.finalThreeTick).toBe(0);
    expect(three.podium).toHaveLength(3);
  });

  it("nenhuma bolinha escapa da física (sem NaN, dentro do mundo)", () => {
    const sim = new ArenaSimulation(prepareRoster(people(500), 5), { seed: 5, obstacleCount: 12, battleSeconds: 15 });
    for (let t = 0; t < 10 * TICK_RATE && !sim.finished; t++) {
      sim.step();
      for (const i of sim.aliveSlots()) {
        expect(Number.isFinite(sim.x[i]!) && Number.isFinite(sim.y[i]!)).toBe(true);
      }
    }
  });

  it("aguenta milhares de participantes em tempo hábil", () => {
    const roster = prepareRoster(people(5000), 99);
    const started = performance.now();
    const out = simulateMatch(roster, { seed: 99, battleSeconds: 45 });
    const seconds = (performance.now() - started) / 1000;
    expect(out.podium).toHaveLength(3);
    // ~45s de partida (2.700 passos) com 5.000 bolinhas precisa rodar bem mais rápido que tempo real
    expect(seconds).toBeLessThan(30);
  }, 120_000);
});

describe("ritmo em todos os tamanhos de arena", () => {
  // Arenas pequenas também precisam durar perto do alvo (antes, 2 pessoas acabavam em 4 s)
  const T = 30;
  for (const n of [2, 3, 5, 10, 30, 100, 1000]) {
    it(`${n} participantes: termina sozinha, perto de ${T}s`, () => {
      const durations: number[] = [];
      for (let seed = 1; seed <= 6; seed++) {
        const out = simulateMatch(prepareRoster(people(n, seed), seed), { seed, battleSeconds: T, obstacleCount: 6 });
        expect(out.podium).toHaveLength(Math.min(3, n));
        durations.push(out.durationSeconds);
      }
      durations.sort((a, b) => a - b);
      const median = durations[Math.floor(durations.length / 2)]!;
      expect(median).toBeGreaterThan(T * 0.75);
      expect(median).toBeLessThan(T * 1.3);
      expect(durations[0]).toBeGreaterThan(T * 0.5);
    }, 60_000);
  }
});

describe("Arena 2.0: vida, eventos e multidões", () => {
  const run = (n: number, seed: number) => {
    const sim = new ArenaSimulation(prepareRoster(people(n, seed), seed), { seed, battleSeconds: 30 });
    const kinds = new Set<string>();
    const phases = new Set<string>();
    let healed = 0;
    while (!sim.finished) {
      const before = Float64Array.from(sim.hp);
      const res = sim.step();
      for (const e of res.events) {
        kinds.add(e.kind);
        phases.add(`${e.kind}:${e.phase}`);
        if (e.phase === "pickup") {
          expect(e.slot).toBeDefined();
          if (sim.hp[e.slot!]! > before[e.slot!]!) healed++;
        }
      }
      for (let i = 0; i < sim.n; i++) if (sim.alive[i]) expect(sim.hp[i]).toBeLessThanOrEqual(100);
    }
    return { sim, kinds, phases, healed };
  };

  it("eventos aparecem, a bomba explode, o coração cura e há nocautes", () => {
    const kinds = new Set<string>();
    const phases = new Set<string>();
    let healed = 0;
    let knockouts = 0;
    for (const seed of [1, 2, 3, 4]) {
      const r = run(60, seed);
      r.kinds.forEach((k) => kinds.add(k));
      r.phases.forEach((p) => phases.add(p));
      healed += r.healed;
      knockouts += r.sim.eliminations.filter((e) => e.cause === "knockout").length;
    }
    for (const k of ["bomb", "blackhole", "heart", "spinner", "shrink"]) expect(kinds).toContain(k);
    expect(phases).toContain("bomb:explode");
    expect(healed).toBeGreaterThan(0);
    expect(knockouts).toBeGreaterThan(0);
  });

  it("eventos são reproduzíveis: mesma seed, mesma partida", () => {
    const a = run(40, 7);
    const b = run(40, 7);
    expect(a.sim.outcome().standings.map((s) => s.id)).toEqual(b.sim.outcome().standings.map((s) => s.id));
    expect([...a.phases]).toEqual([...b.phases]);
  });

  it("a arena fecha e ninguém fica fora dela", () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const sim = new ArenaSimulation(prepareRoster(people(30, seed), seed), { seed, battleSeconds: 30 });
      let shrunk = false;
      while (!sim.finished) {
        const res = sim.step();
        if (res.events.some((e) => e.kind === "shrink")) shrunk = true;
        for (let i = 0; i < sim.n; i++) {
          if (sim.alive[i] !== 1) continue;
          const d = Math.hypot(sim.x[i]! - 540, sim.y[i]! - 1010);
          // dentro da arena (ou atravessando a abertura, no máximo o próprio raio para fora)
          expect(d).toBeLessThanOrEqual(sim.arenaRadius + sim.r[i]! + 1e-6);
        }
      }
      if (shrunk) expect(sim.arenaRadius).toBeLessThan(500);
    }
  });

  it("multidão de 100 mil: termina no ritmo, com um campeão", () => {
    const n = 100_000;
    const roster = prepareRoster(people(n, 3), 3);
    const out = simulateMatch(roster, { seed: 3, battleSeconds: 44 });
    expect(out.participantCount).toBe(n);
    expect(out.standings[0]!.eliminatedOrder).toBeNull();
    expect(out.durationSeconds).toBeGreaterThan(44 * 0.6);
    expect(out.durationSeconds).toBeLessThan(44 * 1.4);
    // Só as fotos de quem chega à fase com fotos precisam ser baixadas; o pódio está entre elas
    const keep = new Set(survivorsAt(roster, { seed: 3, battleSeconds: 44 }));
    expect(keep.size).toBeLessThanOrEqual(PHOTO_LIMIT);
    for (const s of out.standings.slice(0, 3)) expect(keep).toContain(s.slot);
  }, 180_000);
});