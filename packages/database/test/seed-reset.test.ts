/**
 * "npm run db:seed:reset" depois de rodar partidas de teste: apaga as partidas com participantes
 * fictícios (o pódio é permanente e bloqueava o reset), sem tocar nas partidas reais.
 */
import type { PGlite } from "@electric-sql/pglite";
import { ENGINE_VERSION, outcomeFingerprint, prepareRoster, simulateMatch } from "@follower-arena/game-engine";
import { beforeEach, describe, expect, it } from "vitest";
import { createTestDb } from "./pglite";

let db: PGlite;
let accountId: string;

async function one<T>(sql: string, params: unknown[] = []): Promise<T> {
  const { rows } = await db.query<T>(sql, params);
  return rows[0]!;
}

async function addFollowers(n: number, source: "seed" | "comment", prefix: string) {
  const out: { id: string; username: string }[] = [];
  for (let i = 0; i < n; i++) {
    out.push(
      await one(
        `insert into followers (social_account_id, platform_user_id, username, source, status)
         values ($1, $2, $3, $4, 'active') returning id, username`,
        [accountId, `${prefix}${i}`, `${prefix}user${i}`, source],
      ),
    );
  }
  return out;
}

/** Partida completa (congela, simula, grava pódio e job do vídeo), como o worker faz. */
async function playMatch(people: { id: string; username: string }[], seed: number, kind: "daily" | "manual") {
  const { id } = await one<{ id: string }>(
    "insert into matches (social_account_id, match_date, seed, kind) values ($1, '2026-12-05', $2, $3) returning id",
    [accountId, seed, kind],
  );
  const roster = prepareRoster(people, seed);
  await db.query("select start_match($1, $2::jsonb, $3)", [
    id,
    JSON.stringify(roster.map((f, slot) => ({ follower_id: f.id, slot, username: f.username, avatar_path: null }))),
    ENGINE_VERSION,
  ]);
  const o = simulateMatch(roster, { seed, battleSeconds: 10 });
  await db.query("select record_match_outcome($1, $2, $3, $4, $5, $6::jsonb)", [
    id,
    ENGINE_VERSION,
    o.ticks,
    Math.round(o.durationSeconds * 1000),
    outcomeFingerprint(o),
    JSON.stringify(o.standings.map((s) => ({ slot: s.slot, position: s.position, order: s.eliminatedOrder, tick: s.eliminatedTick, cause: s.cause }))),
  ]);
  await db.query("update render_jobs set video_path = $2 where match_id = $1", [id, `videos/${id}.mp4`]);
  await db.query("insert into jobs (social_account_id, kind, match_id, idempotency_key) values ($1, 'manual_match', $2, $3)", [accountId, id, `teste-${id}`]);
  return id;
}

const count = async (sql: string, params: unknown[] = []) => (await one<{ n: number }>(sql, params)).n;

beforeEach(async () => {
  db = await createTestDb();
  ({ id: accountId } = await one<{ id: string }>("select id from social_accounts where platform = 'instagram'"));
});

describe("reset_seed_data", () => {
  it("apaga as partidas de teste e os fictícios, e mantém as partidas e as pessoas reais", async () => {
    const fake = await addFollowers(20, "seed", "seed_");
    const real = await addFollowers(5, "comment", "r");
    const testMatch = await playMatch([...fake, ...real.slice(0, 2)], 7, "manual");
    const realMatch = await playMatch(real, 8, "daily");

    const videos = await db.transaction(async (tx) => {
      await tx.exec("set local role service_role");
      const { rows } = await tx.query<{ v: string[] }>("select reset_seed_data($1) v", [accountId]);
      return rows[0]!.v;
    });

    expect(videos).toEqual([`videos/${testMatch}.mp4`]);
    expect(await count("select count(*)::int n from matches where id = $1", [testMatch])).toBe(0);
    expect(await count("select count(*)::int n from jobs where match_id = $1", [testMatch])).toBe(0);
    expect(await count("select count(*)::int n from followers where source = 'seed'")).toBe(0);

    // O que é real continua intacto, inclusive o pódio permanente
    expect(await count("select count(*)::int n from matches where id = $1", [realMatch])).toBe(1);
    expect(await count("select count(*)::int n from match_results where match_id = $1", [realMatch])).toBe(3);
    expect(await count("select count(*)::int n from followers where source = 'comment'")).toBe(5);
  });

  it("sem partidas de teste, só apaga os fictícios", async () => {
    await addFollowers(3, "seed", "seed_");
    const { v } = await one<{ v: string[] }>("select reset_seed_data($1) v", [accountId]);
    expect(v).toEqual([]);
    expect(await count("select count(*)::int n from followers")).toBe(0);
  });

  it("o painel (authenticated) não pode executar", async () => {
    const { ok } = await one<{ ok: boolean }>(
      "select has_function_privilege('authenticated', 'public.reset_seed_data(uuid)', 'execute') ok",
    );
    expect(ok).toBe(false);
  });
});
