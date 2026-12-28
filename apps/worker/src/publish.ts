/**
 * Posta o vídeo da partida do dia como Reel no Instagram, sozinho.
 *
 * Vira uma tarefa da fila assim que a partida do dia termina (só com a opção ligada no painel).
 * No máximo um post por dia: quem garante é a tabela instagram_posts (uma linha por arena e data),
 * então rodar a partida do dia de novo nunca posta duas vezes.
 */
import { addDays } from "date-fns";
import { type InstagramPostRow, type JobRow, type MatchRow, VIDEOS_BUCKET } from "@follower-arena/database";
import type { ServiceClient } from "@follower-arena/database/server";
import { InstagramApiError, publishApi, publishReel } from "@follower-arena/instagram";
import { localDate } from "@follower-arena/shared";
import { buildCaption } from "./caption";

/**
 * Capa do Reel: o pódio completo, 0,3 s antes do fim. Ele fica parado nos últimos ~5 s do vídeo, e no
 * finalzinho o texto já apareceu e sobra pouco confete na frente das fotos.
 */
export const coverOffset = (durationMs: number | null): number | undefined =>
  durationMs ? Math.max(0, durationMs - 300) : undefined;
/** Tentativas: na hora, depois de 1, 5 e 25 min. */
const MAX_ATTEMPTS = 4;

/** Erro que tentar de novo não resolve (falta permissão, acesso recusado). */
export class FatalPublishError extends Error {}

/** Legenda do post, a mesma que vai para o Telegram. */
export async function captionFor(
  db: ServiceClient,
  m: Pick<MatchRow, "match_date" | "participant_count" | "social_account_id">,
  podium: { position: number; username: string }[],
  handle: string,
): Promise<string> {
  const { data: s } = await db
    .from("application_settings")
    .select("entry_keyword, match_time")
    .eq("social_account_id", m.social_account_id)
    .maybeSingle();
  return buildCaption({
    date: m.match_date,
    participants: m.participant_count,
    podium,
    handle,
    keyword: s?.entry_keyword ?? "ARENA",
    matchTime: s?.match_time,
  });
}

/** Só a partida do dia, pronta e recente: teste, extra e vídeo antigo refeito nunca são postados. */
export function shouldPublish(
  m: Pick<MatchRow, "kind" | "status" | "match_date">,
  s: { auto_publish: boolean; timezone: string },
  now = new Date(),
): boolean {
  return s.auto_publish && m.kind === "daily" && m.status === "completed" && m.match_date >= localDate(addDays(now, -1), s.timezone);
}

/** Coloca o post na fila, se for o caso. Repetir é seguro (mesma partida = mesma tarefa). */
export async function enqueuePublish(db: ServiceClient, matchId: string): Promise<void> {
  const { data: m, error } = await db.from("matches").select("kind, status, match_date, social_account_id").eq("id", matchId).single();
  if (error) throw new Error(`Ler a partida: ${error.message}`);
  if (m.kind !== "daily") return;
  const { data: s, error: sErr } = await db
    .from("application_settings")
    .select("auto_publish, timezone")
    .eq("social_account_id", m.social_account_id)
    .single();
  if (sErr) throw new Error(`Ler as configurações: ${sErr.message}`);
  if (!shouldPublish(m, s)) return;
  const { error: qErr } = await db.rpc("enqueue_job", {
    p_social_account_id: m.social_account_id,
    p_kind: "publish_instagram",
    p_idempotency_key: `instagram:${matchId}`,
    p_match_id: matchId,
    p_max_attempts: MAX_ATTEMPTS,
  });
  if (qErr) throw new Error(`Colocar o post na fila: ${qErr.message}`);
}

export type PublishOutcome =
  | { result: "published"; permalink: string | null }
  /** Esse dia já tinha um post (partida rodada de novo). */
  | { result: "already"; permalink: string | null }
  /** Opção desligada ou partida apagada enquanto a tarefa esperava. */
  | { result: "skipped" };

export async function publishMatch(db: ServiceClient, job: Pick<JobRow, "match_id">): Promise<PublishOutcome> {
  if (!job.match_id) return { result: "skipped" };
  const { data: m, error } = await db.from("matches").select("*").eq("id", job.match_id).maybeSingle();
  if (error) throw new Error(`Ler a partida: ${error.message}`);
  if (!m) return { result: "skipped" };
  const accountId = m.social_account_id;
  const { data: s, error: sErr } = await db.from("application_settings").select("auto_publish, timezone").eq("social_account_id", accountId).single();
  if (sErr) throw new Error(`Ler as configurações: ${sErr.message}`);
  if (!shouldPublish(m, s)) return { result: "skipped" };

  const { data: old, error: pErr } = await db
    .from("instagram_posts")
    .select("*")
    .eq("social_account_id", accountId)
    .eq("match_date", m.match_date)
    .maybeSingle();
  if (pErr) throw new Error(`Ler o registro do post: ${pErr.message}`);
  if (old?.status === "published") {
    // Tarefa retomada da mesma partida: o post é este mesmo, não um repetido
    return { result: old.match_id === m.id ? "published" : "already", permalink: old.permalink };
  }

  const save = async (fields: Partial<InstagramPostRow>) => {
    const { error: e } = await db
      .from("instagram_posts")
      .upsert({ social_account_id: accountId, match_date: m.match_date, ...fields }, { onConflict: "social_account_id,match_date" });
    if (e) throw new Error(`Salvar o registro do post: ${e.message}`);
  };

  try {
    const { data: cred, error: cErr } = await db
      .from("instagram_credentials")
      .select("access_token, ig_user_id")
      .eq("social_account_id", accountId)
      .maybeSingle();
    if (cErr) throw new Error(`Ler a conexão do Instagram: ${cErr.message}`);
    if (!cred) throw new FatalPublishError("O Instagram não está conectado. Conecte em Configurações.");
    const api = publishApi(cred.access_token, cred.ig_user_id);

    // O match_id só muda junto com o container: ele diz de qual partida é o vídeo guardado
    if (old) await save({ status: "publishing", error: null });
    const { mediaId } = await publishReel({
      api,
      containerId: old?.container_id,
      reuseContainer: old?.match_id === m.id,
      source: async () => {
        const { data: video } = await db.from("render_jobs").select("video_path, duration_ms").eq("match_id", m.id).eq("status", "completed").maybeSingle();
        if (!video?.video_path) throw new FatalPublishError("O vídeo da partida não foi encontrado");
        const { data: link, error: lErr } = await db.storage.from(VIDEOS_BUCKET).createSignedUrl(video.video_path, 2 * 3600);
        if (lErr || !link) throw new Error(`Gerar o link do vídeo: ${lErr?.message ?? "sem link"}`);
        const { data: podium, error: rErr } = await db.from("match_results").select("position, username").eq("match_id", m.id).order("position");
        if (rErr) throw new Error(`Ler o pódio: ${rErr.message}`);
        const { data: account, error: aErr } = await db.from("social_accounts").select("handle").eq("id", accountId).single();
        if (aErr) throw new Error(`Ler o perfil: ${aErr.message}`);
        return { videoUrl: link.signedUrl, caption: await captionFor(db, m, podium, account.handle), thumbOffsetMs: coverOffset(video.duration_ms) };
      },
      saveContainer: (id) => save({ container_id: id, match_id: m.id, status: "publishing", error: null }),
    });
    const permalink = mediaId ? await api.permalink(mediaId) : null;
    await save({ status: "published", media_id: mediaId, permalink, error: null, published_at: new Date().toISOString() });
    await db.from("social_accounts").update({ can_publish: true }).eq("id", accountId);
    // Post da partida anterior do mesmo dia, confirmado só agora: esta não foi postada
    const otherMatch = mediaId === null && old !== null && old.match_id !== m.id;
    return { result: otherMatch ? "already" : "published", permalink };
  } catch (err) {
    let failure = err instanceof Error ? err : new Error(String(err));
    if (err instanceof InstagramApiError && err.isPermissionError) {
      await db.from("social_accounts").update({ can_publish: false }).eq("id", accountId);
      failure = new FatalPublishError(`Falta a permissão de publicar no Instagram. Libere na Meta e clique em Reconectar. (${err.message})`);
    } else if (err instanceof InstagramApiError && err.isAuthError) {
      failure = new FatalPublishError(`O acesso ao Instagram foi recusado. Clique em Reconectar. (${err.message})`);
    }
    await save({ status: "failed", error: failure.message.slice(0, 500) }).catch(() => {});
    throw failure;
  }
}
