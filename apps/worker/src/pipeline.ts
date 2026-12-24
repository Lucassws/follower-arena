/**
 * Partida do dia, de ponta a ponta. Cada etapa é idempotente: se o processo cair no meio,
 * rodar de novo continua de onde parou (nunca sorteia outra seed nem muda participantes).
 *
 *   scheduled → (congela participantes) → running → (calcula resultado) → simulated
 *             → (gera vídeo) → rendering → (envia vídeo) → completed
 */
import { readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import {
  MATCH_DATA_BUCKET,
  publicAvatarUrl,
  VIDEOS_BUCKET,
  type ApplicationSettingsRow,
  type Json,
  type MatchKind,
  type MatchRow,
  type SocialAccountRow,
} from "@follower-arena/database";
import { createServiceClient, type ServiceClient } from "@follower-arena/database/server";
import { ENGINE_VERSION, outcomeFingerprint, prepareRoster, simulateMatch } from "@follower-arena/game-engine";
import { generateSeed, localDate, PLATFORMS, type PlatformId } from "@follower-arena/shared";
import { matchSettingsFrom, readMatchSettings, standingsPayload, videoPath } from "./config";
import { renderMatchVideo } from "./render/renderer";

const PAGE = 1000;
/** Acima disto a partida é "gigante": lista e classificação completas vão para o Storage, não para o banco. */
export const LARGE_MATCH = 20_000;
/** Partida gigante: quantos primeiros colocados ficam no banco (painel e pódio). */
const LARGE_TOP = 1000;

type ParticipantRow = { follower_id: string; slot: number; username_at_match: string; avatar_path_at_match: string | null };

async function uploadGzip(db: ServiceClient, path: string, data: unknown, what: string) {
  checkOk(
    await db.storage.from(MATCH_DATA_BUCKET).upload(path, gzipSync(Buffer.from(JSON.stringify(data))), {
      contentType: "application/gzip",
      upsert: true,
    }),
    what,
  );
}

async function downloadGzip<T>(db: ServiceClient, path: string, what: string): Promise<T> {
  const res = await db.storage.from(MATCH_DATA_BUCKET).download(path);
  if (res.error || !res.data) throw new Error(`${what}: ${res.error?.message ?? "arquivo vazio"}`);
  return JSON.parse(gunzipSync(Buffer.from(await res.data.arrayBuffer())).toString("utf8")) as T;
}

type Progress = (info: { frame: number; seconds: number }) => void;

function check<T>(res: { data: T; error: { message: string } | null }, what: string): NonNullable<T> {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  if (res.data === null || res.data === undefined) throw new Error(`${what}: resposta vazia`);
  return res.data as NonNullable<T>;
}

function checkOk(res: { error: { message: string } | null }, what: string): void {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
}

async function log(
  db: ServiceClient,
  accountId: string,
  level: "info" | "warn" | "error",
  message: string,
  matchId?: string,
  context: Json = {},
) {
  console.log(`[${level}] ${message}`);
  await db.from("automation_logs").insert({ social_account_id: accountId, source: "match", level, message, match_id: matchId, context });
}

export type ArenaRef = { platform: PlatformId } | { accountId: string };

async function loadArena(db: ServiceClient, ref: ArenaRef) {
  const query = db.from("social_accounts").select("*");
  const account = check(
    await ("platform" in ref ? query.eq("platform", ref.platform) : query.eq("id", ref.accountId)).single(),
    "Arena não encontrada",
  ) as SocialAccountRow;
  const settings = check(
    await db.from("application_settings").select("*").eq("social_account_id", account.id).single(),
    "Configurações da arena não encontradas",
  ) as ApplicationSettingsRow;
  return { account, settings };
}

/** Busca a partida diária da data ou cria uma nova (seed sorteada uma única vez). */
async function ensureMatch(
  db: ServiceClient,
  account: SocialAccountRow,
  settings: ApplicationSettingsRow,
  date: string,
  kind: MatchKind,
): Promise<MatchRow> {
  const find = async (): Promise<MatchRow | null> => {
    const res = await db
      .from("matches")
      .select("*")
      .eq("social_account_id", account.id)
      .eq("match_date", date)
      .eq("kind", "daily")
      .maybeSingle();
    if (res.error) throw new Error(`Erro ao buscar a partida: ${res.error.message}`);
    return res.data;
  };

  if (kind === "daily") {
    const existing = await find();
    if (existing) return existing;
  }
  // Partida de teste: o vídeo vai para o mesmo lugar das outras, mas cada novo teste apaga o anterior
  // (feito pelo worker em discardMatches antes de chegar aqui)
  const res = await db
    .from("matches")
    .insert({
      social_account_id: account.id,
      match_date: date,
      kind,
      seed: generateSeed(),
      settings_snapshot: matchSettingsFrom(settings, date) as unknown as Json,
    })
    .select("*")
    .single();
  // Outro processo criou ao mesmo tempo: usa a dele
  if (res.error?.code === "23505" && kind === "daily") return (await find())!;
  return check(res, "Erro ao criar a partida") as MatchRow;
}

/** Congela a lista de participantes (ativos no momento), já na ordem sorteada pela seed. */
async function freezeRoster(db: ServiceClient, match: MatchRow): Promise<void> {
  if (match.status !== "scheduled") return;
  const followers: { id: string; username: string; avatar_path: string | null }[] = [];
  // Paginação por chave (id > último): continua rápida mesmo com 1 milhão de linhas
  for (let last = ""; ; ) {
    let q = db
      .from("followers")
      .select("id, username, avatar_path")
      .eq("social_account_id", match.social_account_id)
      .eq("status", "active")
      .order("id")
      .limit(PAGE);
    if (last) q = q.gt("id", last);
    const page = check(await q, "Erro ao carregar participantes");
    for (const f of page) followers.push(f);
    if (page.length < PAGE) break;
    last = page[page.length - 1]!.id;
  }
  if (!followers.length) {
    await db.from("matches").update({ status: "failed", error: "Nenhum participante ativo" }).eq("id", match.id);
    throw new Error("Nenhum participante ativo na arena: partida cancelada");
  }
  const settings = readMatchSettings(match.settings_snapshot);
  const roster = prepareRoster(followers, Number(match.seed), settings.maxParticipants);
  if (roster.length > LARGE_MATCH) {
    const path = `${match.id}/roster.json.gz`;
    await uploadGzip(db, path, roster.map((f) => [f.id, f.username, f.avatar_path]), "Erro ao guardar a lista de participantes");
    checkOk(
      await db.rpc("start_match_large", { p_match_id: match.id, p_count: roster.length, p_roster_path: path, p_engine_version: ENGINE_VERSION }),
      "Erro ao congelar participantes",
    );
    return;
  }
  checkOk(
    await db.rpc("start_match", {
      p_match_id: match.id,
      p_participants: roster.map((f, slot) => ({ follower_id: f.id, slot, username: f.username, avatar_path: f.avatar_path })),
      p_engine_version: ENGINE_VERSION,
    }),
    "Erro ao congelar participantes",
  );
}

async function loadParticipants(db: ServiceClient, match: MatchRow): Promise<ParticipantRow[]> {
  if (match.roster_path) {
    const list = await downloadGzip<[string, string, string | null][]>(db, match.roster_path, "Erro ao carregar a lista da partida");
    return list.map(([id, username, avatar], slot) => ({ follower_id: id, slot, username_at_match: username, avatar_path_at_match: avatar }));
  }
  const rows: ParticipantRow[] = [];
  for (let last = -1; ; ) {
    const page = check(
      await db
        .from("match_participants")
        .select("follower_id, slot, username_at_match, avatar_path_at_match")
        .eq("match_id", match.id)
        .gt("slot", last)
        .order("slot")
        .limit(PAGE),
      "Erro ao carregar participantes da partida",
    );
    for (const r of page) rows.push(r);
    if (page.length < PAGE) break;
    last = page[page.length - 1]!.slot;
  }
  return rows;
}

/** Calcula o resultado no servidor (fonte da verdade) e grava classificação + pódio. */
async function simulateAndRecord(db: ServiceClient, match: MatchRow): Promise<void> {
  if (match.status !== "running") return;
  if (match.engine_version !== ENGINE_VERSION) {
    throw new Error(`Partida iniciada com o motor ${match.engine_version}, mas este worker usa ${ENGINE_VERSION}`);
  }
  const participants = await loadParticipants(db, match);
  const settings = readMatchSettings(match.settings_snapshot);
  const outcome = simulateMatch(
    participants.map((p) => ({ id: p.follower_id, username: p.username_at_match })),
    { seed: Number(match.seed), speed: settings.speed, obstacleCount: settings.obstacleCount, battleSeconds: settings.battleSeconds },
  );
  if (match.roster_path) {
    // Gigante: classificação completa no Storage, só os primeiros colocados no banco
    const path = `${match.id}/standings.json.gz`;
    await uploadGzip(db, path, standingsPayload(outcome).map((s) => [s.slot, s.position, s.order, s.tick, s.cause]), "Erro ao guardar a classificação");
    const top = outcome.standings.slice(0, LARGE_TOP).map((s) => {
      const p = participants[s.slot]!;
      return {
        follower_id: p.follower_id,
        slot: s.slot,
        username: p.username_at_match,
        avatar_path: p.avatar_path_at_match,
        position: s.position,
        order: s.eliminatedOrder,
        tick: s.eliminatedTick,
        cause: s.cause,
      };
    });
    check(
      await db.rpc("record_match_outcome_large", {
        p_match_id: match.id,
        p_engine_version: ENGINE_VERSION,
        p_ticks: outcome.ticks,
        p_duration_ms: Math.round(outcome.durationSeconds * 1000),
        p_fingerprint: outcomeFingerprint(outcome),
        p_top: top as unknown as Json,
        p_standings_path: path,
      }),
      "Erro ao gravar o resultado",
    );
  } else check(
    await db.rpc("record_match_outcome", {
      p_match_id: match.id,
      p_engine_version: ENGINE_VERSION,
      p_ticks: outcome.ticks,
      p_duration_ms: Math.round(outcome.durationSeconds * 1000),
      p_fingerprint: outcomeFingerprint(outcome),
      p_standings: standingsPayload(outcome) as unknown as Json,
    }),
    "Erro ao gravar o resultado",
  );
  const champion = outcome.standings[0]!;
  await log(db, match.social_account_id, "info", `Partida calculada: @${champion.username} é o campeão (${outcome.participantCount} participantes)`, match.id, {
    podium: outcome.standings.slice(0, 3).map((s) => s.username),
    seconds: outcome.durationSeconds,
  });
}

const getMatch = async (db: ServiceClient, id: string) =>
  check(await db.from("matches").select("*").eq("id", id).single(), "Partida não encontrada") as MatchRow;

/** Gera o vídeo, confere que o resultado é o mesmo gravado no banco e envia para o Storage. */
export async function renderMatch(
  matchId: string,
  opts: { onProgress?: Progress; db?: ServiceClient; resetAttempts?: boolean } = {},
): Promise<void> {
  const db = opts.db ?? createServiceClient();
  const match = await getMatch(db, matchId);
  if (match.status === "completed") return console.log("Vídeo já gerado.");
  if (match.result_fingerprint === null || !["simulated", "rendering", "failed"].includes(match.status)) {
    throw new Error(`A partida ainda não foi calculada (status ${match.status})`);
  }
  const job = check(await db.from("render_jobs").select("*").eq("match_id", matchId).single(), "Job de vídeo não encontrado");
  if (job.status === "completed") return;
  if (opts.resetAttempts && job.attempts >= job.max_attempts) job.attempts = 0;
  if (job.attempts >= job.max_attempts) throw new Error(`Limite de ${job.max_attempts} tentativas atingido para o vídeo`);

  const account = check(await db.from("social_accounts").select("*").eq("id", match.social_account_id).single(), "Arena não encontrada");
  const attempt = job.attempts + 1;
  await db.from("render_jobs").update({ status: "rendering", attempts: attempt, started_at: new Date().toISOString(), error: null }).eq("id", job.id);
  await db.from("matches").update({ status: "rendering" }).eq("id", matchId);

  const outFile = join(tmpdir(), `arena-${matchId}.mp4`);
  try {
    const tRender = performance.now();
    const participants = await loadParticipants(db, match);
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    const s = readMatchSettings(match.settings_snapshot);
    const result = await renderMatchVideo({
      match: {
        participants: participants.map((p) => ({
          id: p.follower_id,
          username: p.username_at_match,
          avatarUrl: p.avatar_path_at_match ? publicAvatarUrl(supabaseUrl, p.avatar_path_at_match) : null,
        })),
        seed: Number(match.seed),
        speed: s.speed,
        obstacleCount: s.obstacleCount,
        battleSeconds: s.battleSeconds,
        labelThreshold: s.labelThreshold,
        sound: s.sound,
        volume: s.volume,
        platformLabel: PLATFORMS[account.platform].label,
        handle: account.handle,
        keyword: s.keyword,
        introText: s.introText,
        championText: s.championText,
        outroText: s.outroText,
        theme: s.theme,
      },
      outFile,
      onProgress: opts.onProgress,
    });
    process.stdout.write("\n");
    if (result.fingerprint !== Number(match.result_fingerprint)) {
      throw new Error("O vídeo chegou a um resultado diferente do gravado no banco: vídeo descartado");
    }

    const renderMs = Math.round(performance.now() - tRender);
    await db.from("render_jobs").update({ status: "uploading" }).eq("id", job.id);
    const path = videoPath(account.platform, match.match_date, matchId);
    const tUpload = performance.now();
    check(
      await db.storage.from(VIDEOS_BUCKET).upload(path, await readFile(outFile), { contentType: "video/mp4", upsert: true }),
      "Erro ao enviar o vídeo",
    );
    const uploadMs = Math.round(performance.now() - tUpload);
    const t = result.timings;
    const sec = (ms: number) => `${(ms / 1000).toFixed(1)}s`;
    // Onde o tempo foi: se a partida demorar, mostra se foi o navegador, o FFmpeg ou a internet
    console.log(
      `  [tempos] gerar ${sec(renderMs)} (fotos ${sec(t.photosMs)}, abrir jogo ${sec(t.setupMs)}, quadros ${sec(t.framesMs)}, ` +
        `som ${sec(t.audioMs + t.muxMs)}) · enviar ${sec(uploadMs)} (${((result.bytes * 8) / 1e6 / Math.max(uploadMs / 1000, 0.001)).toFixed(1)} Mbit/s)`,
    );
    const now = new Date().toISOString();
    await db
      .from("render_jobs")
      .update({ status: "completed", video_path: path, video_bytes: result.bytes, duration_ms: result.durationMs, finished_at: now })
      .eq("id", job.id);
    await db.from("matches").update({ status: "completed", completed_at: now, error: null }).eq("id", matchId);
    await log(db, account.id, "info", `Vídeo gerado (${(result.durationMs / 1000).toFixed(0)}s, ${(result.bytes / 1e6).toFixed(1)} MB)`, matchId, {
      path,
      photos: result.photosLoaded,
      attempt,
      timings: { ...result.timings, renderMs, uploadMs },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const final = attempt >= job.max_attempts;
    await db.from("render_jobs").update({ status: final ? "failed" : "queued", error: message, finished_at: new Date().toISOString() }).eq("id", job.id);
    await db.from("matches").update({ status: final ? "failed" : "simulated", error: message }).eq("id", matchId);
    await log(db, account.id, final ? "error" : "warn", `Falha ao gerar o vídeo (tentativa ${attempt}/${job.max_attempts}): ${message}`, matchId);
    throw err;
  } finally {
    await rm(outFile, { force: true });
  }
}

/**
 * Apaga partidas inteiras: classificação, pódio, vídeo e arquivos (cascata no banco + Storage).
 * Usado pela partida de teste (cada teste substitui o anterior) e por "rodar a partida do dia de novo".
 * `keep`: partida que NÃO pode ser apagada (a nova, quando a tarefa é retomada depois de uma falha).
 */
export async function discardMatches(
  db: ServiceClient,
  accountId: string,
  kind: MatchKind,
  opts: { date?: string; keep?: string } = {},
): Promise<number> {
  let q = db.from("matches").select("id, roster_path, standings_path").eq("social_account_id", accountId).eq("kind", kind);
  if (opts.date) q = q.eq("match_date", opts.date);
  const old = check(await q, "Erro ao buscar a partida anterior").filter((m) => m.id !== opts.keep);
  if (!old.length) return 0;
  const ids = old.map((m) => m.id);

  const jobs = check(await db.from("render_jobs").select("video_path").in("match_id", ids), "Erro ao buscar o vídeo anterior");
  const videos = jobs.map((j) => j.video_path).filter((p): p is string => !!p);
  const files = old.flatMap((m) => [m.roster_path, m.standings_path]).filter((p): p is string => !!p);
  // Arquivo que não sai do Storage não impede a nova partida: só fica registrado
  for (const [bucket, paths] of [[VIDEOS_BUCKET, videos], [MATCH_DATA_BUCKET, files]] as const) {
    if (!paths.length) continue;
    const { error } = await db.storage.from(bucket).remove([...paths]);
    if (error) await log(db, accountId, "warn", `Não foi possível apagar arquivos antigos (${bucket}): ${error.message}`);
  }
  checkOk(await db.from("matches").delete().in("id", ids), "Erro ao apagar a partida anterior");
  return old.length;
}

/** Cria/retoma a partida e leva até o fim (vídeo pronto). */
export async function runMatch(
  arena: ArenaRef,
  opts: {
    date?: string;
    kind?: MatchKind;
    /** Retoma esta partida em vez de buscar/criar pela data. */
    matchId?: string;
    /** Chamado assim que a partida existe (antes do trabalho pesado), para poder retomá-la. */
    onMatch?: (match: MatchRow) => Promise<void>;
    render?: boolean;
    onProgress?: Progress;
    db?: ServiceClient;
  } = {},
): Promise<MatchRow> {
  const db = opts.db ?? createServiceClient();
  const { account, settings } = await loadArena(db, arena);
  const date = opts.date ?? localDate(new Date(), settings.timezone);
  let match = opts.matchId ? await getMatch(db, opts.matchId) : await ensureMatch(db, account, settings, date, opts.kind ?? "daily");
  await opts.onMatch?.(match);
  console.log(`Partida ${match.id} (${match.match_date}, seed ${match.seed}, status ${match.status})`);
  if (match.status === "completed") return match;

  if (match.status === "failed" && match.result_fingerprint === null && match.participant_count === 0) {
    throw new Error(`Partida marcada como falha: ${match.error ?? "sem detalhes"}`);
  }
  await freezeRoster(db, match);
  match = await getMatch(db, match.id);
  await simulateAndRecord(db, match);
  match = await getMatch(db, match.id);
  if (opts.render !== false && (match.status === "simulated" || match.status === "rendering" || match.status === "failed")) {
    await renderMatch(match.id, opts);
    match = await getMatch(db, match.id);
  }
  return match;
}
