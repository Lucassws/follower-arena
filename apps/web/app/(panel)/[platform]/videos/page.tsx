import { VIDEOS_BUCKET } from "@follower-arena/database";
import { Film } from "lucide-react";
import Link from "next/link";
import { Badge, Card, EmptyState } from "@/components/ui";
import { loadArena } from "@/lib/arena-context";
import { formatDate, formatDateTime, RENDER_STATUS } from "@/lib/format";

export default async function VideosPage({ params }: { params: Promise<{ platform: string }> }) {
  const { platform: p } = await params;
  const { supabase, arena, platform } = await loadArena(p);
  const tz = arena.settings.timezone;

  const { data: jobs, error } = await supabase
    .from("render_jobs")
    .select("*")
    .eq("social_account_id", arena.account.id)
    .order("created_at", { ascending: false })
    .limit(30);
  if (error) throw new Error(error.message);

  if (!jobs.length) {
    return (
      <EmptyState icon={Film} title="Nenhum vídeo gerado ainda">
        Cada partida calculada gera um vídeo vertical (1080×1920, MP4 com som), guardado no Supabase Storage.
      </EmptyState>
    );
  }

  const matchIds = jobs.map((j) => j.match_id);
  const { data: matches } = await supabase.from("matches").select("id, match_date").in("id", matchIds);
  const dateOf = new Map((matches ?? []).map((m) => [m.id, m.match_date]));

  // URLs assinadas (bucket privado), válidas por 1 hora
  const paths = jobs.filter((j) => j.video_path).map((j) => j.video_path!);
  const [signed, downloads] = paths.length
    ? await Promise.all([
        supabase.storage.from(VIDEOS_BUCKET).createSignedUrls(paths, 3600),
        supabase.storage.from(VIDEOS_BUCKET).createSignedUrls(paths, 3600, { download: true }),
      ])
    : [];
  const urlOf = new Map((signed?.data ?? []).map((s) => [s.path, s.signedUrl]));
  const downloadOf = new Map((downloads?.data ?? []).map((s) => [s.path, s.signedUrl]));

  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {jobs.map((j) => {
        const url = j.video_path ? urlOf.get(j.video_path) : undefined;
        return (
          <Card key={j.id} className="p-3">
            <div className="aspect-[9/16] overflow-hidden rounded-xl bg-black/40">
              {url ? (
                <video src={url} controls preload="metadata" className="size-full object-contain" />
              ) : (
                <div className="grid size-full place-items-center text-ink-3">
                  <Film className="size-8" aria-hidden />
                </div>
              )}
            </div>
            <div className="mt-3 flex items-center justify-between gap-2 px-1">
              <Link href={`/${platform.id}/partidas/${j.match_id}`} className="text-sm font-medium hover:underline">
                {dateOf.get(j.match_id) ? formatDate(dateOf.get(j.match_id)!) : "—"}
              </Link>
              <Badge tone={RENDER_STATUS[j.status].tone}>{RENDER_STATUS[j.status].label}</Badge>
            </div>
            <p className="mt-1 px-1 text-xs text-ink-3">
              {j.error ? (
                <span className="text-rose-300">{j.error}</span>
              ) : j.status === "completed" ? (
                `Gerado ${formatDateTime(j.finished_at, tz)}${j.video_bytes ? ` · ${(j.video_bytes / 1e6).toFixed(1)} MB` : ""}`
              ) : (
                `Tentativas: ${j.attempts} de ${j.max_attempts}`
              )}
            </p>
            {j.video_path && downloadOf.get(j.video_path) && (
              <a href={downloadOf.get(j.video_path) ?? undefined} className="mt-2 block px-1 text-xs text-violet-300 hover:underline">
                Baixar MP4
              </a>
            )}
          </Card>
        );
      })}
    </div>
  );
}
