/**
 * Carga (Fase 6): a partida diária com 20.000 participantes, do congelamento da lista ao
 * registro do resultado, no banco de verdade (migrações reais no PGlite) e com o motor de verdade.
 */
import type { PGlite } from "@electric-sql/pglite";
import { ENGINE_VERSION, outcomeFingerprint, prepareRoster, simulateMatch } from "@follower-arena/game-engine";
import { beforeAll, describe, expect, it } from "vitest";
import { createTestDb } from "./pglite";

const N = 20_000;
let db: PGlite;

async function one<T>(sql: string, params: unknown[] = []): Promise<T> {
  const { rows } = await db.query<T>(sql, params);
  return rows[0]!;
}

beforeAll(async () => {
  db = await createTestDb();
}, 120_000);

describe(`partida com ${N.toLocaleString("pt-BR")} participantes`, () => {
  it("congela a lista, grava a classificação e cria o job do vídeo", async () => {
    const { id: accountId } = await one<{ id: string }>("select id from social_accounts where platform = 'instagram'");
    await db.query(
      `insert into followers (social_account_id, platform_user_id, username, source, status)
       select $1, 'u' || g, 'user_' || g, 'seed', 'active' from generate_series(1, $2) g`,
      [accountId, N],
    );
    const { rows: followers } = await db.query<{ id: string; username: string }>(
      "select id, username from followers where social_account_id = $1",
      [accountId],
    );
    expect(followers).toHaveLength(N);

    const seed = 2026;
    const { id: matchId } = await one<{ id: string }>(
      "insert into matches (social_account_id, match_date, seed) values ($1, '2026-12-05', $2) returning id",
      [accountId, seed],
    );
    const roster = prepareRoster(followers, seed);

    let started = performance.now();
    const payload = JSON.stringify(roster.map((f, slot) => ({ follower_id: f.id, slot, username: f.username, avatar_path: null })));
    await expect(one("select start_match($1, $2::jsonb, $3) n", [matchId, payload, ENGINE_VERSION])).resolves.toEqual({ n: N });
    const startMs = performance.now() - started;

    const outcome = simulateMatch(roster, { seed, battleSeconds: 20 });
    expect(outcome.standings).toHaveLength(N);

    started = performance.now();
    const standings = JSON.stringify(
      outcome.standings.map((s) => ({ slot: s.slot, position: s.position, order: s.eliminatedOrder, tick: s.eliminatedTick, cause: s.cause })),
    );
    const { job } = await one<{ job: string }>("select record_match_outcome($1, $2, $3, $4, $5, $6::jsonb) job", [
      matchId,
      ENGINE_VERSION,
      outcome.ticks,
      Math.round(outcome.durationSeconds * 1000),
      outcomeFingerprint(outcome),
      standings,
    ]);
    const recordMs = performance.now() - started;
    expect(job).toBeTruthy();

    const check = await one<{ placed: number; positions: number; champion: string }>(
      `select count(*) filter (where final_position is not null)::int placed,
              count(distinct final_position)::int positions,
              (select follower_id from match_results where match_id = $1 and position = 1) champion
         from match_participants where match_id = $1`,
      [matchId],
    );
    expect(check).toEqual({ placed: N, positions: N, champion: outcome.podium[0] });

    // No PGlite (WASM, 1 núcleo) é bem mais lento que no Postgres do Supabase; serve de teto
    console.log(`[carga] start_match ${(startMs / 1000).toFixed(1)}s, record_match_outcome ${(recordMs / 1000).toFixed(1)}s`);
    expect(startMs).toBeLessThan(60_000);
    expect(recordMs).toBeLessThan(60_000);
  }, 300_000);
});
