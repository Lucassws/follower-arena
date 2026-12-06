/** Arena 2.0: causa "knockout", até 1 milhão de participantes e partidas gigantes (lista no Storage). */
import { describe, expect, it } from "vitest";
import { createTestDb } from "./pglite";

describe("migration da Arena 2.0", () => {
  it("aceita nocaute como causa e limita participantes a 1 milhão", async () => {
    const db = await createTestDb();
    const check = async (sql: string) => db.query(sql).then(() => true, () => false);
    expect(await check("update application_settings set max_participants = 1000000")).toBe(true);
    expect(await check("update application_settings set max_participants = 1000001")).toBe(false);
    const { rows } = await db.query<{ def: string }>(
      "select pg_get_constraintdef(oid) as def from pg_constraint where conname = 'match_participants_elimination_cause_check'",
    );
    expect(rows[0]!.def).toContain("knockout");
  });

  it("partida gigante: congela pelo arquivo e grava só os primeiros colocados", async () => {
    const db = await createTestDb();
    const one = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]!;
    const { id: acc } = await one<{ id: string }>("select id from social_accounts where platform = 'instagram'");
    const f: { id: string; username: string }[] = [];
    for (let i = 0; i < 6; i++) {
      f.push(
        await one(
          "insert into followers (social_account_id, platform_user_id, username, source, status) values ($1, $2, $3, 'seed', 'active') returning id, username",
          [acc, `g${i}`, `g_${i}`],
        ),
      );
    }
    const { id } = await one<{ id: string }>(
      "insert into matches (social_account_id, match_date, seed) values ($1, '2026-12-06', 7) returning id",
      [acc],
    );

    // Mais participantes do que ativos: recusa
    await expect(db.query("select start_match_large($1, 7, 'x/roster.json.gz', '2.0.0')", [id])).rejects.toThrow(/ativos/);
    await expect(one("select start_match_large($1, 6, $2, '2.0.0') n", [id, `${id}/roster.json.gz`])).resolves.toEqual({ n: 6 });

    const top = f.slice(0, 3).map((x, i) => ({
      follower_id: x.id,
      slot: i,
      username: x.username,
      avatar_path: null,
      position: i + 1,
      order: i === 0 ? null : 6 - i,
      tick: i === 0 ? null : 2000 - i,
      cause: i === 0 ? null : "knockout",
    }));
    const args = [id, "2.0.0", 2400, 40000, 12345, JSON.stringify(top), `${id}/standings.json.gz`];
    const sql = "select record_match_outcome_large($1, $2, $3, $4, $5, $6::jsonb, $7) job";

    // Posições repetidas: recusa
    const bad = JSON.stringify(top.map((t) => ({ ...t, position: 1 })));
    await expect(db.query(sql, [...args.slice(0, 5), bad, args[6]])).rejects.toThrow(/classificação inválida/);

    const { job } = await one<{ job: string }>(sql, args);
    expect(job).toBeTruthy();
    const m = await one<{ status: string; standings_path: string }>("select status, standings_path from matches where id = $1", [id]);
    expect(m).toEqual({ status: "simulated", standings_path: `${id}/standings.json.gz` });
    expect(await one("select count(*)::int n from match_participants where match_id = $1", [id])).toEqual({ n: 3 });
    expect(await one("select count(*)::int n from match_results where match_id = $1", [id])).toEqual({ n: 3 });

    // Repetir é idempotente; outro resultado é recusado
    await expect(one(sql, args)).resolves.toEqual({ job });
    await expect(db.query(sql, [...args.slice(0, 4), 999, ...args.slice(5)])).rejects.toThrow(/outro resultado/);

    // Só o worker (service_role) pode chamar
    const { rows } = await db.query<{ ok: boolean }>(
      "select has_function_privilege('authenticated', 'public.start_match_large(uuid, integer, text, text)', 'execute') ok",
    );
    expect(rows[0]!.ok).toBe(false);
  });
});
