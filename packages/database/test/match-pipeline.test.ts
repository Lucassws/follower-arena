/**
 * Registro das partidas (Fase 3): start_match() + record_match_outcome() com o motor de verdade.
 */
import type { PGlite } from "@electric-sql/pglite";
import { ENGINE_VERSION, outcomeFingerprint, prepareRoster, simulateMatch, type MatchOutcome } from "@follower-arena/game-engine";
import { beforeEach, describe, expect, it } from "vitest";
import { asUser, createTestDb } from "./pglite";

let db: PGlite;
let accountId: string;

async function one<T>(sql: string, params: unknown[] = []): Promise<T> {
  const { rows } = await db.query<T>(sql, params);
  return rows[0]!;
}

async function addFollowers(n: number, status = "active", prefix = "u"): Promise<{ id: string; username: string }[]> {
  const out = [];
  for (let i = 0; i < n; i++) {
    out.push(
      await one<{ id: string; username: string }>(
        `insert into followers (social_account_id, platform_user_id, username, source, status)
         values ($1, $2, $3, 'seed', $4) returning id, username`,
        [accountId, `${prefix}${i}`, `${prefix}_${i}`, status],
      ),
    );
  }
  return out;
}

const createMatch = (seed = 42) =>
  one<{ id: string }>("insert into matches (social_account_id, match_date, seed) values ($1, '2026-12-05', $2) returning id", [
    accountId,
    seed,
  ]);

const rosterPayload = (list: { id: string; username: string }[]) =>
  JSON.stringify(list.map((f, slot) => ({ follower_id: f.id, slot, username: f.username, avatar_path: null })));

const startMatch = (matchId: string, payload: string) =>
  one<{ start_match: number }>("select start_match($1, $2::jsonb, $3)", [matchId, payload, ENGINE_VERSION]);

const standings = (o: MatchOutcome) =>
  JSON.stringify(o.standings.map((s) => ({ slot: s.slot, position: s.position, order: s.eliminatedOrder, tick: s.eliminatedTick, cause: s.cause })));

const record = (matchId: string, o: MatchOutcome, fingerprint = outcomeFingerprint(o), payload = standings(o)) =>
  one<{ record_match_outcome: string }>("select record_match_outcome($1, $2, $3, $4, $5, $6::jsonb)", [
    matchId,
    ENGINE_VERSION,
    o.ticks,
    Math.round(o.durationSeconds * 1000),
    fingerprint,
    payload,
  ]);

/** Fluxo do worker: sorteia a ordem, congela e calcula. */
async function playMatch(seed = 42) {
  const followers = await addFollowers(40);
  await addFollowers(3, "inactive", "x");
  const { id } = await createMatch(seed);
  const roster = prepareRoster(followers, seed);
  await startMatch(id, rosterPayload(roster));
  const outcome = simulateMatch(roster, { seed, battleSeconds: 15 });
  return { id, roster, outcome };
}

beforeEach(async () => {
  db = await createTestDb();
  ({ id: accountId } = await one<{ id: string }>("select id from social_accounts where platform = 'instagram'"));
});

describe("start_match", () => {
  it("congela os participantes e inicia a partida", async () => {
    const { id, roster } = await playMatch();
    const m = await one<{ status: string; participant_count: number; engine_version: string }>(
      "select status, participant_count, engine_version from matches where id = $1",
      [id],
    );
    expect(m).toMatchObject({ status: "running", participant_count: 40, engine_version: ENGINE_VERSION });
    const { rows } = await db.query<{ follower_id: string }>("select follower_id from match_participants where match_id = $1 order by slot", [id]);
    expect(rows.map((r) => r.follower_id)).toEqual(roster.map((f) => f.id));
  });

  it("é idempotente: chamar de novo não muda a lista congelada", async () => {
    const { id } = await playMatch();
    const other = await addFollowers(2, "active", "late");
    await expect(startMatch(id, rosterPayload(other))).resolves.toEqual({ start_match: 40 });
    expect((await one<{ n: number }>("select count(*)::int n from match_participants where match_id = $1", [id])).n).toBe(40);
  });

  it("recusa participante inativo ou de outra arena, sem gravar nada", async () => {
    const active = await addFollowers(3);
    const [inactive] = await addFollowers(1, "inactive", "x");
    const { id: tiktok } = await one<{ id: string }>("insert into social_accounts (platform, handle) values ('tiktok', 'tt') returning id");
    const tt = await one<{ id: string; username: string }>(
      "insert into followers (social_account_id, platform_user_id, username, source, status) values ($1, 't1', 'tt_1', 'seed', 'active') returning id, username",
      [tiktok],
    );
    const { id } = await createMatch();
    await expect(startMatch(id, rosterPayload([...active, inactive!]))).rejects.toThrow(/inválida/);
    await expect(startMatch(id, rosterPayload([...active, tt]))).rejects.toThrow(/inválida/);
    await expect(startMatch(id, "[]")).rejects.toThrow(/sem participantes/);
    const m = await one<{ status: string; n: number }>(
      "select status, (select count(*)::int from match_participants where match_id = m.id) n from matches m where id = $1",
      [id],
    );
    expect(m).toEqual({ status: "scheduled", n: 0 });
  });
});

describe("record_match_outcome", () => {
  it("grava classificação, pódio permanente e cria o job do vídeo", async () => {
    const { id, outcome } = await playMatch();
    const { record_match_outcome: jobId } = await record(id, outcome);
    expect(jobId).toBeTruthy();

    const m = await one<{ status: string; result_fingerprint: string; ticks: number }>(
      "select status, result_fingerprint, ticks from matches where id = $1",
      [id],
    );
    expect(m.status).toBe("simulated");
    expect(Number(m.result_fingerprint)).toBe(outcomeFingerprint(outcome));
    expect(m.ticks).toBe(outcome.ticks);

    const { rows: podium } = await db.query<{ follower_id: string }>(
      "select follower_id from match_results where match_id = $1 order by position",
      [id],
    );
    expect(podium.map((r) => r.follower_id)).toEqual(outcome.podium);

    const champion = await one<{ final_position: number; eliminated_order: number | null; elimination_cause: string | null }>(
      "select final_position, eliminated_order, elimination_cause from match_participants where match_id = $1 and follower_id = $2",
      [id, outcome.podium[0]],
    );
    expect(champion).toEqual({ final_position: 1, eliminated_order: null, elimination_cause: null });
    const first = await one<{ final_position: number; elimination_cause: string }>(
      "select final_position, elimination_cause from match_participants where match_id = $1 and eliminated_order = 1",
      [id],
    );
    expect(first.final_position).toBe(40);
    expect(["fell", "spike"]).toContain(first.elimination_cause);

    const job = await one<{ id: string; status: string }>("select id, status from render_jobs where match_id = $1", [id]);
    expect(job).toEqual({ id: jobId, status: "queued" });
  });

  it("repetir com o mesmo resultado é seguro; resultado diferente é recusado", async () => {
    const { id, outcome } = await playMatch();
    const first = await record(id, outcome);
    await expect(record(id, outcome)).resolves.toEqual(first);
    await expect(record(id, outcome, outcomeFingerprint(outcome) ^ 1)).rejects.toThrow(/outro resultado/);
    expect((await one<{ n: number }>("select count(*)::int n from match_results where match_id = $1", [id])).n).toBe(3);
  });

  it("recusa classificação incompleta ou com posições repetidas", async () => {
    const { id, outcome } = await playMatch();
    const list = JSON.parse(standings(outcome)) as { slot: number; position: number }[];
    await expect(record(id, outcome, undefined, JSON.stringify(list.slice(1)))).rejects.toThrow(/inválida/);
    const dup = list.map((s, i) => (i === 1 ? { ...s, position: list[0]!.position } : s));
    await expect(record(id, outcome, undefined, JSON.stringify(dup))).rejects.toThrow(/inválida/);
    expect((await one<{ status: string }>("select status from matches where id = $1", [id])).status).toBe("running");
  });

  it("só grava partida que foi iniciada", async () => {
    const { id } = await createMatch();
    const fake = simulateMatch([{ id: "a", username: "a" }, { id: "b", username: "b" }], { seed: 1 });
    await expect(record(id, fake)).rejects.toThrow(/não está em andamento/);
  });
});

describe("permissões", () => {
  it("o painel (usuário logado) não executa as funções do worker", async () => {
    const adminId = "00000000-0000-0000-0000-00000000000a";
    await db.query("insert into auth.users (id, email) values ($1, 'a@a.com')", [adminId]);
    await db.query("insert into admin_users (user_id, email) values ($1, 'a@a.com')", [adminId]);
    const { id } = await createMatch();
    await expect(asUser(db, adminId, (tx) => tx.query("select start_match($1, '[]'::jsonb, '1')", [id]))).rejects.toThrow(
      /permission denied/,
    );
    // mas pode ajustar a partir de quando os nomes aparecem
    await asUser(db, adminId, (tx) =>
      tx.query("update application_settings set label_threshold = 300 where social_account_id = $1", [accountId]),
    );
    expect((await one<{ label_threshold: number }>("select label_threshold from application_settings")).label_threshold).toBe(300);
  });
});
