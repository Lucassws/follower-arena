import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { asUser, createTestDb } from "./pglite";

const admin = "00000000-0000-0000-0000-0000000000aa";
const stranger = "00000000-0000-0000-0000-0000000000bb";
let db: PGlite;
let account: string;

beforeAll(async () => {
  db = await createTestDb();
  account = (await db.query<{ id: string }>("select id from social_accounts where platform = 'instagram'")).rows[0]!.id;
  await db.query("insert into auth.users (id, email) values ($1, 'a@a.com'), ($2, 'b@b.com')", [admin, stranger]);
  await db.query("insert into admin_users (user_id, email) values ($1, 'a@a.com')", [admin]);
});

describe("postagem automática no Instagram", () => {
  it("nasce desligada e o admin consegue ligar pelo painel", async () => {
    const read = async () => (await db.query<{ auto_publish: boolean }>("select auto_publish from application_settings where social_account_id = $1", [account])).rows[0]!.auto_publish;
    expect(await read()).toBe(false);
    await asUser(db, admin, (tx) => tx.query("update application_settings set auto_publish = true where social_account_id = $1", [account]));
    expect(await read()).toBe(true);
  });

  it("um post por dia, e o registro fica mesmo se a partida for apagada", async () => {
    const match = (await db.query<{ id: string }>("insert into matches (social_account_id, match_date, seed) values ($1, '2026-12-27', 1) returning id", [account])).rows[0]!.id;
    const insert = () => db.query("insert into instagram_posts (social_account_id, match_date, match_id, status) values ($1, '2026-12-27', $2, 'published')", [account, match]);
    await insert();
    await expect(insert()).rejects.toThrow(/unique/);
    await db.query("delete from matches where id = $1", [match]);
    const { rows } = await db.query("select match_id, status from instagram_posts");
    expect(rows).toEqual([{ match_id: null, status: "published" }]);
  });

  it("a fila aceita a tarefa; só o admin lê os posts e o painel não escreve", async () => {
    await db.query("select enqueue_job($1, 'publish_instagram'::job_kind, 'instagram:x', '{}'::jsonb, now(), 4)", [account]);
    expect((await asUser(db, admin, (tx) => tx.query("select id from instagram_posts"))).rows).toHaveLength(1);
    expect((await asUser(db, stranger, (tx) => tx.query("select id from instagram_posts"))).rows).toHaveLength(0);
    await expect(asUser(db, admin, (tx) => tx.query("update instagram_posts set status = 'failed'"))).rejects.toThrow(/permission denied/);
  });
});
