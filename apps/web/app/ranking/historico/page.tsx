import { History } from "lucide-react";
import type { Metadata } from "next";
import { Pagination } from "@/components/pagination";
import { Card, EmptyState } from "@/components/ui";
import { HISTORY_PAGE_SIZE, getPublicMatches } from "@/lib/data/public-ranking";
import { nf } from "@/lib/format";
import { MatchList } from "../ranking-view";
import { TrackView } from "../track-view";

export const metadata: Metadata = { title: "Histórico" };

export default async function HistoryPage({ searchParams }: { searchParams: Promise<{ pagina?: string }> }) {
  const page = Math.max(1, Math.floor(Number((await searchParams).pagina)) || 1);
  const { rows, total } = await getPublicMatches(HISTORY_PAGE_SIZE, page);

  return (
    <div className="mx-auto max-w-2xl">
      <TrackView path="/ranking/historico" searched={false} page={page} />
      <h1 className="text-2xl font-semibold tracking-tight">Histórico de partidas</h1>
      <p className="mt-1 text-sm text-ink-2">
        {total ? `${nf.format(total)} batalha${total > 1 ? "s" : ""} até agora. Toque numa partida para ver a classificação.` : ""}
      </p>
      <div className="mt-5">
        {rows.length ? (
          <Card className="p-3">
            <MatchList rows={rows} />
          </Card>
        ) : (
          <EmptyState icon={History} title="Nenhuma partida ainda">
            O histórico aparece depois da primeira batalha.
          </EmptyState>
        )}
        <Pagination basePath="/ranking/historico" params={{}} page={page} pageCount={Math.ceil(total / HISTORY_PAGE_SIZE)} />
      </div>
    </div>
  );
}
