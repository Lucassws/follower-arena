import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it } from "vitest";
import { asUser, createTestDb } from "./pglite";

let db: PGlite;
let instagramId: string;

async function one<T>(sql: string, params: unknown[] = []): Promise<T> {
  const { rows } = await db.query<T>(sql, params);
  return rows[0]!;
}

async function createSnapshot(
  accountId: string,
  items: Array<[id: string, username: string]>,
  { complete = true, capturedAt = new Date().toISOString() } = {},
): Promise<string> {
  const { id } = await one<{ id: string }>(
    `insert into follower_snapshots (social_account_id, source, is_complete, captured_at)
     values ($1, 'export_import', $2, $3) returning id`,
    [accountId, complete, capturedAt],
  );
  for (const [pid, username] of items) {
    await db.query(
      `insert into follower_snapshot_items (snapshot_id, social_account_id, platform_user_id, username)
       values ($1, $2, $3, $4)`,
      [id, accountId, pid, username],
    );
  }
  return id;
}

async function apply(snapshotId: string) {
  return one<{ joined: number; reactivated: number; left_count: number; unchanged: number }>(
    "select * from apply_follower_snapshot($1)",
    [snapshotId],
  );
}

async function statusByUsername(accountId: string): Promise<Record<string, string>> {
  const { rows } = await db.query<{ username: string; status: string }>(
    "select username, status from followers where social_account_id = $1",
    [accountId],
  );
  return Object.fromEntries(rows.map((r) => [r.username, r.status]));
}

async function addFollower(accountId: string, pid: string, username = pid, status = "active"): Promise<string> {
  const { id } = await one<{ id: string }>(
    `insert into followers (social_account_id, platform_user_id, username, source, status)
     values ($1, $2, $3, 'seed', $4) returning id`,
    [accountId, pid, username, status],
  );
  return id;
}

beforeEach(async () => {
  db = await createTestDb();
  ({ id: instagramId } = await one<{ id: string }>("select id from social_accounts where platform = 'instagram'"));
});

describe("dados iniciais", () => {
  it("cria a arena do Instagram com configurações padrão", async () => {
    const settings = await one<{ timezone: string; match_time: string; automation_enabled: boolean }>(
      "select timezone, match_time::text, automation_enabled from application_settings where social_account_id = $1",
      [instagramId],
    );
    expect(settings).toEqual({ timezone: "America/Sao_Paulo", match_time: "20:00:00", automation_enabled: false });
  });
});

describe("sincronização por snapshot", () => {
  it("cadastra seguidores do primeiro snapshot", async () => {
    const snap = await createSnapshot(instagramId, [["1", "lucas"], ["2", "ana"], ["3", "pedro"], ["4", "maria"]]);
    expect(await apply(snap)).toEqual({ joined: 4, reactivated: 0, left_count: 0, unchanged: 0 });
    expect(await statusByUsername(instagramId)).toEqual({ lucas: "active", ana: "active", pedro: "active", maria: "active" });
  });

  it("detecta novos seguidores e unfollows (exemplo da especificação)", async () => {
    await apply(await createSnapshot(instagramId, [["1", "lucas"], ["2", "ana"], ["3", "pedro"], ["4", "maria"]]));
    const result = await apply(
      await createSnapshot(instagramId, [["1", "lucas"], ["2", "ana"], ["5", "carlos"], ["6", "fernanda"]]),
    );

    expect(result).toEqual({ joined: 2, reactivated: 0, left_count: 2, unchanged: 2 });
    expect(await statusByUsername(instagramId)).toEqual({
      lucas: "active", ana: "active", carlos: "active", fernanda: "active", pedro: "inactive", maria: "inactive",
    });

    const { rows: events } = await db.query<{ username: string; event_type: string }>(
      `select f.username, e.event_type from follower_events e join followers f on f.id = e.follower_id
        where e.event_type = 'left' order by f.username`,
    );
    expect(events).toEqual([{ username: "maria", event_type: "left" }, { username: "pedro", event_type: "left" }]);
  });

  it("captura incompleta não remove ninguém", async () => {
    await apply(await createSnapshot(instagramId, [["1", "lucas"], ["2", "ana"]]));
    const result = await apply(await createSnapshot(instagramId, [["1", "lucas"], ["3", "novo"]], { complete: false }));
    expect(result.left_count).toBe(0);
    expect(result.joined).toBe(1);
    expect((await statusByUsername(instagramId)).ana).toBe("active");
  });

  it("recusa snapshot que removeria gente demais (captura quebrada) sem aplicar nada", async () => {
    await apply(await createSnapshot(instagramId, [["1", "a"], ["2", "b"], ["3", "c"], ["4", "d"]]));
    // 3 de 4 ativos sumiriam (75% > limite de 50%)
    const broken = await createSnapshot(instagramId, [["1", "a"]]);
    await expect(apply(broken)).rejects.toThrow(/nada foi aplicado/);
    expect(await statusByUsername(instagramId)).toEqual({ a: "active", b: "active", c: "active", d: "active" });
  });

  it("não aplica o mesmo snapshot duas vezes", async () => {
    const snap = await createSnapshot(instagramId, [["1", "lucas"]]);
    await apply(snap);
    await expect(apply(snap)).rejects.toThrow(/já foi aplicado/);
  });

  it("reativa quem voltou a seguir e registra o evento", async () => {
    await apply(await createSnapshot(instagramId, [["1", "lucas"], ["2", "ana"]]));
    await apply(await createSnapshot(instagramId, [["1", "lucas"]]));
    const result = await apply(await createSnapshot(instagramId, [["1", "lucas"], ["2", "ana"]]));
    expect(result.reactivated).toBe(1);
    const { rows } = await db.query<{ event_type: string }>(
      `select e.event_type from follower_events e join followers f on f.id = e.follower_id
        where f.username = 'ana' order by e.id`,
    );
    expect(rows.map((r) => r.event_type)).toEqual(["joined", "left", "rejoined"]);
  });

  it("excluídos (LGPD) nunca voltam automaticamente", async () => {
    await apply(await createSnapshot(instagramId, [["1", "lucas"], ["2", "ana"]]));
    await db.query("update followers set status = 'excluded', excluded_reason = 'pediu para sair' where username = 'ana'");
    await apply(await createSnapshot(instagramId, [["1", "lucas"], ["2", "ana"]]));
    expect((await statusByUsername(instagramId)).ana).toBe("excluded");
  });
});

describe("funções do dashboard", () => {
  it("agrega entradas e saídas por dia e conta por status", async () => {
    const yesterday = new Date(Date.now() - 86_400_000).toISOString();
    await apply(await createSnapshot(instagramId, [["1", "a"], ["2", "b"], ["3", "c"]], { capturedAt: yesterday }));
    await apply(await createSnapshot(instagramId, [["1", "a"], ["2", "b"], ["4", "d"]]));

    const { rows } = await db.query<{ joined: number; left_count: number }>(
      "select joined, left_count from arena_daily_activity($1, 7)",
      [instagramId],
    );
    expect(rows).toHaveLength(7);
    expect(rows.reduce((s, r) => s + r.joined, 0)).toBe(4);
    expect(rows.reduce((s, r) => s + r.left_count, 0)).toBe(1);

    const { rows: counts } = await db.query<{ status: string; total: number }>(
      "select status, total from arena_status_counts($1) order by status",
      [instagramId],
    );
    expect(counts).toEqual([{ status: "active", total: 3 }, { status: "inactive", total: 1 }]);
  });
});

describe("duplicidade", () => {
  it("nunca cadastra a mesma conta duas vezes (chave = ID da rede)", async () => {
    await addFollower(instagramId, "123", "lucas");
    await expect(addFollower(instagramId, "123", "outro_nome")).rejects.toThrow(/duplicate key/);
  });

  it("troca de username atualiza o mesmo participante", async () => {
    await apply(await createSnapshot(instagramId, [["123", "lucas"]]));
    await apply(await createSnapshot(instagramId, [["123", "lucas.oficial"]]));
    const { rows } = await db.query<{ username: string }>("select username from followers");
    expect(rows).toEqual([{ username: "lucas.oficial" }]);
    const ev = await one<{ details: { old_username: string } }>(
      "select details from follower_events where event_type = 'profile_updated'",
    );
    expect(ev.details.old_username).toBe("lucas");
  });

  it("o mesmo comentário não gera duas inscrições", async () => {
    const insert = () =>
      db.query(
        `insert into entry_requests (social_account_id, platform_user_id, username, comment_id, media_id)
         values ($1, '123', 'lucas', 'c1', 'm1')`,
        [instagramId],
      );
    await insert();
    await expect(insert()).rejects.toThrow(/duplicate key/);
  });
});

describe("partidas", () => {
  const createMatch = (date: string, kind = "daily", seed = 42) =>
    one<{ id: string }>(
      "insert into matches (social_account_id, match_date, kind, seed) values ($1, $2, $3, $4) returning id",
      [instagramId, date, kind, seed],
    );

  it("só existe uma partida diária por rede e data", async () => {
    await createMatch("2026-12-05");
    await expect(createMatch("2026-12-05")).rejects.toThrow(/duplicate key/);
    await expect(createMatch("2026-12-05", "manual")).resolves.toBeDefined();
    await expect(createMatch("2026-12-06")).resolves.toBeDefined();
  });

  it("a seed não muda depois que a partida começa", async () => {
    const { id } = await createMatch("2026-12-05");
    await db.query("update matches set seed = 7 where id = $1", [id]); // ainda 'scheduled': ok
    await db.query("update matches set status = 'running' where id = $1", [id]);
    await expect(db.query("update matches set seed = 8 where id = $1", [id])).rejects.toThrow(/não pode mudar/);
  });

  it("partida concluída não volta atrás e vencedores são permanentes", async () => {
    const { id } = await createMatch("2026-12-05");
    const f1 = await addFollower(instagramId, "1", "campeao");
    await db.query(
      "insert into match_results (match_id, social_account_id, position, follower_id, username) values ($1, $2, 1, $3, 'campeao')",
      [id, instagramId, f1],
    );
    await db.query("update matches set status = 'completed' where id = $1", [id]);

    await expect(db.query("update matches set status = 'running' where id = $1", [id])).rejects.toThrow(/já foi concluída/);
    await expect(db.query("update match_results set position = 2 where match_id = $1", [id])).rejects.toThrow(/permanentes/);
    await expect(
      db.query(
        "insert into match_results (match_id, social_account_id, position, follower_id, username) values ($1, $2, 1, $3, 'x')",
        [id, instagramId, await addFollower(instagramId, "2")],
      ),
    ).rejects.toThrow(/duplicate key/);
  });

  it("isola as arenas: seguidor de outra rede não entra na partida", async () => {
    const { id: tiktokId } = await one<{ id: string }>(
      "insert into social_accounts (platform, handle) values ('tiktok', 'tt') returning id",
    );
    const { id: matchId } = await createMatch("2026-12-05");
    const ttFollower = await addFollower(tiktokId, "999", "do_tiktok");

    await expect(
      db.query(
        `insert into match_participants (match_id, social_account_id, follower_id, slot, username_at_match)
         values ($1, $2, $3, 0, 'do_tiktok')`,
        [matchId, instagramId, ttFollower],
      ),
    ).rejects.toThrow(/foreign key/);
  });

  it("render job: um por partida e concluído exige vídeo", async () => {
    const { id } = await createMatch("2026-12-05");
    await db.query("insert into render_jobs (social_account_id, match_id) values ($1, $2)", [instagramId, id]);
    await expect(
      db.query("insert into render_jobs (social_account_id, match_id) values ($1, $2)", [instagramId, id]),
    ).rejects.toThrow(/duplicate key/);
    await expect(db.query("update render_jobs set status = 'completed' where match_id = $1", [id])).rejects.toThrow(
      /render_jobs_completed_has_video/,
    );
  });
});

describe("segurança (RLS)", () => {
  const adminId = "00000000-0000-0000-0000-00000000000a";
  const strangerId = "00000000-0000-0000-0000-00000000000b";

  beforeEach(async () => {
    await db.query("insert into auth.users (id, email) values ($1, 'admin@x.com'), ($2, 'outro@x.com')", [adminId, strangerId]);
    await db.query("insert into admin_users (user_id, email) values ($1, 'admin@x.com')", [adminId]);
    await addFollower(instagramId, "1", "lucas");
  });

  it("usuário logado que não é admin não vê nada", async () => {
    const rows = await asUser(db, strangerId, async (tx) => (await tx.query("select * from followers")).rows);
    expect(rows).toEqual([]);
  });

  it("admin lê os dados e altera configurações", async () => {
    const rows = await asUser(db, adminId, async (tx) => (await tx.query("select username from followers")).rows);
    expect(rows).toEqual([{ username: "lucas" }]);

    await asUser(db, adminId, (tx) =>
      tx.query("update application_settings set match_time = '18:30' where social_account_id = $1", [instagramId]),
    );
    const s = await one<{ match_time: string }>("select match_time::text from application_settings");
    expect(s.match_time).toBe("18:30:00");
  });

  it("admin não consegue alterar colunas protegidas nem apagar resultados", async () => {
    await expect(
      asUser(db, adminId, (tx) => tx.query("update followers set platform_user_id = 'x'")),
    ).rejects.toThrow(/permission denied/);
    await expect(asUser(db, adminId, (tx) => tx.query("delete from followers"))).rejects.toThrow(/permission denied/);
  });

  it("não-admin não altera configurações", async () => {
    await asUser(db, strangerId, (tx) => tx.query("update application_settings set match_time = '03:00'"));
    const s = await one<{ match_time: string }>("select match_time::text from application_settings");
    expect(s.match_time).toBe("20:00:00");
  });

  it("apenas o servidor pode aplicar snapshots", async () => {
    const snap = await createSnapshot(instagramId, [["2", "ana"]]);
    await expect(
      asUser(db, adminId, (tx) => tx.query("select * from apply_follower_snapshot($1)", [snap])),
    ).rejects.toThrow(/permission denied/);
  });
});
