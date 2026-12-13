/**
 * Métricas de acesso ao ranking público: só o servidor grava, só o admin lê (resumido).
 */
import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it } from "vitest";
import { asUser, createTestDb } from "./pglite";

let db: PGlite;
const adminId = "00000000-0000-0000-0000-00000000000a";
const userId = "00000000-0000-0000-0000-00000000000b";
const TZ = "America/Sao_Paulo";

function asRole<T>(role: string, fn: (tx: Pick<PGlite, "query">) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.exec(`set local role ${role}`);
    return fn(tx);
  });
}

const track = (tx: Pick<PGlite, "query">, page: string, path: string, visitor: string, entry = false, source: string | null = null, device = "mobile", searched = false) =>
  tx.query("select track_page_view($1, $2, $3, $4, $5, $6, $7)", [page, path, visitor, entry, source, device, searched]);

beforeEach(async () => {
  db = await createTestDb();
  await db.query("insert into auth.users (id, email) values ($1, 'a@a.com'), ($2, 'b@b.com')", [adminId, userId]);
  await db.query("insert into admin_users (user_id, email) values ($1, 'a@a.com')", [adminId]);
});

describe("acessos ao ranking", () => {
  it("só o servidor grava; visitante e painel não gravam nem leem a tabela", async () => {
    await expect(asRole("anon", (tx) => track(tx, "ranking", "/ranking", "abcdefgh12"))).rejects.toThrow(/permission denied/);
    await expect(asUser(db, adminId, (tx) => track(tx, "ranking", "/ranking", "abcdefgh12"))).rejects.toThrow(/permission denied/);
    await expect(asRole("anon", (tx) => tx.query("select * from page_views"))).rejects.toThrow(/permission denied/);
    await expect(asUser(db, adminId, (tx) => tx.query("select * from page_views"))).rejects.toThrow(/permission denied/);
    await asRole("service_role", (tx) => track(tx, "ranking", "/ranking", "abcdefgh12", true, "instagram"));
    // página desconhecida é ignorada
    await asRole("service_role", (tx) => track(tx, "admin", "/logs", "abcdefgh12"));
    expect((await db.query<{ n: number }>("select count(*)::int n from page_views")).rows[0]!.n).toBe(1);
  });

  it("resumo por dia: visualizações, visitas, visitantes únicos e buscas (dias sem acesso zerados)", async () => {
    await asRole("service_role", async (tx) => {
      await track(tx, "ranking", "/ranking", "visitante-1", true, "instagram");
      await track(tx, "day", "/ranking/2026-12-07", "visitante-1", false, "ignorado", "mobile", true);
      await track(tx, "history", "/ranking/historico", "visitante-1");
      await track(tx, "ranking", "/ranking", "visitante-2", true, null, "desktop");
    });
    // um acesso de 3 dias atrás
    await db.query("update page_views set viewed_at = now() - interval '3 days' where visitor = 'visitante-2'");

    const { rows } = await asUser(db, adminId, (tx) =>
      tx.query<{ views: number; visits: number; visitors: number; searches: number }>(
        "select views::int, visits::int, visitors::int, searches::int from ranking_view_daily(7, $1)",
        [TZ],
      ),
    );
    expect(rows).toHaveLength(7);
    expect(rows.at(-1)).toEqual({ views: 3, visits: 1, visitors: 1, searches: 1 });
    expect(rows.at(-4)).toEqual({ views: 1, visits: 1, visitors: 1, searches: 0 });
    expect(rows.reduce((s, r) => s + r.views, 0)).toBe(4);

    const b = await asUser(db, adminId, (tx) =>
      tx.query<{ dimension: string; key: string; views: number }>("select dimension, key, views::int from ranking_view_breakdown(7, $1)", [TZ]),
    );
    const of = (d: string) => Object.fromEntries(b.rows.filter((r) => r.dimension === d).map((r) => [r.key, r.views]));
    expect(of("source")).toEqual({ instagram: 1, direto: 1 }); // origem só conta na entrada
    expect(of("page")).toEqual({ ranking: 2, day: 1, history: 1 });
    expect(of("device")).toEqual({ mobile: 1, desktop: 1 });
    expect(of("match")).toEqual({ "/ranking/2026-12-07": 1 });
  });

  it("quem não é admin não vê as métricas", async () => {
    await expect(asUser(db, userId, (tx) => tx.query("select * from ranking_view_daily(7, $1)", [TZ]))).rejects.toThrow(/apenas administradores/);
    await expect(asRole("anon", (tx) => tx.query("select * from ranking_view_breakdown(7, $1)", [TZ]))).rejects.toThrow(/permission denied/);
  });
});
