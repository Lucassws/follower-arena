/**
 * Inscrição pelo Instagram (Fase 5): comentário → direct → confirmação.
 */
import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it } from "vitest";
import { asUser, createTestDb } from "./pglite";

let db: PGlite;
let acc: string;

async function one<T>(sql: string, params: unknown[] = []): Promise<T> {
  const { rows } = await db.query<T>(sql, params);
  return rows[0]!;
}

const comment = (commentId: string, user = "u1", username = "ana") =>
  one<{ entry_id: string; action: string }>("select * from ig_register_comment($1, $2, 'm1', $3, $4, 'ARENA')", [
    acc,
    commentId,
    user,
    username,
  ]);
const markDm = (entryId: string, ok = true) => db.query("select ig_mark_dm($1, $2, $3)", [entryId, ok, ok ? null : "erro"]);
const intent = (user: string, keyword = false) =>
  one<{ ig_message_intent: string }>("select ig_message_intent($1, $2, $3)", [acc, user, keyword]).then((r) => r.ig_message_intent);
const confirm = (user: string, follows: boolean, avatar: string | null = null, recheck = false) =>
  one<{ result: string; follower_id: string | null; old_avatar_path: string | null }>(
    "select * from ig_confirm_entry($1, $2, $3, 'Ana', $4, $5, null, $6)",
    [acc, user, "ana", follows, avatar, recheck],
  );
const follower = (user: string) =>
  one<{ status: string; source: string; avatar_path: string | null; follows_account: boolean } | undefined>(
    "select * from followers where social_account_id = $1 and platform_user_id = $2",
    [acc, user],
  );
const entries = (user: string) =>
  db.query<{ status: string; comment_id: string | null }>(
    "select status, comment_id from entry_requests where platform_user_id = $1 order by created_at, id",
    [user],
  ).then((r) => r.rows);

beforeEach(async () => {
  db = await createTestDb();
  ({ id: acc } = await one<{ id: string }>("select id from social_accounts where platform = 'instagram'"));
});

describe("inscrição pelo Instagram", () => {
  it("fluxo completo: comentário → direct → resposta seguindo → participante ativo com foto", async () => {
    const c = await comment("c1");
    expect(c.action).toBe("send_dm");
    await markDm(c.entry_id);
    expect((await entries("u1"))[0]!.status).toBe("dm_sent");

    expect(await intent("u1")).toBe("entry");
    const r = await confirm("u1", true, "instagram/u1-a.jpg");
    expect(r.result).toBe("confirmed");
    expect(await follower("u1")).toMatchObject({ status: "active", source: "comment", avatar_path: "instagram/u1-a.jpg" });
    expect(await entries("u1")).toEqual([{ status: "confirmed", comment_id: "c1" }]);

    // Depois de confirmado, conversa normal não dispara nada
    expect(await intent("u1")).toBe("none");
    expect(await intent("u1", true)).toBe("active");
  });

  it("não seguindo: fica pendente; segue e responde de novo → confirmado (sem duplicar inscrição)", async () => {
    const c = await comment("c1");
    await markDm(c.entry_id);
    expect((await confirm("u1", false)).result).toBe("not_following");
    expect(await follower("u1")).toMatchObject({ status: "pending", follows_account: false });
    expect(await intent("u1")).toBe("entry");

    expect((await confirm("u1", false)).result).toBe("not_following");
    expect(await entries("u1")).toHaveLength(1);

    expect((await confirm("u1", true)).result).toBe("confirmed");
    expect(await follower("u1")).toMatchObject({ status: "active" });
    expect(await entries("u1")).toEqual([{ status: "confirmed", comment_id: "c1" }]);
  });

  it("webhook repetido não duplica; direct que falhou é reenviado", async () => {
    const a = await comment("c1");
    await markDm(a.entry_id, false);
    const b = await comment("c1");
    expect(b).toEqual({ entry_id: a.entry_id, action: "send_dm" });
    await markDm(b.entry_id);
    expect((await comment("c1")).action).toBe("duplicate");
  });

  it("comentar várias vezes não gera vários directs em 24 h", async () => {
    const a = await comment("c1");
    await markDm(a.entry_id);
    expect((await comment("c2")).action).toBe("ignore");
  });

  it("quem já participa recebe só a confirmação", async () => {
    await confirm("u1", true);
    expect((await comment("c9")).action).toBe("already_active");
  });

  it("inscrição só pelo direct (mensagem com a palavra-chave)", async () => {
    expect(await intent("u2")).toBe("none");
    expect(await intent("u2", true)).toBe("entry");
    expect((await confirm("u2", true)).result).toBe("confirmed");
    expect(await follower("u2")).toMatchObject({ status: "active", source: "direct_message" });
    expect(await entries("u2")).toEqual([{ status: "confirmed", comment_id: null }]);
  });

  it("SAIR: exclui e nunca volta sozinho", async () => {
    await confirm("u1", true);
    await db.query("select ig_leave($1, 'u1')", [acc]);
    expect(await follower("u1")).toMatchObject({ status: "excluded" });
    expect((await comment("c5")).action).toBe("excluded");
    expect(await intent("u1", true)).toBe("excluded");
    expect((await confirm("u1", true)).result).toBe("excluded");
    expect(await follower("u1")).toMatchObject({ status: "excluded" });
  });

  it("foto nova devolve a antiga para apagar", async () => {
    await confirm("u1", true, "a.jpg");
    expect((await confirm("u1", true, "b.jpg")).old_avatar_path).toBe("a.jpg");
    expect((await confirm("u1", true)).old_avatar_path).toBeNull();
    expect(await follower("u1")).toMatchObject({ avatar_path: "b.jpg" });
  });

  it("reverificação: deixou de seguir → inativo; não cadastra desconhecidos", async () => {
    await confirm("u1", true);
    expect((await confirm("u1", false, null, true)).result).toBe("not_following");
    expect(await follower("u1")).toMatchObject({ status: "inactive" });
    expect((await confirm("u1", true, null, true)).result).toBe("confirmed");
    expect(await follower("u1")).toMatchObject({ status: "active" });
    expect((await confirm("zz", true, null, true)).result).toBe("unknown");
    expect(await follower("zz")).toBeUndefined();
  });
});

describe("eventos do webhook", () => {
  const insertEvent = (key: string) =>
    one<{ id: string }>(
      "insert into instagram_events (social_account_id, event_key, kind, sender_id, payload) values ($1, $2, 'comment', 'u1', '{}') returning id",
      [acc, key],
    ).then((r) => r.id);

  it("cada evento é pego uma vez; erro tenta de novo com espera; depois de 5 falha de vez", async () => {
    const id = await insertEvent("comment:1");
    expect((await db.query("select * from ig_claim_events()")).rows).toHaveLength(1);
    expect((await db.query("select * from ig_claim_events()")).rows).toHaveLength(0);

    expect((await one<{ s: string }>("select ig_finish_event($1, false, 'x') s", [id])).s).toBe("pending");
    expect((await db.query("select * from ig_claim_events()")).rows).toHaveLength(0); // espera 1 min

    for (let i = 2; i <= 5; i++) {
      await db.query("update instagram_events set next_attempt_at = now() where id = $1", [id]);
      await db.query("select * from ig_claim_events(array[$1::uuid])", [id]);
      const s = (await one<{ s: string }>("select ig_finish_event($1, false, 'x') s", [id])).s;
      expect(s).toBe(i === 5 ? "failed" : "pending");
    }
  });

  it("evento travado (processo caiu) volta depois de 2 min", async () => {
    const id = await insertEvent("comment:2");
    await db.query("select * from ig_claim_events()");
    await db.query("update instagram_events set locked_at = now() - interval '3 minutes' where id = $1", [id]);
    expect((await db.query("select * from ig_claim_events()")).rows).toHaveLength(1);
  });

  it("chave única: a Meta reenviando o mesmo evento não duplica", async () => {
    await insertEvent("message:abc");
    await expect(insertEvent("message:abc")).rejects.toThrow();
  });
});

describe("apagar dados (LGPD)", () => {
  it("anonimiza em todo lugar, inclusive no pódio, e devolve as fotos para apagar", async () => {
    const admin = "00000000-0000-0000-0000-0000000000aa";
    await db.query("insert into auth.users (id, email) values ($1, 'a@a.com')", [admin]);
    await db.query("insert into admin_users (user_id, email) values ($1, 'a@a.com')", [admin]);
    const c = await comment("c1");
    await markDm(c.entry_id);
    const { follower_id: fid } = await confirm("u1", true, "instagram/u1.jpg");
    await confirm("u2", true);
    const { id: fid2 } = await one<{ id: string }>("select id from followers where platform_user_id = 'u2'");

    // Uma partida em que u1 ganhou
    const { id: m } = await one<{ id: string }>(
      "insert into matches (social_account_id, match_date, seed) values ($1, '2026-12-01', 1) returning id",
      [acc],
    );
    await db.query(
      `insert into match_participants (match_id, social_account_id, follower_id, slot, username_at_match, avatar_path_at_match, final_position)
       values ($1, $2, $3, 0, 'ana', 'instagram/u1-old.jpg', 1), ($1, $2, $4, 1, 'bia', null, 2)`,
      [m, acc, fid, fid2],
    );
    await db.query(
      "insert into match_results (match_id, social_account_id, position, follower_id, username) values ($1, $2, 1, $3, 'ana')",
      [m, acc, fid],
    );

    // Não-admin não consegue
    const intruder = "00000000-0000-0000-0000-0000000000bb";
    await db.query("insert into auth.users (id, email) values ($1, 'b@b.com')", [intruder]);
    await expect(asUser(db, intruder, (tx) => tx.query("select admin_erase_follower($1)", [fid]))).rejects.toThrow("sem permissão");

    const { rows } = await asUser(db, admin, (tx) =>
      tx.query<{ paths: string[] }>("select admin_erase_follower($1) paths", [fid]),
    );
    expect(rows[0]!.paths.sort()).toEqual(["instagram/u1-old.jpg", "instagram/u1.jpg"]);

    const f = await one<{ username: string; avatar_path: string | null; status: string; platform_user_id: string }>(
      "select * from followers where id = $1",
      [fid],
    );
    expect(f).toMatchObject({ avatar_path: null, status: "excluded", platform_user_id: "u1" });
    expect(f.username).toMatch(/^removido_/);
    expect((await one<{ username: string }>("select username from match_results where follower_id = $1", [fid])).username).toBe(f.username);
    expect((await one<{ n: number }>("select count(*)::int n from entry_requests where platform_user_id = 'u1' and username = 'ana'")).n).toBe(0);
    expect(
      (await one<{ n: number }>("select count(*)::int n from follower_events where follower_id = $1 and details::text like '%ana%'", [fid])).n,
    ).toBe(0);

    // O pódio continua protegido contra alterações normais
    await expect(db.query("update match_results set username = 'x' where follower_id = $1", [fid])).rejects.toThrow("permanentes");
    // E a pessoa não volta sozinha
    expect((await comment("c7")).action).toBe("excluded");
  });
});

describe("segurança", () => {
  it("o painel não lê o token e não chama as funções do Instagram", async () => {
    const admin = "00000000-0000-0000-0000-0000000000aa";
    await db.query("insert into auth.users (id, email) values ($1, 'a@a.com')", [admin]);
    await db.query("insert into admin_users (user_id, email) values ($1, 'a@a.com')", [admin]);
    await db.query(
      "insert into instagram_credentials (social_account_id, ig_user_id, username, access_token, expires_at) values ($1, '1', 'x', 'SEGREDO', now())",
      [acc],
    );
    await expect(asUser(db, admin, (tx) => tx.query("select access_token from instagram_credentials"))).rejects.toThrow();
    await expect(asUser(db, admin, (tx) => tx.query("select ig_leave($1, 'u1')", [acc]))).rejects.toThrow();
    const ok = await asUser(db, admin, (tx) => tx.query("select count(*) from instagram_events"));
    expect(ok.rows).toHaveLength(1);
  });
});
