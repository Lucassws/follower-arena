import { ArrowLeft, Swords } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Avatar } from "@/components/avatar";
import { Badge, Card, CardTitle, EmptyState } from "@/components/ui";
import { loadArena } from "@/lib/arena-context";
import { EVENT_TYPE, FOLLOWER_SOURCE, FOLLOWER_STATUS, formatDate, formatDateTime } from "@/lib/format";
import { EraseForm, StatusForm } from "./status-form";

export default async function ParticipantPage({ params }: { params: Promise<{ platform: string; id: string }> }) {
  const { platform: p, id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { supabase, arena, platform } = await loadArena(p);
  const tz = arena.settings.timezone;

  const { data: f, error } = await supabase
    .from("followers")
    .select("*")
    .eq("id", id)
    .eq("social_account_id", arena.account.id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!f) notFound();

  const [events, participations, wins, tests] = await Promise.all([
    supabase.from("follower_events").select("*").eq("follower_id", id).order("occurred_at", { ascending: false }).limit(50),
    supabase
      .from("match_participants")
      .select("match_id, final_position, eliminated_order")
      .eq("follower_id", id)
      .limit(100),
    supabase.from("match_results").select("match_id, position").eq("follower_id", id),
    // Partida de teste não conta no histórico nem nos pódios
    supabase.from("matches").select("id").eq("social_account_id", arena.account.id).eq("kind", "test"),
  ]);
  for (const r of [events, participations, wins, tests]) if (r.error) throw new Error(r.error.message);
  const testIds = new Set(tests.data!.map((m) => m.id));
  const podiums = wins.data!.filter((w) => !testIds.has(w.match_id));

  const matchIds = participations.data!.map((m) => m.match_id).filter((m) => !testIds.has(m));
  const matches = matchIds.length
    ? (await supabase.from("matches").select("id, match_date, participant_count").in("id", matchIds).order("match_date", { ascending: false })).data ?? []
    : [];
  const posByMatch = new Map(participations.data!.map((m) => [m.match_id, m.final_position]));
  const status = FOLLOWER_STATUS[f.status];

  return (
    <>
      <Link href={`/${platform.id}/participantes`} className="mb-4 inline-flex items-center gap-1 text-sm text-ink-2 hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> Participantes
      </Link>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-1">
          <div className="flex flex-col items-center text-center">
            <Avatar username={f.username} avatarPath={f.avatar_path} size={112} />
            <h2 className="mt-4 text-xl font-semibold">@{f.username}</h2>
            {f.display_name && <p className="text-sm text-ink-2">{f.display_name}</p>}
            <div className="mt-3 flex flex-wrap justify-center gap-2">
              <Badge tone={status.tone}>{status.label}</Badge>
              <Badge>{FOLLOWER_SOURCE[f.source]}</Badge>
              {f.follows_account === true && <Badge tone="good">Segue o perfil</Badge>}
              {f.follows_account === false && <Badge tone="bad">Não segue</Badge>}
            </div>
          </div>

          <dl className="mt-6 space-y-2 border-t border-line pt-4 text-sm">
            {[
              ["Entrou em", formatDateTime(f.first_seen_at, tz)],
              ["Visto por último", formatDateTime(f.last_seen_at, tz)],
              ["Status desde", formatDateTime(f.status_changed_at, tz)],
              ["Seguimento verificado", formatDateTime(f.follow_checked_at, tz)],
              ["ID na rede", f.platform_user_id],
              ["Partidas", String(matches.length)],
              ["Pódios", String(podiums.length)],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4">
                <dt className="text-ink-3">{k}</dt>
                <dd className="truncate text-right tabular">{v}</dd>
              </div>
            ))}
            {f.excluded_reason && (
              <div className="rounded-lg bg-rose-500/10 p-2 text-xs text-rose-200">Motivo: {f.excluded_reason}</div>
            )}
          </dl>

          <div className="mt-6 border-t border-line pt-4">
            <StatusForm platform={platform.id} followerId={f.id} excluded={f.status === "excluded"} />
            {!f.username.startsWith("removido_") && (
              <div className="mt-3">
                <EraseForm platform={platform.id} followerId={f.id} username={f.username} />
              </div>
            )}
          </div>
        </Card>

        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardTitle>Partidas</CardTitle>
            {matches.length ? (
              <ul className="divide-y divide-line text-sm">
                {matches.map((m) => {
                  const pos = posByMatch.get(m.id);
                  return (
                    <li key={m.id} className="flex items-center justify-between py-2">
                      <Link href={`/${platform.id}/partidas/${m.id}`} className="hover:underline">
                        {formatDate(m.match_date)}
                      </Link>
                      <span className="text-ink-2 tabular">
                        {pos ? `${pos}º de ${m.participant_count}` : "—"} {pos && pos <= 3 ? ["🥇", "🥈", "🥉"][pos - 1] : ""}
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <EmptyState icon={Swords} title="Ainda não participou de partidas" />
            )}
          </Card>

          <Card>
            <CardTitle>Histórico</CardTitle>
            <ol className="relative space-y-4 border-l border-line pl-5">
              {events.data!.map((e) => {
                const meta = EVENT_TYPE[e.event_type];
                const details = e.details as Record<string, string | null>;
                return (
                  <li key={e.id} className="relative">
                    <span className="absolute -left-[25px] top-1.5 size-2.5 rounded-full bg-violet-400 ring-4 ring-surface" aria-hidden />
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={meta.tone}>{meta.label}</Badge>
                      <span className="text-xs text-ink-3">{formatDateTime(e.occurred_at, tz)}</span>
                    </div>
                    {e.event_type === "profile_updated" && (
                      <p className="mt-1 text-sm text-ink-2">
                        @{details.old_username} → @{details.new_username}
                      </p>
                    )}
                    {e.event_type === "excluded" && details.reason && (
                      <p className="mt-1 text-sm text-ink-2">{details.reason}</p>
                    )}
                  </li>
                );
              })}
            </ol>
          </Card>
        </div>
      </div>
    </>
  );
}
