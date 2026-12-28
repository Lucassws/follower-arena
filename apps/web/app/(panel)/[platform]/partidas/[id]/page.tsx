import { VIDEOS_BUCKET } from "@follower-arena/database";
import { ArrowLeft, Film } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AutoRefresh } from "@/components/auto-refresh";
import { Avatar } from "@/components/avatar";
import { Pagination } from "@/components/pagination";
import { QueueButton } from "@/components/queue-button";
import { retryVideo } from "../../../automation-actions";
import { Badge, Card, CardTitle } from "@/components/ui";
import { loadArena } from "@/lib/arena-context";
import { formatDate, formatDateTime, MATCH_STATUS, nf, RENDER_STATUS } from "@/lib/format";

const PAGE_SIZE = 50;
const CAUSE: Record<string, string> = { fell: "Caiu da arena", spike: "Estourou no espinho", knockout: "Nocauteado" };
const MEDAL = ["🥇", "🥈", "🥉"];

const clock = (ms: number | null) => {
  if (ms === null) return "—";
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

export default async function MatchPage({
  params,
  searchParams,
}: {
  params: Promise<{ platform: string; id: string }>;
  searchParams: Promise<{ pagina?: string }>;
}) {
  const { platform: p, id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const page = Math.max(1, Number((await searchParams).pagina) || 1);
  const { supabase, arena, platform } = await loadArena(p);
  const tz = arena.settings.timezone;

  const { data: m, error } = await supabase
    .from("matches")
    .select("*")
    .eq("id", id)
    .eq("social_account_id", arena.account.id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!m) notFound();

  const from = (page - 1) * PAGE_SIZE;
  const [podiumRes, rankingRes, jobRes, postRes] = await Promise.all([
    supabase
      .from("match_participants")
      .select("follower_id, username_at_match, avatar_path_at_match, final_position")
      .eq("match_id", id)
      .lte("final_position", 3)
      .order("final_position"),
    supabase
      .from("match_participants")
      .select("follower_id, username_at_match, avatar_path_at_match, final_position, eliminated_at_ms, elimination_cause", {
        count: "exact",
      })
      .eq("match_id", id)
      .order("final_position", { ascending: true, nullsFirst: false })
      .order("slot")
      .range(from, from + PAGE_SIZE - 1),
    supabase.from("render_jobs").select("*").eq("match_id", id).maybeSingle(),
    supabase.from("instagram_posts").select("status, permalink, error").eq("match_id", id).maybeSingle(),
  ]);
  const post = postRes.data;
  for (const r of [podiumRes, rankingRes, jobRes]) if (r.error) throw new Error(r.error.message);
  const podium = podiumRes.data!;
  const ranking = rankingRes.data!;
  const job = jobRes.data;
  const pageCount = Math.ceil((rankingRes.count ?? 0) / PAGE_SIZE);

  let videoUrl: string | undefined;
  let downloadUrl: string | undefined;
  if (job?.status === "completed" && job.video_path) {
    const [view, dl] = await Promise.all([
      supabase.storage.from(VIDEOS_BUCKET).createSignedUrl(job.video_path, 3600),
      supabase.storage.from(VIDEOS_BUCKET).createSignedUrl(job.video_path, 3600, { download: `arena-${m.match_date}.mp4` }),
    ]);
    videoUrl = view.data?.signedUrl;
    downloadUrl = dl.data?.signedUrl;
  }

  const status = MATCH_STATUS[m.status];
  // Ordem de exibição do pódio: 2º, 1º, 3º
  const podiumOrder = [2, 1, 3].map((pos) => podium.find((x) => x.final_position === pos)).filter((x) => !!x);

  return (
    <>
      <AutoRefresh active={m.status === "running" || m.status === "simulated" || m.status === "rendering"} />
      <Link href={`/${platform.id}/partidas`} className="mb-4 inline-flex items-center gap-1 text-sm text-ink-2 hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> Partidas
      </Link>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold">Partida de {formatDate(m.match_date)}</h2>
              <Badge tone={status.tone}>{status.label}</Badge>
              {m.kind === "manual" && <Badge>Extra</Badge>}
              {m.kind === "test" && <Badge tone="warn">Teste: o próximo teste substitui esta partida e o vídeo</Badge>}
            </div>
            {m.error && <p className="mt-3 rounded-lg bg-rose-500/10 p-2 text-sm text-rose-200">{m.error}</p>}

            {podium.length > 0 ? (
              <div className="mt-6 flex items-end justify-center gap-3 sm:gap-6">
                {podiumOrder.map((x) => {
                  const pos = x.final_position!;
                  return (
                    <Link
                      key={x.follower_id}
                      href={`/${platform.id}/participantes/${x.follower_id}`}
                      className="flex w-28 flex-col items-center text-center hover:opacity-90"
                    >
                      <span className="text-2xl" aria-hidden>
                        {MEDAL[pos - 1]}
                      </span>
                      <Avatar username={x.username_at_match} avatarPath={x.avatar_path_at_match} size={pos === 1 ? 88 : 64} />
                      <span className="mt-2 w-full truncate text-sm font-medium">@{x.username_at_match}</span>
                      <span className="text-xs text-ink-3">{pos}º lugar</span>
                      <span
                        className={`mt-2 w-full rounded-t-lg bg-gradient-to-b from-violet-500/30 to-blue-500/10 ${
                          pos === 1 ? "h-16" : pos === 2 ? "h-11" : "h-7"
                        }`}
                        aria-hidden
                      />
                    </Link>
                  );
                })}
              </div>
            ) : (
              <p className="mt-4 text-sm text-ink-3">O pódio aparece quando a partida for calculada.</p>
            )}
          </Card>

          <Card className="overflow-x-auto p-0">
            <div className="px-4 pt-4">
              <CardTitle>{m.standings_path ? `Classificação: os ${nf.format(rankingRes.count ?? 0)} primeiros` : "Classificação completa"}</CardTitle>
              {m.standings_path && (
                <p className="mt-1 text-xs text-ink-3">
                  Partida gigante ({nf.format(m.participant_count)} participantes): o banco guarda só os primeiros colocados. A
                  classificação de todos fica salva em arquivo.
                </p>
              )}
            </div>
            <table className="w-full min-w-[480px] text-sm">
              <thead className="text-left text-xs text-ink-3">
                <tr className="border-b border-line">
                  <th className="px-4 py-2 font-medium">Posição</th>
                  <th className="px-4 py-2 font-medium">Participante</th>
                  <th className="px-4 py-2 font-medium">Como saiu</th>
                  <th className="px-4 py-2 text-right font-medium">Tempo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {ranking.map((r) => (
                  <tr key={r.follower_id}>
                    <td className="px-4 py-2 tabular">
                      {r.final_position ? `${r.final_position}º` : "—"} {r.final_position && r.final_position <= 3 ? MEDAL[r.final_position - 1] : ""}
                    </td>
                    <td className="px-4 py-2">
                      <Link href={`/${platform.id}/participantes/${r.follower_id}`} className="flex items-center gap-2 hover:underline">
                        <Avatar username={r.username_at_match} avatarPath={r.avatar_path_at_match} size={24} />@{r.username_at_match}
                      </Link>
                    </td>
                    <td className="px-4 py-2 text-ink-2">
                      {r.final_position === 1 ? "Campeão" : r.elimination_cause ? CAUSE[r.elimination_cause] : "—"}
                    </td>
                    <td className="px-4 py-2 text-right text-ink-2 tabular">{clock(r.eliminated_at_ms)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="px-4 pb-4">
              <Pagination basePath={`/${platform.id}/partidas/${id}`} params={{}} page={page} pageCount={pageCount} />
            </div>
          </Card>
        </div>

        <div className="space-y-4">
          <Card className="p-3">
            <div className="aspect-[9/16] overflow-hidden rounded-xl bg-black/40">
              {videoUrl ? (
                <video src={videoUrl} controls preload="metadata" className="size-full object-contain" />
              ) : (
                <div className="grid size-full place-items-center p-6 text-center text-sm text-ink-3">
                  <div>
                    <Film className="mx-auto mb-2 size-8" aria-hidden />
                    {job ? RENDER_STATUS[job.status].label : "Vídeo ainda não gerado"}
                    {job?.error && <p className="mt-2 text-xs text-rose-300">{job.error}</p>}
                  </div>
                </div>
              )}
            </div>
            {downloadUrl && (
              <a href={downloadUrl} className="mt-3 block text-center text-sm text-violet-300 hover:underline">
                Baixar MP4
              </a>
            )}
            {post?.status === "published" && (
              <p className="mt-2 text-center text-sm text-ink-2">
                Postado no Instagram
                {post.permalink && (
                  <>
                    {" · "}
                    <a href={post.permalink} target="_blank" rel="noreferrer" className="text-violet-300 hover:underline">
                      Ver post
                    </a>
                  </>
                )}
              </p>
            )}
            {post?.status === "publishing" && <p className="mt-2 text-center text-sm text-ink-2">Postando no Instagram…</p>}
            {post?.status === "failed" && <p className="mt-2 text-center text-xs text-rose-300">Não foi postado no Instagram: {post.error}</p>}
            {m.result_fingerprint !== null && m.status !== "completed" && job?.status !== "rendering" && job?.status !== "uploading" && (
              <QueueButton
                action={retryVideo.bind(null, m.id)}
                label="Gerar vídeo de novo"
                pendingLabel="Enviando…"
                className="mt-3 text-center"
              />
            )}
          </Card>

          <Card>
            <dl className="space-y-2 text-sm">
              {[
                ["Participantes", nf.format(m.participant_count)],
                ["Duração da batalha", clock(m.duration_ms)],
                ["Seed", String(m.seed)],
                ["Versão do motor", m.engine_version ?? "—"],
                ["Iniciada", formatDateTime(m.started_at, tz)],
                ["Calculada", formatDateTime(m.simulated_at, tz)],
                ["Concluída", formatDateTime(m.completed_at, tz)],
                ["Vídeo", job?.video_bytes ? `${(job.video_bytes / 1e6).toFixed(1)} MB · ${clock(job.duration_ms)}` : "—"],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4">
                  <dt className="text-ink-3">{k}</dt>
                  <dd className="truncate text-right tabular">{v}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-4 border-t border-line pt-3 text-xs text-ink-3">
              Com a mesma seed, os mesmos participantes e a mesma versão do motor, a partida se repete exatamente igual.
            </p>
          </Card>
        </div>
      </div>
    </>
  );
}
