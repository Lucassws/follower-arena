import {
  ChevronLeft,
  ChevronRight,
  Crown,
  History,
  Search,
  Swords,
  Trophy,
  Users,
} from "lucide-react";
import Link from "next/link";
import { Avatar } from "@/components/avatar";
import { Pagination } from "@/components/pagination";
import { PartyHat } from "@/components/party-hat";
import { SantaHat } from "@/components/santa-hat";
import {
  Card,
  CardTitle,
  EmptyState,
  buttonClass,
  cn,
  inputClass,
} from "@/components/ui";
import {
  RANKING_PAGE_SIZE,
  getPublicChampions,
  getPublicMatch,
  getPublicMatches,
  getPublicRanking,
} from "@/lib/data/public-ranking";
import { formatDate, nf } from "@/lib/format";
import { getVisualTheme } from "@/lib/visual-theme";
import { TrackView } from "./track-view";

const MEDAL = ["🥇", "🥈", "🥉"];
const CAUSE: Record<string, string> = {
  fell: "Caiu da arena",
  spike: "Estourou no espinho",
  knockout: "Nocauteado",
};
const REMOVED = "Participante removido";

const clock = (ms: number | null) => {
  if (ms === null) return "—";
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

const dayLink = (date: string) => `/ranking/${date}`;

/** Ranking de uma partida do dia (date = null → a mais recente). */
export async function RankingView({
  date,
  search,
  page,
}: {
  date: string | null;
  search: string;
  page: number;
}) {
  const [match, theme] = await Promise.all([
    getPublicMatch(date),
    getVisualTheme(),
  ]);
  if (!match) {
    return (
      <EmptyState
        icon={Swords}
        title={
          date
            ? "Não teve partida nesse dia"
            : "A primeira batalha ainda não aconteceu"
        }
      >
        {date ? (
          <Link href="/ranking" className="text-violet-300 hover:underline">
            Ver a partida mais recente →
          </Link>
        ) : (
          "Volte depois da primeira partida para ver o ranking."
        )}
      </EmptyState>
    );
  }

  const [{ rows, total }, podiumRes, recent, champions] = await Promise.all([
    getPublicRanking(match.match_date, search, page),
    search || page > 1 ? getPublicRanking(match.match_date, "", 1) : null,
    getPublicMatches(6),
    getPublicChampions(10),
  ]);
  const top = (podiumRes?.rows ?? rows).filter(
    (r) => r.final_position !== null && r.final_position <= 3,
  );
  const podiumOrder = [2, 1, 3]
    .map((p) => top.find((r) => r.final_position === p))
    .filter((r) => !!r);
  const pageCount = Math.ceil(total / RANKING_PAGE_SIZE);
  const handle = match.handle.replace(/^@/, "");
  const giant = Number(match.stored_count) < match.participant_count;
  const basePath = date ? dayLink(match.match_date) : "/ranking";

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
      <TrackView
        path={date ? dayLink(match.match_date) : "/ranking"}
        searched={!!search}
        page={page}
      />
      <div className="space-y-4 lg:col-span-2">
        <Card>
          <div className="flex items-center justify-between gap-2">
            {match.prev_date ? (
              <Link
                href={dayLink(match.prev_date)}
                className={cn(buttonClass(), "px-2.5")}
                aria-label="Partida anterior"
              >
                <ChevronLeft className="size-4" aria-hidden />
              </Link>
            ) : (
              <span className="size-9" />
            )}
            <div className="text-center">
              <p className="text-xs font-medium uppercase tracking-wide text-ink-3">
                {date ? "Partida de" : "Última partida"}
              </p>
              <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
                {formatDate(match.match_date)}
              </h1>
            </div>
            {match.next_date ? (
              <Link
                href={dayLink(match.next_date)}
                className={cn(buttonClass(), "px-2.5")}
                aria-label="Próxima partida"
              >
                <ChevronRight className="size-4" aria-hidden />
              </Link>
            ) : (
              <span className="size-9" />
            )}
          </div>

          <div className="mt-3 flex flex-wrap justify-center gap-x-5 gap-y-1 text-sm text-ink-2">
            <span className="inline-flex items-center gap-1.5">
              <Users className="size-4" aria-hidden />{" "}
              {nf.format(match.participant_count)} participantes
            </span>
            {match.duration_ms !== null && (
              <span className="inline-flex items-center gap-1.5">
                <Swords className="size-4" aria-hidden /> batalha de{" "}
                {clock(match.duration_ms)}
              </span>
            )}
          </div>

          {podiumOrder.length > 0 && (
            <div className="mt-6 flex items-end justify-center gap-3 sm:gap-6">
              {podiumOrder.map((x) => {
                const pos = x.final_position!;
                const name = x.username ?? REMOVED;
                return (
                  <div
                    key={pos}
                    className="flex w-24 flex-col items-center text-center sm:w-28"
                  >
                    <span className="text-2xl" aria-hidden>
                      {MEDAL[pos - 1]}
                    </span>
                    <div className="relative">
                      <Avatar
                        username={x.username ?? "?"}
                        avatarPath={x.avatar_path}
                        size={pos === 1 ? 88 : 64}
                      />
                      {pos === 1 && theme === "newyear" && (
                        <PartyHat className="absolute -top-11 left-2 w-12 -rotate-12 drop-shadow" />
                      )}
                      {pos === 1 && theme === "christmas" && (
                        <SantaHat className="absolute -top-7 -left-3 w-[72px] -rotate-12 drop-shadow" />
                      )}
                    </div>
                    <span className="mt-2 w-full truncate text-sm font-medium">
                      {x.username ? `@${x.username}` : name}
                    </span>
                    <span className="text-xs text-ink-3">
                      {pos === 1 ? "Campeão" : `${pos}º lugar`}
                    </span>
                    <span
                      className={cn(
                        "mt-2 w-full rounded-t-lg bg-gradient-to-b from-violet-500/30 to-blue-500/10",
                        pos === 1 ? "h-16" : pos === 2 ? "h-11" : "h-7",
                      )}
                      aria-hidden
                    />
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        <Card className="p-0">
          <div className="space-y-3 px-4 pt-4">
            <CardTitle>
              {giant
                ? `Classificação: os ${nf.format(Number(match.stored_count))} primeiros`
                : "Classificação completa"}
            </CardTitle>
            <form action={basePath} className="flex gap-2" role="search">
              <label htmlFor="busca" className="sr-only">
                Procurar pelo @
              </label>
              <input
                id="busca"
                name="busca"
                defaultValue={search}
                placeholder="Encontre seu @"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                className={inputClass}
              />
              <button type="submit" className={buttonClass("primary")}>
                <Search className="size-4" aria-hidden />
                <span className="hidden sm:inline">Procurar</span>
              </button>
            </form>
            {search && (
              <p className="text-sm text-ink-2">
                {total
                  ? `${nf.format(total)} resultado${total > 1 ? "s" : ""} para "${search}". `
                  : `Ninguém com "${search}" nesta partida. `}
                <Link
                  href={basePath}
                  className="text-violet-300 hover:underline"
                >
                  Limpar busca
                </Link>
              </p>
            )}
          </div>

          {rows.length > 0 && (
            <ol className="mt-3 divide-y divide-line border-t border-line">
              {rows.map((r) => (
                <li
                  key={r.final_position ?? r.username}
                  className="flex items-center gap-3 px-4 py-2.5 text-sm"
                >
                  <span className="w-12 shrink-0 font-semibold tabular text-ink-2">
                    {r.final_position ? `${r.final_position}º` : "—"}
                  </span>
                  <Avatar
                    username={r.username ?? "?"}
                    avatarPath={r.avatar_path}
                    size={32}
                  />
                  <span className="min-w-0 flex-1">
                    <span
                      className={cn(
                        "block truncate font-medium",
                        !r.username && "text-ink-3",
                      )}
                    >
                      {r.username ? `@${r.username}` : REMOVED}{" "}
                      {r.final_position && r.final_position <= 3
                        ? MEDAL[r.final_position - 1]
                        : ""}
                    </span>
                    <span className="block text-xs text-ink-3">
                      {r.final_position === 1
                        ? "Campeão"
                        : r.elimination_cause
                          ? (CAUSE[r.elimination_cause] ?? "Eliminado")
                          : "Eliminado"}
                    </span>
                  </span>
                  <span
                    className="shrink-0 text-xs text-ink-3 tabular"
                    title="Tempo na arena"
                  >
                    {r.final_position === 1 ? "🏆" : clock(r.eliminated_at_ms)}
                  </span>
                </li>
              ))}
            </ol>
          )}
          <div className="px-4 pb-4">
            <Pagination
              basePath={basePath}
              params={{ busca: search || undefined }}
              page={page}
              pageCount={pageCount}
            />
            {giant && (
              <p className="mt-3 text-xs text-ink-3">
                Essa partida teve {nf.format(match.participant_count)}{" "}
                participantes: aqui aparecem os primeiros colocados.
              </p>
            )}
          </div>
        </Card>
      </div>

      <div className="space-y-4">
        <Card className="bg-gradient-to-br from-violet-500/15 to-blue-500/5">
          <h2 className="font-semibold">Quer entrar na próxima batalha?</h2>
          <ol className="mt-2 space-y-1 text-sm text-ink-2">
            <li>
              1. Siga{" "}
              <a
                href={`https://www.instagram.com/${handle}/`}
                target="_blank"
                rel="noreferrer"
                className="font-medium text-violet-300 hover:underline"
              >
                @{handle}
              </a>
            </li>
            <li>
              2. Comente{" "}
              <strong className="text-ink">
                {(match.keyword ?? "ARENA").toUpperCase()}
              </strong>{" "}
              no último post
            </li>
            <li>3. Responda a mensagem que chegar no direct</li>
          </ol>
        </Card>

        {champions.length > 0 && (
          <Card>
            <CardTitle>
              <span className="inline-flex items-center gap-2">
                <Crown className="size-4 text-amber-300" aria-hidden /> Maiores
                campeões
              </span>
            </CardTitle>
            <ol className="space-y-2.5">
              {champions.map((c, i) => (
                <li
                  key={c.username}
                  className="flex items-center gap-3 text-sm"
                >
                  <span className="w-5 text-ink-3 tabular">{i + 1}</span>
                  <Avatar
                    username={c.username}
                    avatarPath={c.avatar_path}
                    size={28}
                  />
                  <span className="min-w-0 flex-1 truncate">@{c.username}</span>
                  <span
                    className="inline-flex shrink-0 items-center gap-1 font-medium tabular"
                    title={`${c.wins} ${c.wins === 1 ? "vitória" : "vitórias"}, ${c.podiums} ${c.podiums === 1 ? "pódio" : "pódios"}`}
                  >
                    <Trophy className="size-3.5 text-amber-300" aria-hidden />{" "}
                    {nf.format(c.wins)}
                  </span>
                </li>
              ))}
            </ol>
          </Card>
        )}

        <Card>
          <CardTitle
            action={
              <Link
                href="/ranking/historico"
                className="text-xs text-violet-300 hover:underline"
              >
                Ver todas
              </Link>
            }
          >
            <span className="inline-flex items-center gap-2">
              <History className="size-4 text-ink-2" aria-hidden /> Partidas
              anteriores
            </span>
          </CardTitle>
          <MatchList rows={recent.rows} current={match.match_date} />
        </Card>
      </div>
    </div>
  );
}

export function MatchList({
  rows,
  current,
}: {
  rows: Awaited<ReturnType<typeof getPublicMatches>>["rows"];
  current?: string;
}) {
  return (
    <ul className="-mx-2 space-y-0.5">
      {rows.map((m) => (
        <li key={m.match_date}>
          <Link
            href={dayLink(m.match_date)}
            aria-current={m.match_date === current ? "page" : undefined}
            className={cn(
              "flex items-center gap-3 rounded-xl px-2 py-2 text-sm hover:bg-white/5",
              m.match_date === current && "bg-white/5",
            )}
          >
            <Avatar
              username={m.champion ?? "?"}
              avatarPath={m.champion_avatar}
              size={32}
            />
            <span className="min-w-0 flex-1">
              <span className="block font-medium">
                {formatDate(m.match_date)}
              </span>
              <span className="block truncate text-xs text-ink-3">
                🏆 {m.champion ? `@${m.champion}` : REMOVED} ·{" "}
                {nf.format(m.participant_count)} participantes
              </span>
            </span>
            <ChevronRight className="size-4 shrink-0 text-ink-3" aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Lê ?pagina= e ?busca= da URL. */
export async function readRankingParams(
  searchParams: Promise<{ pagina?: string; busca?: string }>,
) {
  const sp = await searchParams;
  return {
    page: Math.max(1, Math.floor(Number(sp.pagina)) || 1),
    search: (sp.busca ?? "").trim().replace(/^@+/, "").slice(0, 40),
  };
}
