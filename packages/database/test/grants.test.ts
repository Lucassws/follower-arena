/**
 * O servidor (service_role) precisa de permissão explícita em tudo: projetos novos do Supabase não
 * liberam as tabelas automaticamente (o banco de teste também não). E o navegador continua sem
 * acesso às funções do servidor.
 */
import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { arenaSettingsSchema } from "@follower-arena/shared";
import { createTestDb } from "./pglite";

let db: PGlite;

beforeAll(async () => {
  db = await createTestDb();
});

describe("permissões do service_role", () => {
  it("lê e escreve em todas as tabelas", async () => {
    const { rows } = await db.query<{ table_name: string }>(
      `select c.relname table_name from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind = 'r'
          and not has_table_privilege('service_role', c.oid, 'select, insert, update, delete')`,
    );
    expect(rows.map((r) => r.table_name)).toEqual([]);
  });

  it("executa todas as funções", async () => {
    const { rows } = await db.query<{ fn: string }>(
      `select p.oid::regprocedure::text fn from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and not has_function_privilege('service_role', p.oid, 'execute')`,
    );
    expect(rows.map((r) => r.fn)).toEqual([]);
  });

  it("cria o admin como o script admin:create faz", async () => {
    const id = "00000000-0000-0000-0000-0000000000aa";
    await db.query("insert into auth.users (id, email) values ($1, 'admin@teste.com')", [id]);
    await db.transaction(async (tx) => {
      await tx.exec("set local role service_role");
      await tx.query("insert into admin_users (user_id, email) values ($1, 'admin@teste.com')", [id]);
      const { rows } = await tx.query("select 1 from admin_users where user_id = $1", [id]);
      expect(rows).toHaveLength(1);
    });
  });

  it("o navegador (anon/authenticated) continua sem as funções do servidor", async () => {
    for (const role of ["anon", "authenticated"]) {
      const { rows } = await db.query<{ ok: boolean }>(
        "select has_function_privilege($1, 'public.ig_claim_events(uuid[], integer)', 'execute') ok",
        [role],
      );
      expect(rows[0]!.ok).toBe(false);
    }
  });
});

describe("permissões do painel", () => {
  it("o usuário logado pode alterar todos os campos da tela de Configurações", async () => {
    const missing: string[] = [];
    for (const col of Object.keys(arenaSettingsSchema.shape)) {
      const { rows } = await db.query<{ ok: boolean }>(
        "select has_column_privilege('authenticated', 'public.application_settings', $1, 'UPDATE') ok",
        [col],
      );
      if (!rows[0]!.ok) missing.push(col);
    }
    expect(missing).toEqual([]);
  });
});
