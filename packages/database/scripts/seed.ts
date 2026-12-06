/**
 * Participantes fictícios para desenvolver e testar sem as integrações reais.
 *
 *   npm run db:seed         → simula 30 dias de entradas e saídas na arena do Instagram
 *   npm run db:seed:reset   → apaga apenas os dados fictícios
 *
 * Tudo que é fictício tem source = 'seed' e IDs com prefixo "seed_", então
 * nunca se mistura com participantes reais.
 */
import { createRng, fakePeople, type FakePerson } from "@follower-arena/shared";
import { createServiceClient } from "../src/server";
import { VIDEOS_BUCKET } from "../src/storage";
import { loadRootEnv } from "./env";

loadRootEnv();

const DAYS = 30;
const INITIAL = 1800;
const POOL = 2600;
const CHUNK = 1000;

const supabase = createServiceClient();
const rng = createRng(20261205);

type Person = FakePerson;
const makePeople = () => fakePeople(POOL);

async function getInstagramAccountId(): Promise<string> {
  const { data, error } = await supabase.from("social_accounts").select("id").eq("platform", "instagram").single();
  if (error) throw new Error(`Arena do Instagram não encontrada. As migrations foram aplicadas? (${error.message})`);
  return data.id;
}

async function reset(accountId: string) {
  // Apaga também as partidas de teste (com participantes fictícios) e os vídeos delas
  const { data: videos, error } = await supabase.rpc("reset_seed_data", { p_social_account_id: accountId });
  if (error) {
    if (error.code === "PGRST202") {
      throw new Error(
        "O Supabase ainda não enxerga a função reset_seed_data. Rode no SQL Editor a migration " +
          "20261205000008_reset_seed_data.sql e, numa query nova, o comando: notify pgrst, 'reload schema';\n" +
          `(erro original: ${error.message})`,
      );
    }
    throw new Error(`Falha ao apagar os dados de teste: ${error.message} ${error.details ?? ""} ${error.hint ?? ""}`);
  }
  if (videos?.length) {
    const { error: rmErr } = await supabase.storage.from(VIDEOS_BUCKET).remove(videos);
    if (rmErr) console.warn(`Aviso: não consegui apagar ${videos.length} vídeo(s) de teste do Storage: ${rmErr.message}`);
    else console.log(`${videos.length} partida(s) de teste e seus vídeos apagados.`);
  }
}

async function insertChunks<T extends object>(table: "follower_snapshot_items", rows: T[]) {
  for (let i = 0; i < rows.length; i += CHUNK) {
    const { error } = await supabase.from(table).insert(rows.slice(i, i + CHUNK) as never);
    if (error) throw error;
  }
}

async function seed(accountId: string) {
  const people = makePeople();
  let active = new Set(people.slice(0, INITIAL));
  let nextNew = INITIAL;
  const now = Date.now();

  for (let day = DAYS; day >= 1; day--) {
    const capturedAt = new Date(now - day * 86_400_000);
    capturedAt.setUTCHours(12, 0, 0, 0); // 09:00 em São Paulo

    if (day < DAYS) {
      const leaving = Math.floor(active.size * (0.004 + rng() * 0.012));
      const list = [...active];
      for (let k = 0; k < leaving; k++) active.delete(list[Math.floor(rng() * list.length)]!);
      const joining = 12 + Math.floor(rng() * 45);
      for (let k = 0; k < joining && nextNew < people.length; k++) active.add(people[nextNew++]!);
      // alguns que saíram voltam
      if (rng() < 0.4) active.add(people[Math.floor(rng() * nextNew)]!);
    }

    const { data: run, error: runErr } = await supabase
      .from("sync_runs")
      .insert({ social_account_id: accountId, kind: "seed", trigger: "manual", started_at: capturedAt.toISOString() })
      .select("id")
      .single();
    if (runErr) throw runErr;

    const { data: snap, error: snapErr } = await supabase
      .from("follower_snapshots")
      .insert({
        social_account_id: accountId,
        sync_run_id: run.id,
        source: "seed",
        is_complete: true,
        captured_at: capturedAt.toISOString(),
      })
      .select("id")
      .single();
    if (snapErr) throw snapErr;

    await insertChunks(
      "follower_snapshot_items",
      [...active].map((p) => ({ snapshot_id: snap.id, social_account_id: accountId, ...p })),
    );

    const { data: result, error: applyErr } = await supabase.rpc("apply_follower_snapshot", { p_snapshot_id: snap.id });
    if (applyErr) throw applyErr;
    const stats = result[0]!;

    await supabase
      .from("sync_runs")
      .update({ status: "succeeded", finished_at: new Date(capturedAt.getTime() + 40_000).toISOString(), stats })
      .eq("id", run.id);
    await supabase.from("automation_logs").insert({
      social_account_id: accountId,
      source: "seed",
      level: "info",
      message: `Sincronização fictícia: +${stats.joined} novos, ${stats.reactivated} voltaram, -${stats.left_count} saíram`,
      context: stats,
      sync_run_id: run.id,
      created_at: capturedAt.toISOString(),
    });

    process.stdout.write(`\r  dia ${DAYS - day + 1}/${DAYS}: ${active.size} ativos   `);
  }
  process.stdout.write("\n");

  // Inscrições pendentes (comentaram, ainda não responderam o direct)
  const pending = people.slice(nextNew, nextNew + 14);
  if (pending.length) {
    const { data: inserted, error } = await supabase
      .from("followers")
      .insert(pending.map((p) => ({ social_account_id: accountId, ...p, source: "seed" as const, status: "pending" as const })))
      .select("id, platform_user_id, username");
    if (error) throw error;
    const { error: erErr } = await supabase.from("entry_requests").insert(
      inserted.map((f, i) => ({
        social_account_id: accountId,
        follower_id: f.id,
        platform_user_id: f.platform_user_id,
        username: f.username,
        comment_id: `seed_comment_${i}`,
        media_id: "seed_media_1",
        comment_text: "ARENA",
        status: "dm_sent" as const,
        dm_sent_at: new Date(now - (i + 1) * 3_600_000).toISOString(),
      })),
    );
    if (erErr) throw erErr;
  }

  await supabase.from("automation_logs").insert({
    social_account_id: accountId,
    source: "seed",
    level: "warn",
    message: "Exemplo de alerta: integração com o Instagram ainda não conectada (dados fictícios em uso)",
  });
}

const accountId = await getInstagramAccountId();
console.log("Removendo dados fictícios anteriores…");
await reset(accountId);

if (!process.argv.includes("--reset")) {
  console.log(`Gerando ${DAYS} dias de histórico fictício na arena do Instagram…`);
  await seed(accountId);
  const { count } = await supabase
    .from("followers")
    .select("*", { count: "exact", head: true })
    .eq("social_account_id", accountId)
    .eq("status", "active");
  console.log(`✔ Pronto: ${count} participantes ativos.`);
} else {
  console.log("✔ Dados fictícios removidos.");
}
