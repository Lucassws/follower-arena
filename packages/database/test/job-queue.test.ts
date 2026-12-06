/**
 * Fila de tarefas no Postgres (Fase 4).
 */
import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it } from "vitest";
import { asUser, createTestDb } from "./pglite";

let db: PGlite;
let accountId: string;

interface Job {
  id: string;
  status: string;
  attempts: number;
  locked_by: string | null;
  last_error: string | null;
  run_at: string;
}

async function one<T>(sql: string, params: unknown[] = []): Promise<T> {
  const { rows } = await db.query<T>(sql, params);
  return rows[0]!;
}

const enqueue = (key: string, kind = "daily_match", maxAttempts = 3) =>
  one<{ enqueue_job: string }>("select enqueue_job($1, $2::job_kind, $3, '{}'::jsonb, now(), $4)", [accountId, kind, key, maxAttempts]).then(
    (r) => r.enqueue_job,
  );
const claim = async (worker: string) => (await db.query<Job>("select * from claim_job($1)", [worker])).rows[0];
const finish = (id: string, worker: string, ok: boolean, error: string | null = null) =>
  one<{ finish_job: string | null }>("select finish_job($1, $2, $3, $4)", [id, worker, ok, error]).then((r) => r.finish_job);
const job = (id: string) => one<Job>("select * from jobs where id = $1", [id]);

beforeEach(async () => {
  db = await createTestDb();
  ({ id: accountId } = await one<{ id: string }>("select id from social_accounts where platform = 'instagram'"));
});

describe("fila", () => {
  it("mesma chave = mesma tarefa (o agendador pode rodar várias vezes sem duplicar)", async () => {
    const a = await enqueue("daily:2026-12-05");
    const b = await enqueue("daily:2026-12-05");
    expect(b).toBe(a);
    expect((await one<{ n: number }>("select count(*)::int n from jobs")).n).toBe(1);
  });

  it("cada tarefa vai para um único worker", async () => {
    const id = await enqueue("k1");
    const first = await claim("w1");
    expect(first).toMatchObject({ id, status: "running", attempts: 1, locked_by: "w1" });
    expect(await claim("w2")).toBeUndefined();
  });

  it("sucesso finaliza; outro worker não consegue finalizar tarefa alheia", async () => {
    const id = await enqueue("k1");
    await claim("w1");
    expect(await finish(id, "w2", true)).toBeNull();
    expect(await finish(id, "w1", true)).toBe("succeeded");
    expect((await job(id)).status).toBe("succeeded");
  });

  it("falha volta para a fila com espera crescente e desiste depois do limite", async () => {
    const id = await enqueue("k1", "daily_match", 2);
    await claim("w1");
    expect(await finish(id, "w1", false, "Chrome travou")).toBe("queued");
    const retry = await job(id);
    expect(retry.last_error).toBe("Chrome travou");
    // ainda esperando (1 min): ninguém pega
    expect(await claim("w1")).toBeUndefined();
    const wait = await one<{ minutes: number }>("select round(extract(epoch from run_at - now()) / 60)::int minutes from jobs where id = $1", [id]);
    expect(wait.minutes).toBe(1);

    await db.query("update jobs set run_at = now() - interval '1 second' where id = $1", [id]);
    expect((await claim("w1"))!.attempts).toBe(2);
    expect(await finish(id, "w1", false, "de novo")).toBe("failed");
    expect(await claim("w1")).toBeUndefined();
  });

  it("recupera tarefa de um worker que parou de responder (PC desligou)", async () => {
    const id = await enqueue("k1");
    await claim("w1");
    await db.query("update jobs set heartbeat_at = now() - interval '10 minutes' where id = $1", [id]);
    const again = await claim("w2");
    expect(again).toMatchObject({ id, locked_by: "w2", attempts: 2 });
    expect(again!.last_error).toMatch(/parou de responder/);
    // o worker antigo, se voltar, não sobrescreve o resultado
    expect(await finish(id, "w1", true)).toBeNull();
  });

  it("sinal de vida mantém a tarefa com o worker", async () => {
    const id = await enqueue("k1");
    await claim("w1");
    expect((await one<{ heartbeat_job: boolean }>("select heartbeat_job($1, 'w1')", [id])).heartbeat_job).toBe(true);
    expect((await one<{ heartbeat_job: boolean }>("select heartbeat_job($1, 'w2')", [id])).heartbeat_job).toBe(false);
  });

  it("registra workers online", async () => {
    await db.query("select worker_heartbeat('pc-1', 'meu-pc', '0.1.0', null, 'Aguardando')");
    await db.query("select worker_heartbeat('pc-1', 'meu-pc', '0.1.0', null, 'Gerando vídeo')");
    expect(await one("select worker_id, activity from worker_status")).toEqual({ worker_id: "pc-1", activity: "Gerando vídeo" });
  });
});

describe("botões do painel", () => {
  const adminId = "00000000-0000-0000-0000-00000000000a";
  const userId = "00000000-0000-0000-0000-00000000000b";

  beforeEach(async () => {
    await db.query("insert into auth.users (id, email) values ($1, 'a@a.com'), ($2, 'b@b.com')", [adminId, userId]);
    await db.query("insert into admin_users (user_id, email) values ($1, 'a@a.com')", [adminId]);
  });

  it("admin pede uma partida agora (uma por vez); quem não é admin não consegue", async () => {
    const id = await asUser(db, adminId, async (tx) => {
      const { rows } = await tx.query<{ request_match_now: string }>("select request_match_now($1)", [accountId]);
      return rows[0]!.request_match_now;
    });
    expect(await one("select kind, status, requested_by from jobs where id = $1", [id])).toEqual({
      kind: "manual_match",
      status: "queued",
      requested_by: adminId,
    });
    await expect(asUser(db, adminId, (tx) => tx.query("select request_match_now($1)", [accountId]))).rejects.toThrow(/já existe/);
    await expect(asUser(db, userId, (tx) => tx.query("select request_match_now($1)", [accountId]))).rejects.toThrow(
      /apenas administradores/,
    );
  });

  it("botões de teste e do dia: uma por vez; refazer a do dia só com confirmação", async () => {
    const ask = (mode: string, replace = false) =>
      asUser(db, adminId, async (tx) => {
        const { rows } = await tx.query<{ id: string }>("select request_match($1, $2, $3) id", [accountId, mode, replace]);
        return rows[0]!.id;
      });
    const payload = (id: string) => one<{ payload: Record<string, unknown> }>("select payload from jobs where id = $1", [id]).then((r) => r.payload);
    const done = (id: string) => db.query("update jobs set status = 'succeeded' where id = $1", [id]);

    const t = await ask("test");
    expect(await payload(t)).toMatchObject({ mode: "test", replace: false });
    await expect(ask("daily")).rejects.toThrow(/já existe uma partida na fila/);
    await done(t);

    const { today } = await one<{ today: string }>(
      "select to_char((now() at time zone timezone)::date, 'YYYY-MM-DD') today from application_settings where social_account_id = $1",
      [accountId],
    );
    const d = await ask("daily");
    expect(await payload(d)).toEqual({ mode: "daily", date: today, replace: false });
    await done(d);

    // A de hoje já existe: sem confirmação é recusado; com confirmação vai para a fila
    await db.query("insert into matches (social_account_id, match_date, seed, kind) values ($1, $2, 1, 'daily')", [accountId, today]);
    await expect(ask("daily")).rejects.toThrow(/já foi rodada/);
    expect(await payload(await ask("daily", true))).toMatchObject({ mode: "daily", replace: true });

    await expect(ask("outro")).rejects.toThrow();
    await expect(asUser(db, userId, (tx) => tx.query("select request_match($1, 'test')", [accountId]))).rejects.toThrow(
      /apenas administradores/,
    );
    // A partida de teste existe como tipo próprio
    await db.query("insert into matches (social_account_id, match_date, seed, kind) values ($1, $2, 2, 'test')", [accountId, today]);
  });

  it("refazer vídeo: só para partida calculada e sem vídeo pronto; libera novas tentativas", async () => {
    const { id: matchId } = await one<{ id: string }>(
      "insert into matches (social_account_id, match_date, seed) values ($1, '2026-12-05', 1) returning id",
      [accountId],
    );
    const ask = () => asUser(db, adminId, (tx) => tx.query("select request_video_retry($1)", [matchId]));
    await expect(ask()).rejects.toThrow(/não foi calculada/);

    await db.query("update matches set status = 'failed', result_fingerprint = 123 where id = $1", [matchId]);
    await db.query("insert into render_jobs (social_account_id, match_id, status, attempts, error) values ($1, $2, 'failed', 3, 'x')", [
      accountId,
      matchId,
    ]);
    await ask();
    expect(await one("select status, attempts, error from render_jobs where match_id = $1", [matchId])).toEqual({
      status: "queued",
      attempts: 0,
      error: null,
    });
    expect(await one("select kind from jobs where match_id = $1", [matchId])).toEqual({ kind: "render_video" });
    await expect(ask()).rejects.toThrow(/já existe/);
  });

  it("o painel não escreve direto na fila nem chama as funções do worker", async () => {
    await expect(
      asUser(db, adminId, (tx) =>
        tx.query("insert into jobs (social_account_id, kind, idempotency_key) values ($1, 'daily_match', 'x')", [accountId]),
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(asUser(db, adminId, (tx) => tx.query("select * from claim_job('x')"))).rejects.toThrow(/permission denied/);
  });
});
