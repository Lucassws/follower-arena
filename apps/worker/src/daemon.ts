/**
 * Worker contínuo: deixe rodando (no PC ou num servidor) e ele cuida de tudo sozinho.
 *
 *   npm run worker
 *
 * A cada minuto confere se chegou a hora da partida de alguma arena e coloca na fila.
 * Pega uma tarefa por vez da fila (no Supabase), avisa que está vivo, registra tudo nos logs
 * e manda avisos (Telegram/Discord) quando o vídeo fica pronto ou quando algo falha de vez.
 * Também cuida do Instagram: eventos atrasados, renovação do token e reverificação de quem segue.
 * Pode haver mais de um worker: cada tarefa vai para um só.
 */
import { hostname } from "node:os";
import { type JobRow, type Json, VIDEOS_BUCKET } from "@follower-arena/database";
import { createServiceClient } from "@follower-arena/database/server";
import { checkConnections, processEvents, recheckFollowers } from "@follower-arena/instagram";
import { loadRootEnv } from "./config";
import {
  TELEGRAM_VIDEO_LIMIT,
  notify,
  notifyChannels,
  notifyOnSuccess,
  notifyWebhookOnly,
  panelLink,
  sendTelegramText,
  sendTelegramVideo,
  telegramVideoOn,
} from "./notify";
import { discardMatches, renderMatch, runMatch } from "./pipeline";
import { captionFor, enqueuePublish, FatalPublishError, publishMatch } from "./publish";
import { dailyJobKey, dueDailyMatch } from "./scheduler";

loadRootEnv();

const errMessage = (err: unknown) => (err instanceof Error ? err.message : String(err));
const VERSION = "0.6.1";
const POLL_MS = 5_000;
const SCHEDULE_MS = 60_000;
const HEARTBEAT_MS = 30_000;
const INSTAGRAM_MS = 60_000;
const TOKEN_CHECK_MS = 6 * 3_600_000;
const RECHECK_MS = 3_600_000;

const db = (() => {
  try {
    return createServiceClient();
  } catch (err) {
    console.error(`✖ ${errMessage(err)}`);
    process.exit(1);
  }
})();
const host = process.env.WORKER_NAME || hostname();
/** Identidade única deste processo (trava das tarefas). */
const workerId = `${host}#${process.pid}`;

let stopping = false;
let currentJob: JobRow | null = null;
let activity = "Aguardando";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function log(level: "info" | "warn" | "error", message: string, accountId?: string | null, matchId?: string | null, context: Json = {}) {
  console.log(`${new Date().toISOString()} [${level}] ${message}`);
  const { error } = await db
    .from("automation_logs")
    .insert({ source: "worker", level, message, social_account_id: accountId ?? null, match_id: matchId ?? null, context });
  if (error) console.warn(`  (não foi possível gravar o log: ${error.message})`);
}

async function heartbeat() {
  const { error } = await db.rpc("worker_heartbeat", {
    p_worker_id: host,
    p_hostname: host,
    p_version: VERSION,
    p_job_id: currentJob?.id,
    p_activity: activity,
  });
  if (error) console.warn(`[sinal de vida] ${error.message}`);
  if (currentJob) await db.rpc("heartbeat_job", { p_job_id: currentJob.id, p_worker_id: workerId });
}

/** Coloca na fila as partidas diárias que chegaram na hora (idempotente: pode rodar sempre). */
async function schedule() {
  const { data, error } = await db
    .from("application_settings")
    .select("social_account_id, automation_enabled, match_time, timezone");
  if (error) throw new Error(`Erro ao ler configurações: ${error.message}`);
  const { data: accounts } = await db.from("social_accounts").select("id, platform, is_enabled");
  const enabled = new Map((accounts ?? []).map((a) => [a.id, a]));

  for (const s of data) {
    const account = enabled.get(s.social_account_id);
    if (!account?.is_enabled) continue;
    const date = dueDailyMatch(new Date(), s);
    if (!date) continue;
    const { error: qErr } = await db.rpc("enqueue_job", {
      p_social_account_id: s.social_account_id,
      p_kind: "daily_match",
      p_idempotency_key: dailyJobKey(s.social_account_id, date),
      p_payload: { date },
    });
    if (qErr) await log("error", `Erro ao agendar a partida de ${date}: ${qErr.message}`, s.social_account_id);
  }
}

/** `existed`: a partida já estava pronta antes desta tarefa (ex.: rodada à mão mais cedo). */
async function runJob(job: JobRow): Promise<{ matchId?: string; existed?: boolean }> {
  const payload = (job.payload ?? {}) as Record<string, unknown>;
  const onProgress = ({ seconds }: { seconds: number }) => {
    activity = `Gerando vídeo (${Math.round(seconds)}s gravados)`;
  };
  let existed = false;
  const rememberMatch = async (match: { id: string; status: string }) => {
    if (job.match_id === match.id) return; // tarefa retomada: a partida é dela mesma
    existed = match.status === "completed";
    job.match_id = match.id;
    await db.from("jobs").update({ match_id: match.id }).eq("id", job.id);
  };

  switch (job.kind) {
    case "daily_match": {
      activity = `Partida diária de ${String(payload.date)}`;
      const m = await runMatch(
        { accountId: job.social_account_id },
        { date: String(payload.date), kind: "daily", matchId: job.match_id ?? undefined, onMatch: rememberMatch, onProgress, db },
      );
      return { matchId: m.id, existed };
    }
    case "manual_match": {
      const mode = payload.mode === "test" || payload.mode === "daily" ? payload.mode : "manual";
      const date = typeof payload.date === "string" ? payload.date : undefined;
      const keep = job.match_id ?? undefined; // tarefa retomada: a partida nova já existe e não pode ser apagada
      if (mode === "test") {
        activity = "Partida de teste";
        // Cada teste substitui o anterior (partida, classificação e vídeo)
        await discardMatches(db, job.social_account_id, "test", { keep });
      } else if (mode === "daily") {
        activity = "Partida do dia";
        if (payload.replace === true && date) {
          const n = await discardMatches(db, job.social_account_id, "daily", { date, keep });
          if (n) await log("warn", `Partida do dia ${date} rodada de novo: os ganhadores e o vídeo anteriores foram apagados`, job.social_account_id);
        }
      } else activity = "Partida manual";
      const m = await runMatch(
        { accountId: job.social_account_id },
        { kind: mode, date, matchId: keep, onMatch: rememberMatch, onProgress, db },
      );
      return { matchId: m.id, existed };
    }
    case "render_video": {
      if (!job.match_id) throw new Error("Tarefa de vídeo sem partida");
      activity = "Refazendo vídeo";
      await renderMatch(job.match_id, { onProgress, db });
      return { matchId: job.match_id };
    }
    case "publish_instagram": {
      activity = "Postando no Instagram";
      const r = await publishMatch(db, job);
      if (r.result === "published") {
        await notify(`✅ Reel da partida do dia postado no Instagram!${r.permalink ? `\n${r.permalink}` : ""}`);
      } else if (r.result === "already") {
        const text = "Essa data já tem um Reel postado, então o vídeo novo não foi postado. Para trocar, apague o post no Instagram e poste o vídeo novo à mão.";
        await log("warn", text, job.social_account_id, job.match_id);
        await notify(`ℹ️ Follower Arena: ${text}`);
      }
      return { matchId: job.match_id ?? undefined };
    }
  }
}

async function processJob(job: JobRow) {
  currentJob = job;
  await heartbeat();
  const mode = (job.payload as Record<string, unknown> | null)?.mode;
  const label =
    job.kind === "manual_match" && mode === "test"
      ? "Partida de teste"
      : job.kind === "manual_match" && mode === "daily"
        ? "Partida do dia"
        : { daily_match: "Partida diária", manual_match: "Partida manual", render_video: "Vídeo", publish_instagram: "Postagem no Instagram" }[job.kind];
  console.log(`${new Date().toISOString()} ▶ ${label} (tentativa ${job.attempts}/${job.max_attempts})`);

  let ok = false;
  let failure = "";
  let matchId: string | undefined;
  let existed: boolean | undefined;
  try {
    ({ matchId, existed } = await runJob(job));
    // Antes de finalizar a tarefa: se o worker cair aqui, ela é retomada e o post não se perde
    // Partida que já estava pronta não é postada nem avisada de novo: isso já foi feito (ou não era para ser)
    if (matchId && !existed && job.kind !== "publish_instagram") {
      await enqueuePublish(db, matchId).catch(async (err) => {
        // A partida está pronta: problema no post não pode virar falha da partida
        await log("error", `Não foi possível preparar o post do Instagram: ${errMessage(err)}`, job.social_account_id, matchId);
        await notify(`⚠️ Follower Arena: o Reel não vai ser postado sozinho hoje. Poste à mão.\n${errMessage(err)}`);
      });
    }
    ok = true;
  } catch (err) {
    failure = errMessage(err);
    // Tentar de novo não adianta: falha já, para o aviso chegar na hora
    if (err instanceof FatalPublishError) await db.from("jobs").update({ max_attempts: job.attempts }).eq("id", job.id);
  }
  matchId ??= job.match_id ?? undefined;

  const { data: status, error } = await db.rpc("finish_job", {
    p_job_id: job.id,
    p_worker_id: workerId,
    p_ok: ok,
    p_error: ok ? undefined : failure,
    p_match_id: matchId,
  });
  if (error) console.warn(`[fila] não foi possível finalizar a tarefa: ${error.message}`);
  currentJob = null;
  activity = "Aguardando";

  if (ok) {
    await log("info", existed ? `${label}: já estava pronta, nada a fazer` : `${label} concluída`, job.social_account_id, matchId);
    if (job.kind !== "publish_instagram" && !existed && matchId && notifyOnSuccess() && notifyChannels().length) await notifySuccess(matchId);
  } else if (status === "failed") {
    await log("error", `${label} falhou de vez após ${job.attempts} tentativas: ${failure}`, job.social_account_id, matchId);
    if (job.kind === "publish_instagram") {
      await notify(`⚠️ Follower Arena: não consegui postar o Reel no Instagram.\n${failure}\n\nO vídeo e a legenda estão nas mensagens acima: poste à mão hoje.${panelLink("/instagram/configuracoes")}`);
    } else {
      await notify(`⚠️ Follower Arena: ${label.toLowerCase()} falhou após ${job.attempts} tentativas.\n${failure}${panelLink("/logs?nivel=error")}`);
    }
  } else {
    await log("warn", `${label} falhou (tentativa ${job.attempts}/${job.max_attempts}), vai tentar de novo: ${failure}`, job.social_account_id, matchId);
  }
}

async function notifySuccess(matchId: string) {
  const { data: m } = await db
    .from("matches")
    .select("match_date, participant_count, status, social_account_id, kind")
    .eq("id", matchId)
    .single();
  if (!m || m.status !== "completed") return;
  const { data: podium } = await db.from("match_results").select("position, username").eq("match_id", matchId).order("position");
  const { data: account } = await db.from("social_accounts").select("platform, handle").eq("id", m.social_account_id).single();
  const medals = ["🥇", "🥈", "🥉"];
  const lines = (podium ?? []).map((p) => `${medals[p.position - 1]} @${p.username}`).join("\n");
  const date = m.match_date.split("-").reverse().join("/");
  const title = m.kind === "test" ? "🧪 Vídeo de TESTE pronto" : `🎬 Vídeo da partida de ${date} pronto!`;
  const text =
    `${title} (${m.participant_count.toLocaleString("pt-BR")} participantes)\n${lines}` +
    panelLink(`/${account?.platform ?? "instagram"}/partidas/${matchId}`);

  // Telegram: manda o próprio vídeo, pronto para baixar e postar
  if (telegramVideoOn()) {
    const { data: job } = await db
      .from("render_jobs")
      .select("video_path, video_bytes")
      .eq("match_id", matchId)
      .eq("status", "completed")
      .order("finished_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (job?.video_path) {
      let sent = false;
      if (!job.video_bytes || job.video_bytes <= TELEGRAM_VIDEO_LIMIT) {
        const { data: file, error } = await db.storage.from(VIDEOS_BUCKET).download(job.video_path);
        if (error) console.warn(`[aviso] não foi possível baixar o vídeo para o Telegram: ${error.message}`);
        else {
          const name = m.kind === "test" ? "arena-teste.mp4" : `arena-${m.match_date}.mp4`;
          sent = await sendTelegramVideo(text, file, name);
        }
      }
      if (sent) {
        await notifyWebhookOnly(text);
        await sendCaption(m, podium ?? [], account?.handle);
        return;
      }
      // Grande demais (ou falhou): manda um link para baixar, válido por 7 dias
      const { data: link } = await db.storage
        .from(VIDEOS_BUCKET)
        .createSignedUrl(job.video_path, 7 * 24 * 3600, { download: `arena-${m.match_date}.mp4` });
      if (link?.signedUrl) {
        await notify(`${text}\n\n⬇️ Baixar o vídeo (link vale 7 dias):\n${link.signedUrl}`);
        await sendCaption(m, podium ?? [], account?.handle);
        return;
      }
    }
  }
  await notify(text);
  await sendCaption(m, podium ?? [], account?.handle);
}

/** Legenda pronta para o post, numa mensagem só dela (segure o dedo nela no Telegram → Copiar). */
async function sendCaption(
  m: { match_date: string; participant_count: number; social_account_id: string },
  podium: { position: number; username: string }[],
  handle: string | undefined,
) {
  if (!process.env.TELEGRAM_BOT_TOKEN || process.env.TELEGRAM_SEND_CAPTION === "0") return;
  await sendTelegramText("📝 Legenda do post (para copiar: segure o dedo → Copiar):");
  await sendTelegramText(await captionFor(db, m, podium, handle ?? ""));
}

/**
 * Instagram, em paralelo com as partidas (só rede, não pesa):
 *   - a cada minuto: eventos do webhook que falharam ou ficaram para trás
 *   - a cada 6 h: confere se o acesso vai vencer (o login unificado não precisa de renovação)
 *   - a cada hora: confere se alguns participantes ainda seguem o perfil (aos poucos)
 */
let igBusy = false;
let lastTokenCheck = 0;
let lastRecheck = 0;
async function instagramTick() {
  if (igBusy) return;
  igBusy = true;
  try {
    const { count } = await db.from("instagram_credentials").select("*", { count: "exact", head: true });
    if (!count) return;

    const r = await processEvents(db, { limit: 50 });
    if (r.processed || r.failed) console.log(`${new Date().toISOString()} [instagram] ${r.processed} eventos tratados, ${r.failed} com erro`);
    if (r.authErrors) await notify("⚠️ Follower Arena: o acesso ao Instagram foi recusado. Reconecte em Configurações." + panelLink("/instagram/configuracoes"));

    if (Date.now() - lastTokenCheck >= TOKEN_CHECK_MS) {
      lastTokenCheck = Date.now();
      for (const w of await checkConnections(db)) {
        await log("warn", w);
        await notify(`⚠️ Follower Arena: ${w}${panelLink("/instagram/configuracoes")}`);
      }
    }
    if (Date.now() - lastRecheck >= RECHECK_MS) {
      lastRecheck = Date.now();
      const rc = await recheckFollowers(db);
      if (rc.checked) await log("info", `Reverificação: ${rc.checked} conferidos, ${rc.left} deixaram de seguir, ${rc.back} voltaram`);
    }
  } catch (err) {
    console.warn(`${new Date().toISOString()} [instagram] ${errMessage(err)}`);
  } finally {
    igBusy = false;
  }
}

async function main() {
  console.log(`Follower Arena worker ${VERSION} · ${workerId}`);
  const channels = notifyChannels();
  console.log(`Avisos no celular: ${channels.length ? channels.join(", ") : "desligados (veja o README)"}`);
  await log("info", `Worker iniciado em ${host}`, null, null, { version: VERSION });

  const beat = setInterval(() => void heartbeat(), HEARTBEAT_MS);
  const ig = setInterval(() => void instagramTick(), INSTAGRAM_MS);
  void instagramTick();
  let lastSchedule = 0;
  await heartbeat();

  while (!stopping) {
    try {
      if (Date.now() - lastSchedule >= SCHEDULE_MS) {
        lastSchedule = Date.now();
        await schedule();
      }
      const { data, error } = await db.rpc("claim_job", { p_worker_id: workerId });
      if (error) throw new Error(`Erro ao ler a fila: ${error.message}`);
      const job = data?.[0];
      if (job) await processJob(job);
      else await sleep(POLL_MS);
    } catch (err) {
      // Sem internet, Supabase fora do ar etc.: espera e tenta de novo, sem derrubar o worker
      console.warn(`${new Date().toISOString()} [aviso] ${errMessage(err)}`);
      await sleep(30_000);
    }
  }

  clearInterval(beat);
  clearInterval(ig);
  activity = "Desligado";
  await heartbeat();
  console.log("Worker encerrado.");
  process.exit(0);
}

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    if (stopping || !currentJob) {
      console.log("\nEncerrando…");
      process.exit(0);
    }
    stopping = true;
    console.log("\nEncerrando depois da tarefa atual (Ctrl+C de novo para sair já; a tarefa volta para a fila sozinha).");
  });
}

await main();
