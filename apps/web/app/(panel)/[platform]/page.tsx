import { CalendarClock, Hourglass, MessageCircle, UserMinus, UserPlus, Users } from "lucide-react";
import Link from "next/link";
import { renderTemplate } from "@follower-arena/shared";
import { ActivityChart } from "@/components/activity-chart";
import { Avatar } from "@/components/avatar";
import { Badge, Card, CardTitle, EmptyState, StatCard } from "@/components/ui";
import { loadArena } from "@/lib/arena-context";
import { getArenaOverview, getDailyActivity } from "@/lib/data/arena";
import { EVENT_TYPE, formatDate, formatRelative, formatTime, nf } from "@/lib/format";

export default async function ArenaOverviewPage({ params }: { params: Promise<{ platform: string }> }) {
  const { platform: p } = await params;
  const { supabase, arena, platform } = await loadArena(p);
  const id = arena.account.id;

  const [overview, activity, recent] = await Promise.all([
    getArenaOverview(supabase, arena),
    getDailyActivity(supabase, arena, 30),
    supabase
      .from("follower_events")
      .select("id, event_type, occurred_at, follower_id")
      .eq("social_account_id", id)
      .neq("event_type", "profile_updated")
      .order("occurred_at", { ascending: false })
      .limit(8),
  ]);
  if (recent.error) throw new Error(recent.error.message);

  const followerIds = [...new Set(recent.data.map((e) => e.follower_id))];
  const people = followerIds.length
    ? await supabase.from("followers").select("id, username, avatar_path").in("id", followerIds)
    : { data: [], error: null };
  if (people.error) throw new Error(people.error.message);
  const byId = new Map(people.data.map((f) => [f.id, f]));

  const { settings } = arena;
  const keyword = settings.entry_keyword;

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard icon={Users} label="Ativos" value={nf.format(overview.counts.active)} hint="Entram na próxima partida" />
        <StatCard
          icon={Hourglass}
          tone="warn"
          label="Pendentes"
          value={nf.format(overview.counts.pending)}
          hint="Comentaram, falta responder o direct"
        />
        <StatCard
          icon={UserPlus}
          tone="good"
          label="Hoje"
          value={`+${nf.format(overview.joinedToday)}`}
          hint={`${nf.format(overview.leftToday)} saíram`}
        />
        <StatCard
          icon={CalendarClock}
          tone="blue"
          label="Próxima partida"
          value={overview.nextMatch ? formatTime(overview.nextMatch.at, settings.timezone) : "Desligada"}
          hint={overview.nextMatch ? `${formatDate(overview.nextMatch.date)} · ${formatRelative(overview.nextMatch.at)}` : "Automação desligada"}
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardTitle>Entradas e saídas · últimos 30 dias</CardTitle>
          <ActivityChart data={activity} />
        </Card>

        <Card>
          <CardTitle
            action={
              <Link href={`/${platform.id}/historico`} className="text-xs text-violet-300 hover:underline">
                Ver tudo
              </Link>
            }
          >
            Atividade recente
          </CardTitle>
          {recent.data.length ? (
            <ul className="space-y-3">
              {recent.data.map((e) => {
                const f = byId.get(e.follower_id);
                const meta = EVENT_TYPE[e.event_type];
                return (
                  <li key={e.id} className="flex items-center gap-3">
                    <Avatar username={f?.username ?? "?"} avatarPath={f?.avatar_path} size={32} />
                    <div className="min-w-0 flex-1">
                      <Link
                        href={`/${platform.id}/participantes/${e.follower_id}`}
                        className="block truncate text-sm font-medium hover:underline"
                      >
                        @{f?.username}
                      </Link>
                      <p className="text-xs text-ink-3">{formatRelative(e.occurred_at)}</p>
                    </div>
                    <Badge tone={meta.tone}>{meta.label}</Badge>
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState icon={UserMinus} title="Sem atividade ainda" />
          )}
        </Card>
      </div>

      <Card>
        <CardTitle>Como as pessoas entram nesta arena</CardTitle>
        <ol className="grid gap-3 text-sm md:grid-cols-3">
          {[
            { n: 1, t: `Comentam "${keyword}"`, d: "no post ou Reel do dia" },
            { n: 2, t: "Recebem um direct automático", d: renderTemplate(settings.entry_dm_text, {}) },
            { n: 3, t: "Respondem e estão dentro", d: "com foto, nome e confirmação de que seguem o perfil" },
          ].map((s) => (
            <li key={s.n} className="flex gap-3 rounded-xl bg-white/[0.03] p-3">
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-gradient-to-br from-violet-500 to-blue-500 text-xs font-bold">
                {s.n}
              </span>
              <div>
                <p className="font-medium">{s.t}</p>
                <p className="mt-0.5 line-clamp-2 text-xs text-ink-2">{s.d}</p>
              </div>
            </li>
          ))}
        </ol>
        <p className="mt-3 flex items-center gap-2 text-xs text-ink-3">
          <MessageCircle className="size-3.5" aria-hidden />
          A conexão com a API oficial do Instagram entra na Fase 5. Até lá, a arena usa participantes fictícios.
        </p>
      </Card>
    </div>
  );
}
