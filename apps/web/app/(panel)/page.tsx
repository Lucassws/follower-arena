import { InstagramIcon } from "@/components/icons";
import {
  CalendarClock,
  Crown,
  Music2,
  RefreshCw,
  UserMinus,
  UserPlus,
  Users,
} from "lucide-react";
import Link from "next/link";
import { ActivityChart } from "@/components/activity-chart";
import { AutoRefresh } from "@/components/auto-refresh";
import { Avatar } from "@/components/avatar";
import { QueueButton } from "@/components/queue-button";
import { Badge, Card, CardTitle, cn, EmptyState, PageHeader, StatCard } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { getArena, getArenaOverview, getDailyActivity } from "@/lib/data/arena";
import { getAutomationStatus } from "@/lib/data/automation";
import { formatDate, formatRelative, formatTime, JOB_KIND, JOB_STATUS, nf, RUN_STATUS } from "@/lib/format";
import { localDate } from "@follower-arena/shared";
import { requestMatch } from "./automation-actions";

/** "Partida manual" vira "Partida de teste" / "Partida do dia" conforme o botão usado. */
function jobLabel(j: { kind: keyof typeof JOB_KIND; payload: unknown }): string {
  const mode = j.payload && typeof j.payload === "object" ? (j.payload as { mode?: unknown }).mode : undefined;
  if (j.kind === "manual_match" && mode === "test") return "Partida de teste";
  if (j.kind === "manual_match" && mode === "daily") return "Partida do dia";
  return JOB_KIND[j.kind];
}

export default async function DashboardPage() {
  const { supabase } = await requireAdmin();
  const arena = await getArena(supabase, "instagram");

  if (!arena) {
    return (
      <EmptyState icon={InstagramIcon} title="Arena do Instagram não encontrada">
        Aplique as migrations do banco (veja o README).
      </EmptyState>
    );
  }

  const today = localDate(new Date(), arena.settings.timezone);
  const [overview, activity, automation, todayRes, testRes] = await Promise.all([
    getArenaOverview(supabase, arena),
    getDailyActivity(supabase, arena, 30),
    getAutomationStatus(supabase, arena.account.id),
    supabase
      .from("matches")
      .select("id, status")
      .eq("social_account_id", arena.account.id)
      .eq("kind", "daily")
      .eq("match_date", today)
      .maybeSingle(),
    supabase
      .from("matches")
      .select("id, status")
      .eq("social_account_id", arena.account.id)
      .eq("kind", "test")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  if (todayRes.error) throw new Error(todayRes.error.message);
  if (testRes.error) throw new Error(testRes.error.message);
  const todayMatch = todayRes.data;
  const testMatch = testRes.data;
  const { counts } = overview;
  const tz = arena.settings.timezone;
  const worker = automation.online[0];
  // Partida na fila ou rodando: a página se atualiza sozinha até terminar
  const busy = automation.hasPendingManual || automation.jobs.some((j) => j.kind !== "publish_instagram" && (j.status === "queued" || j.status === "running"));

  return (
    <>
      <PageHeader title="Dashboard" subtitle="Visão geral das arenas e das automações" />
      <AutoRefresh active={busy} />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          icon={Users}
          label="Participantes Instagram"
          value={nf.format(counts.active)}
          hint={`${nf.format(counts.pending)} aguardando confirmação`}
        />
        <StatCard icon={UserPlus} tone="good" label="Novos hoje" value={nf.format(overview.joinedToday)} />
        <StatCard icon={UserMinus} tone="bad" label="Saíram hoje" value={nf.format(overview.leftToday)} />
        <StatCard
          icon={CalendarClock}
          tone="blue"
          label="Próxima partida"
          value={overview.nextMatch ? formatTime(overview.nextMatch.at, tz) : "Desligada"}
          hint={
            overview.nextMatch
              ? `${formatDate(overview.nextMatch.date)} · ${formatRelative(overview.nextMatch.at)}`
              : "Ative a automação nas configurações"
          }
        />
      </div>

      <Card className="mt-4">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
          <div className="flex min-w-0 flex-1 items-start gap-3">
            <span
              className={cn(
                "mt-1.5 size-2.5 shrink-0 rounded-full",
                worker ? "bg-emerald-400 shadow-[0_0_0_4px_rgba(52,211,153,0.15)]" : "bg-rose-400",
              )}
              aria-hidden
            />
            <div className="min-w-0">
              <p className="font-semibold">{worker ? "Worker online" : "Worker offline"}</p>
              <p className="text-sm text-ink-2">
                {worker
                  ? `${worker.hostname} · ${worker.activity ?? "Aguardando"}`
                  : automation.lastSeen
                    ? `Visto por último ${formatRelative(automation.lastSeen.last_seen_at)} (${automation.lastSeen.hostname}). As partidas rodam quando ele voltar.`
                    : "Nenhum worker conectado ainda. Rode npm run worker no computador (veja o README)."}
              </p>
            </div>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
            <QueueButton
              action={requestMatch.bind(null, arena.account.id, "test", false)}
              label="Rodar partida de teste"
              pendingLabel="Enviando…"
              confirmText={
                testMatch
                  ? "Rodar uma nova partida de teste? O teste anterior (resultado e vídeo) será apagado e substituído."
                  : undefined
              }
            />
            <QueueButton
              action={requestMatch.bind(null, arena.account.id, "daily", !!todayMatch)}
              label={todayMatch ? "Rodar partida do dia de novo" : "Rodar partida do dia"}
              pendingLabel="Enviando…"
              confirmText={
                todayMatch
                  ? "Você já rodou a partida do dia hoje. Se rodar novamente, vai sobrescrever os dados dos atuais ganhadores e o vídeo anterior. Deseja prosseguir?"
                  : undefined
              }
              variant="primary"
            />
          </div>
        </div>
        <p className="mt-3 text-xs text-ink-3">
          <strong>Teste</strong>: gera um vídeo só para conferir; cada teste novo substitui o anterior e não conta como
          partida do dia.{testMatch && (
            <>
              {" "}
              <Link href={`/instagram/partidas/${testMatch.id}`} className="text-violet-300 hover:underline">
                Ver último teste →
              </Link>
            </>
          )}{" "}
          <strong>Partida do dia</strong>: é a oficial de hoje (o horário automático não roda outra).
          {todayMatch && (
            <>
              {" "}
              <Link href={`/instagram/partidas/${todayMatch.id}`} className="text-violet-300 hover:underline">
                Ver partida de hoje →
              </Link>
            </>
          )}
        </p>
        {automation.jobs.length > 0 && (
          <ul className="mt-4 divide-y divide-line border-t border-line text-sm">
            {automation.jobs.map((j) => (
              <li key={j.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                <Badge tone={JOB_STATUS[j.status].tone}>{JOB_STATUS[j.status].label}</Badge>
                {j.match_id ? (
                  <Link href={`/instagram/partidas/${j.match_id}`} className="hover:underline">
                    {jobLabel(j)}
                  </Link>
                ) : (
                  <span>{jobLabel(j)}</span>
                )}
                {j.match_id && j.status === "succeeded" && (
                  <Link href={`/instagram/partidas/${j.match_id}`} className="text-xs text-violet-300 hover:underline">
                    Ver vídeo →
                  </Link>
                )}
                <span className="text-xs text-ink-3">
                  {j.status === "queued" && j.attempts > 0
                    ? `nova tentativa ${formatRelative(j.run_at)} (${j.attempts}/${j.max_attempts})`
                    : formatRelative(j.finished_at ?? j.created_at)}
                </span>
                {j.last_error && j.status !== "succeeded" && (
                  <span className="w-full truncate text-xs text-rose-300 sm:ml-auto sm:w-auto sm:max-w-[50%]">{j.last_error}</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardTitle>Entradas e saídas · últimos 30 dias</CardTitle>
          <ActivityChart data={activity} />
        </Card>

        <Card>
          <CardTitle
            action={
              <Link href="/instagram/partidas" className="text-xs text-violet-300 hover:underline">
                Ver partidas
              </Link>
            }
          >
            Últimos vencedores
          </CardTitle>
          {overview.latestWinners.length ? (
            <ol className="space-y-3">
              {overview.latestWinners.map((w) => (
                <li key={w.position} className="flex items-center gap-3">
                  <span className="w-6 text-center text-lg">{["🥇", "🥈", "🥉"][w.position - 1]}</span>
                  <Avatar username={w.username} size={36} />
                  <Link href={`/instagram/participantes/${w.follower_id}`} className="truncate font-medium hover:underline">
                    @{w.username}
                  </Link>
                </li>
              ))}
              <li className="text-xs text-ink-3">Partida de {formatDate(overview.latestWinners[0]!.match_date)}</li>
            </ol>
          ) : (
            <EmptyState icon={Crown} title="Nenhuma partida ainda">
              Use “Rodar partida do dia” ou ligue a automação.
            </EmptyState>
          )}
        </Card>
      </div>

      <h2 className="mb-3 mt-8 text-sm font-semibold text-ink-2">Arenas</h2>
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="grid size-10 place-items-center rounded-xl bg-gradient-to-br from-fuchsia-500/30 to-orange-400/20">
                <InstagramIcon className="size-5 text-fuchsia-200" aria-hidden />
              </div>
              <div>
                <p className="font-semibold">Instagram</p>
                <p className="text-xs text-ink-2">@{arena.account.handle}</p>
              </div>
            </div>
            <Badge tone={arena.settings.automation_enabled ? "good" : "neutral"}>
              {arena.settings.automation_enabled ? "Automação ligada" : "Automação desligada"}
            </Badge>
          </div>
          <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
            <div>
              <dt className="text-xs text-ink-3">Ativos</dt>
              <dd className="font-medium tabular">{nf.format(counts.active)}</dd>
            </div>
            <div>
              <dt className="text-xs text-ink-3">Inativos</dt>
              <dd className="font-medium tabular">{nf.format(counts.inactive)}</dd>
            </div>
            <div>
              <dt className="text-xs text-ink-3">Conexão com o Instagram</dt>
              <dd>
                <Badge tone={arena.account.connection_status === "connected" ? "good" : "warn"}>
                  {arena.account.connection_status === "connected" ? "Conectada" : "Não conectada"}
                </Badge>
              </dd>
            </div>
            <div>
              <dt className="text-xs text-ink-3">Erros nas últimas 24h</dt>
              <dd>
                <Badge tone={overview.errors24h ? "bad" : "good"}>{overview.errors24h || "Nenhum"}</Badge>
              </dd>
            </div>
            <div className="col-span-2 flex items-center gap-2 border-t border-line pt-3 text-xs text-ink-2">
              <RefreshCw className="size-3.5" aria-hidden />
              Última sincronização:{" "}
              {overview.lastSync ? (
                <>
                  <span className="text-ink">{formatRelative(overview.lastSync.finished_at ?? overview.lastSync.started_at)}</span>
                  <Badge tone={RUN_STATUS[overview.lastSync.status as keyof typeof RUN_STATUS].tone}>
                    {RUN_STATUS[overview.lastSync.status as keyof typeof RUN_STATUS].label}
                  </Badge>
                </>
              ) : (
                "nunca"
              )}
            </div>
          </dl>
          <Link href="/instagram" className="mt-4 inline-block text-sm text-violet-300 hover:underline">
            Abrir arena →
          </Link>
        </Card>

        <Card className="opacity-60">
          <div className="flex items-center gap-3">
            <div className="grid size-10 place-items-center rounded-xl bg-gradient-to-br from-cyan-400/25 to-rose-500/20">
              <Music2 className="size-5 text-cyan-100" aria-hidden />
            </div>
            <div>
              <p className="font-semibold">TikTok</p>
              <p className="text-xs text-ink-2">Em breve</p>
            </div>
          </div>
          <p className="mt-5 text-sm text-ink-2">
            A estrutura já suporta uma segunda arena isolada. A forma de inscrição do TikTok será definida depois.
          </p>
        </Card>
      </div>
    </>
  );
}
