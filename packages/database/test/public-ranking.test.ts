/**
 * Página pública do ranking: quem não está logado só vê partidas do dia concluídas, pelas funções públicas.
 */
import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it } from "vitest";
import { createTestDb } from "./pglite";

let db: PGlite;
let accountId: string;
const followers: Record<string, string> = {};

async function one<T>(sql: string, params: unknown[] = []): Promise<T> {
  const { rows } = await db.query<T>(sql, params);
  return rows[0]!;
}

/** Executa como visitante sem login (papel anon). */
function asAnon<T>(fn: (tx: Pick<PGlite, "query">) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.exec("set local role anon");
    return fn(tx);
  });
}

async function addMatch(date: string, kind: string, status: string, order: string[]) {
  const { id } = await one<{ id: string }>(
    "insert into matches (social_account_id, match_date, seed, kind, participant_count, duration_ms) values ($1, $2, 1, $3, $4, 60000) returning id",
    [accountId, date, kind, order.length],
  );
  for (const [i, u] of order.entries()) {
    await db.query(
      `insert into match_participants (match_id, social_account_id, follower_id, slot, username_at_match, avatar_path_at_match, final_position, elimination_cause, eliminated_at_ms)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [id, accountId, followers[u], i, u, `instagram/${u}.webp`, i + 1, i === 0 ? null : "fell", i === 0 ? null : 60000 - i * 1000],
    );
    if (i < 3) {
      await db.query("insert into match_results (match_id, social_account_id, position, follower_id, username) values ($1, $2, $3, $4, $5)", [
        id,
        accountId,
        i + 1,
        followers[u],
        u,
      ]);
    }
  }
  if (status !== "scheduled") await db.query("update matches set status = $2 where id = $1", [id, status]);
  return id;
}

beforeEach(async () => {
  db = await createTestDb();
  ({ id: accountId } = await one<{ id: string }>("select id from social_accounts where platform = 'instagram'"));
  for (const u of ["ana", "bia", "caio", "duda", "edu"]) {
    const { id } = await one<{ id: string }>(
      "insert into followers (social_account_id, platform_user_id, username, source, status) values ($1, $2, $2, 'seed', 'active') returning id",
      [accountId, u],
    );
    followers[u] = id;
  }
  await addMatch("2026-12-05", "daily", "completed", ["ana", "bia", "caio", "duda", "edu"]);
  await addMatch("2026-12-06", "daily", "completed", ["bia", "ana", "edu", "caio", "duda"]);
  await addMatch("2026-12-07", "daily", "completed", ["ana", "caio", "bia", "edu", "duda"]);
  await addMatch("2026-12-08", "daily", "rendering", ["edu", "ana", "bia", "caio", "duda"]); // vídeo ainda não saiu
  await addMatch("2026-12-08", "test", "completed", ["duda", "ana", "bia", "caio", "edu"]); // teste nunca aparece
});

describe("ranking público", () => {
  it("visitante não lê as tabelas direto", async () => {
    await expect(asAnon((tx) => tx.query("select * from matches"))).rejects.toThrow(/permission denied/);
    await expect(asAnon((tx) => tx.query("select * from match_participants"))).rejects.toThrow(/permission denied/);
    await expect(asAnon((tx) => tx.query("select * from followers"))).rejects.toThrow(/permission denied/);
  });

  it("lista só partidas do dia concluídas, da mais nova para a mais antiga, com o campeão", async () => {
    const { rows } = await asAnon((tx) => tx.query<{ match_date: string; champion: string; total: number }>(
      "select to_char(match_date, 'YYYY-MM-DD') match_date, champion, total::int from public_arena_matches('instagram', 2, 0)",
    ));
    expect(rows).toEqual([
      { match_date: "2026-12-07", champion: "ana", total: 3 },
      { match_date: "2026-12-06", champion: "bia", total: 3 },
    ]);
  });

  it("partida mais recente e navegação entre dias", async () => {
    const latest = await asAnon((tx) => tx.query<{ match_date: string; prev_date: string; next_date: string | null; stored_count: number }>(
      "select to_char(match_date, 'YYYY-MM-DD') match_date, to_char(prev_date, 'YYYY-MM-DD') prev_date, next_date, stored_count::int from public_arena_match('instagram', null)",
    ));
    expect(latest.rows[0]).toEqual({ match_date: "2026-12-07", prev_date: "2026-12-06", next_date: null, stored_count: 5 });

    const mid = await asAnon((tx) => tx.query<{ next_date: string }>("select to_char(next_date, 'YYYY-MM-DD') next_date from public_arena_match('instagram', '2026-12-06')"));
    expect(mid.rows[0]!.next_date).toBe("2026-12-07");

    // partida em andamento e teste não existem para o público
    const hidden = await asAnon((tx) => tx.query("select * from public_arena_match('instagram', '2026-12-08')"));
    expect(hidden.rows).toHaveLength(0);
  });

  it("classificação paginada, com busca por @ (com ou sem @, sem diferenciar maiúsculas)", async () => {
    const page = await asAnon((tx) => tx.query<{ final_position: number; username: string; total: number }>(
      "select final_position, username, total::int from public_arena_ranking('instagram', '2026-12-06', null, 2, 2)",
    ));
    expect(page.rows).toEqual([
      { final_position: 3, username: "edu", total: 5 },
      { final_position: 4, username: "caio", total: 5 },
    ]);

    const found = await asAnon((tx) => tx.query<{ final_position: number; username: string }>(
      "select final_position, username from public_arena_ranking('instagram', '2026-12-06', '@DU', 100, 0)",
    ));
    expect(found.rows).toEqual([
      { final_position: 3, username: "edu" },
      { final_position: 5, username: "duda" },
    ]);

    const none = await asAnon((tx) => tx.query("select * from public_arena_ranking('instagram', '2026-12-08', null, 100, 0)"));
    expect(none.rows).toHaveLength(0);
  });

  it("quem pediu para sair aparece sem @ e sem foto, e não é encontrado na busca", async () => {
    await db.query("update followers set status = 'excluded' where id = $1", [followers.ana]);
    const r = await asAnon((tx) => tx.query<{ username: string | null; avatar_path: string | null }>(
      "select username, avatar_path from public_arena_ranking('instagram', '2026-12-07', null, 1, 0)",
    ));
    expect(r.rows[0]).toEqual({ username: null, avatar_path: null });
    const s = await asAnon((tx) => tx.query("select * from public_arena_ranking('instagram', '2026-12-07', 'ana', 100, 0)"));
    expect(s.rows).toHaveLength(0);
    const list = await asAnon((tx) => tx.query<{ champion: string | null }>("select champion from public_arena_matches('instagram', 1, 0)"));
    expect(list.rows[0]!.champion).toBeNull();
    const champs = await asAnon((tx) => tx.query<{ username: string }>("select username from public_arena_champions('instagram', 10)"));
    expect(champs.rows.map((c) => c.username)).toEqual(["bia"]);
  });

  it("maiores campeões contam só partidas do dia concluídas", async () => {
    const { rows } = await asAnon((tx) => tx.query<{ username: string; wins: number; podiums: number; last_win: string }>(
      "select username, wins::int, podiums::int, to_char(last_win, 'YYYY-MM-DD') last_win from public_arena_champions('instagram', 10)",
    ));
    expect(rows).toEqual([
      { username: "ana", wins: 2, podiums: 3, last_win: "2026-12-07" },
      { username: "bia", wins: 1, podiums: 3, last_win: "2026-12-06" },
    ]);
  });
});

describe("tema visual público", () => {
  const theme = () => asAnon((tx) => tx.query<{ t: string }>("select public_arena_theme('instagram') t")).then((r) => r.rows[0]!.t);
  it("devolve a opção escolhida (normal por padrão) e só aceita normal/tema", async () => {
    expect(await theme()).toBe("default");
    await db.query("update application_settings set visual_theme = 'theme'");
    expect(await theme()).toBe("theme");
    await db.query("update application_settings set visual_theme = 'default'");
    expect(await theme()).toBe("default");
    await expect(db.query("update application_settings set visual_theme = 'christmas'")).rejects.toThrow();
  });
});
